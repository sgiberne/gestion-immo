#!/usr/bin/env bash
# Sur le Raspberry (en root) : Caddy aiguille chaque nom vers son port, Avahi annonce les noms.
set -euo pipefail
conf=$(dirname "$0")/projects.conf
UNIT_DIR=${UNIT_DIR:-/etc/systemd/system}
CADDYFILE=${CADDYFILE:-/etc/caddy/Caddyfile}
BIN=${BIN:-/usr/local/bin/avahi-alias}
AVAHI_CONF=${AVAHI_CONF:-/etc/avahi/avahi-daemon.conf}
MARK="# Généré par raspberry-proxy : modifier projects.conf, pas ce fichier."
fail() { echo "Erreur : $*" >&2; exit 1; }

names=()
ports=()
new=$(mktemp)
trap 'rm -f "$new"' EXIT
echo "$MARK" > "$new"
while read -r name port extra || [ -n "$name" ]; do
  case $name in "" | \#*) continue ;; esac
  [[ $name =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] || fail "nom invalide : $name"
  [ ${#name} -le 63 ] || fail "nom trop long (63 caractères au plus) : $name"
  [[ $port =~ ^[1-9][0-9]{0,4}$ && -z $extra ]] || fail "ligne invalide pour $name"
  # Ports de Caddy : 80 (il se renverrait les demandes) et 2019 (son interface d'administration).
  [ "$port" -le 65535 ] && [ "$port" -ne 80 ] && [ "$port" -ne 2019 ] || fail "port interdit pour $name : $port"
  [[ " ${names[*]-} " != *" $name "* ]] || fail "nom en double : $name"
  [[ " ${ports[*]-} " != *" $port "* ]] || fail "port en double : $port"
  names+=("$name")
  ports+=("$port")
  printf 'http://%s.local {\n\treverse_proxy localhost:%s\n}\n' "$name" "$port" >> "$new"
done < <(tr -d '\r' < "$conf")
[ ${#names[@]} -gt 0 ] || fail "aucun projet dans projects.conf"

# Noté avant l'installation, qui démarre elle-même Caddy.
was_active=""
! systemctl is-active -q caddy || was_active=1
was_enabled=""
! systemctl is-enabled -q caddy 2>/dev/null || was_enabled=1
# En cas d'échec ou d'interruption avant que Caddy soit configuré : rétablir l'ancien fichier ;
# si Caddy n'était ni actif ni activé, ne pas le laisser prendre le port 80.
configured=""
replaced=""
previous=""
keep=""
cleanup() {
  rm -f "$new"
  [ -z "$configured" ] || return 0
  if [ -n "$previous" ]; then
    [ -z "$replaced" ] || cp "$previous" "$CADDYFILE"
    [ -n "$keep" ] || rm -f "$previous"
  fi
  if [ -n "$replaced" ] && [ -n "$was_active" ]; then
    systemctl restart caddy || true
  fi
  [ -n "$was_active$was_enabled" ] || systemctl disable --now caddy 2>/dev/null || true
}
trap cleanup EXIT

apt-get update
# En cas de mise à jour, garder notre Caddyfile sans que dpkg pose la question.
apt-get install -y -o Dpkg::Options::=--force-confold caddy avahi-daemon avahi-utils

caddy validate --config "$new" --adapter caddyfile >/dev/null || fail "configuration Caddy refusée."
# La configuration précédente est copiée : rétablie si Caddy ne démarre pas, et gardée
# si elle différait (sauf le fichier par défaut du paquet, jamais modifié).
warning=""
if [ -f "$CADDYFILE" ]; then
  previous=$CADDYFILE.orig-$(date +%Y%m%d-%H%M%S)
  cp "$CADDYFILE" "$previous"
  default=$(dpkg-query -W -f='${Conffiles}\n' caddy 2>/dev/null | awk '$1 == "/etc/caddy/Caddyfile" { print $2 }') || default=""
  if ! cmp -s "$CADDYFILE" "$new" && [ "$(md5sum < "$CADDYFILE" | awk '{ print $1 }')" != "$default" ]; then
    keep=1
    warning="Ancienne configuration copiée : $previous"
    grep -qF "$MARK" "$CADDYFILE" ||
      warning="Attention : votre Caddyfile est remplacé ; ses sites ne répondront plus. Copie : $previous"
  fi
fi
replaced=1
install -m 644 "$new" "$CADDYFILE"
systemctl enable -q caddy
systemctl restart caddy ||
  fail "Caddy ne démarre pas : le port 80 est-il déjà pris ? Voir « journalctl -u caddy »."
configured=1
[ -z "$previous" ] || [ -n "$keep" ] || rm -f "$previous"
[ -z "$warning" ] || echo "$warning"

# Un service par alias : il annonce <nom>.local avec l'adresse actuelle du Raspberry.
cat > "$BIN" <<'SCRIPT'
#!/bin/sh
# Adresse de la carte réseau locale (câble, Wi-Fi…), pas celle d'un éventuel VPN. Avec
# plusieurs cartes, celle de la route par défaut (la box).
cards='^(eth|en|wl|usb|bond|br[0-9])'
box=$(ip -4 route show default | awk -v cards="$cards" '{ for (i = 1; i < NF; i++) if ($i == "dev" && $(i + 1) ~ cards) { print $(i + 1); exit } }')
found=$(ip -4 -o addr show scope global | awk -v cards="$cards" -v box="$box" '$2 ~ cards && (box == "" || $2 == box) && !seen[$2]++ { sub(/\/.*/, "", $4); print $4 }')
if [ -z "$box" ] && [ "$(echo "$found" | wc -l)" -gt 1 ]; then
  echo "plusieurs cartes réseau et pas encore de route par défaut" >&2
  exit 1 # systemd réessaiera
fi
ip=$(echo "$found" | head -n 1)
[ -n "$ip" ] || { echo "aucune adresse sur une carte eth, en, wl, usb, bond ou br0" >&2; exit 1; }
exec avahi-publish -a -R "$1.local" "$ip"
SCRIPT
chmod 755 "$BIN"
cat > "$UNIT_DIR/avahi-alias@.service" <<UNIT
[Unit]
Description=Alias %i.local
After=network-online.target avahi-daemon.service
Wants=network-online.target
Requires=avahi-daemon.service

[Service]
ExecStart=$BIN %i
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target avahi-daemon.service
UNIT
systemctl daemon-reload

# Le nom de la machine est déjà annoncé par Avahi : un alias identique serait refusé.
# « host-name= » dans la configuration d'Avahi l'emporte sur le nom du système.
self=""
[ ! -f "$AVAHI_CONF" ] || self=$(tr -d '\r' < "$AVAHI_CONF" | sed -n 's/^[[:space:]]*host-name[[:space:]]*=[[:space:]]*\([^[:space:]]*\).*/\1/p')
[ -n "$self" ] || self=$(hostname)
self=${self%%.*} # nom court, si « hostname » renvoie un nom complet
aliases=()
for name in "${names[@]}"; do
  [ "$name" = "$(echo "$self" | tr A-Z a-z)" ] || aliases+=("$name")
done

# Retire les alias qui ne sont plus utiles.
for link in "$UNIT_DIR"/multi-user.target.wants/avahi-alias@*.service; do
  [ -e "$link" ] || [ -L "$link" ] || continue
  old=${link##*@}
  old=${old%.service}
  [[ " ${aliases[*]-} " == *" $old "* ]] || systemctl disable --now "avahi-alias@$old"
done
# Interrompre ici laisserait activé un alias refusé : aller au bout de la vérification.
trap '' INT HUP
restarts() { systemctl show -p NRestarts --value "avahi-alias@$1"; }
counts=()
for name in ${aliases[@]+"${aliases[@]}"}; do
  systemctl enable -q "avahi-alias@$name"
  systemctl restart "avahi-alias@$name" || true # échec traité par la vérification
  # Le compteur peut garder les redémarrages d'un essai précédent.
  counts+=("$(restarts "$name")")
done

# Plus long que RestartSec : un alias refusé aura eu le temps d'échouer ou de redémarrer.
sleep 12
refused=()
for i in ${aliases[@]+"${!aliases[@]}"}; do
  name=${aliases[i]}
  { systemctl is-active -q "avahi-alias@$name" && [ "$(restarts "$name")" = "${counts[i]}" ]; } && continue
  # Sinon il réessaierait sans fin, et prendrait le nom dès qu'il se libère.
  systemctl disable -q --now "avahi-alias@$name"
  refused+=("$name")
done
[ ${#refused[@]} -eq 0 ] ||
  fail "alias non publiés (${refused[*]}), services désactivés. Voir « journalctl -u avahi-alias@${refused[0]} », corriger puis relancer."

trap - INT HUP

# Un autre appareil peut porter le même nom (Avahi renomme alors le Raspberry).
addresses=$(ip -4 -o addr show scope global | awk '{ sub(/\/.*/, "", $4); print $4 }')
for name in "${names[@]}"; do
  address=$(avahi-resolve -4 -n "$name.local" | awk '{ print $2 }') || address=""
  { [ -n "$address" ] && grep -qxF "$address" <<<"$addresses"; } ||
    fail "$name.local ne désigne pas ce Raspberry : nom déjà pris sur le réseau ? Voir « journalctl -u avahi-daemon »."
done
for i in "${!names[@]}"; do
  echo "Prêt : http://${names[i]}.local"
  (exec 3<>"/dev/tcp/localhost/${ports[i]}") 2>/dev/null ||
    echo "Attention : rien ne répond sur le port ${ports[i]} : ${names[i]}.local affichera une erreur 502."
done
