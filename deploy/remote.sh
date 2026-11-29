#!/usr/bin/env bash
# Exécuté sur le Raspberry par deploy.sh. Première installation et mises à jour ; relançable.
#
# Disposition de ~/gestion-immo :
#   repo/             copie du dépôt
#   releases/<sha>/   une version complète (code, dépendances, build), jamais modifiée ensuite
#   current           lien vers la version en service, remplacé en une seule opération
#   deployed          dernière version dont le service a répondu
#   previous          celle d'avant, gardée pour un retour à la main
#   data/, .env       partagés par toutes les versions
set -euo pipefail

REPO_URL=${REPO_URL:-https://github.com/sgiberne/gestion-immo.git}
APP_DIR=$HOME/gestion-immo
SERVICE=gestion-immo
UNIT_DIR=$HOME/.config/systemd/user
KEEP_BACKUPS=10
user=$(id -un)

fail() { echo "Erreur : $*" >&2; exit 1; }

node_ok() {
  command -v node >/dev/null && command -v npm >/dev/null &&
    node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit((a === 22 && b >= 13) || (a === 23 && b >= 4) || a >= 24 ? 0 : 1)'
}

# Valeur d'une variable du .env (lu comme le fait le serveur), sinon la valeur par défaut.
env_value() {
  env -u "$1" node -e '
    const [file, name, fallback] = process.argv.slice(1);
    if (require("node:fs").existsSync(file)) process.loadEnvFile(file);
    console.log(process.env[name] || fallback);
  ' "$APP_DIR/.env" "$1" "$2"
}

[ "$(id -u)" -ne 0 ] || fail "ne pas lancer en root : utilisez votre utilisateur habituel."
[ "$(getconf LONG_BIT)" = 64 ] || fail "Raspberry Pi OS 64 bits requis."
if [ -e "$APP_DIR/package.json" ]; then
  fail "$APP_DIR contient une installation manuelle. Renommez ce dossier puis relancez (data/ et .env sont à reprendre)."
fi

if ! command -v git >/dev/null || ! command -v curl >/dev/null || ! node_ok; then
  echo "== Installation de git et de Node"
  sudo apt-get update
  sudo apt-get install -y git curl ca-certificates
  if ! node_ok; then
    curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
    sudo apt-get install -y nodejs
  fi
  node_ok || fail "Node 22.13 ou plus (avec npm) est introuvable après l'installation."
fi
# Sans « linger », le service utilisateur ne démarrerait qu'à la connexion.
if [ "$(loginctl show-user "$user" --property=Linger --value 2>/dev/null || true)" != yes ]; then
  sudo loginctl enable-linger "$user"
fi

mkdir -p "$APP_DIR/releases" "$APP_DIR/data" "$UNIT_DIR"
cd "$APP_DIR"
exec 9>lock
flock -n 9 || fail "un déploiement est déjà en cours."

# Cloné à part puis renommé : un clonage interrompu est recommencé.
if [ ! -d repo ]; then
  rm -rf repo.new
  git clone -q "$REPO_URL" repo.new
  sync
  mv repo.new repo
fi
git -C repo fetch -q origin main
target=$(git -C repo rev-parse origin/main)
good=$(cat deployed 2>/dev/null || true)
previous=$(cat previous 2>/dev/null || true)
release=releases/$target

# Supprime les versions devenues inutiles (dont les essais ratés), avant qu'elles ne remplissent la carte.
prune() {
  local dir live
  live=$(readlink current 2>/dev/null || true)
  for dir in releases/*; do
    case ${dir#releases/} in
      "$target" | "$good" | "$previous" | "${live#releases/}") ;;
      *) rm -rf "$dir" ;;
    esac
  done
}
prune

# Les versions incomplètes d'un déploiement interrompu sont reconstruites.
if [ ! -e "$release/.complete" ]; then
  echo "== Préparation de la version ${target:0:7} (quelques minutes)"
  rm -rf "$release"
  mkdir "$release"
  git -C repo archive "$target" | tar -x -C "$release"
  (cd "$release" && npm ci --no-audit --no-fund && npx vite build) ||
    fail "préparation impossible ; la version en service n'a pas été touchée."
  ln -s ../../data "$release/data"
  ln -s ../../.env "$release/.env"
  # Les fichiers doivent être sur la carte avant de déclarer la version complète (coupure de courant).
  sync
  touch "$release/.complete"
  sync
fi

PORT=$(env_value PORT 3000)
DATA_DIR=$(env_value DATA_DIR "$APP_DIR/data")
case $DATA_DIR in
  /*) ;;
  *) fail "dans le .env du Raspberry, DATA_DIR doit être un chemin absolu." ;;
esac
# Vides = valeurs par défaut. Relatifs, ils désigneraient un dossier de la version en cours, supprimé plus tard.
for name in DOCUMENTS_DIR SECOND_STORAGE_DIR; do
  case $(env_value "$name" "") in
    "" | /*) ;;
    *) fail "dans le .env du Raspberry, $name doit être un chemin absolu." ;;
  esac
done

# Bascule atomique : « current » pointe toujours vers une version entière.
point_to() {
  [ -d "releases/$1" ] &&
    ln -sfn "releases/$1" current.new &&
    node -e 'require("node:fs").renameSync("current.new", "current")'
}

healthy() {
  local _
  for _ in $(seq 1 60); do
    sleep 1
    if systemctl --user is-active -q "$SERVICE" && curl -fs --max-time 5 -o /dev/null "http://localhost:$PORT/api/properties"; then
      return 0
    fi
  done
  return 1
}

# Chaîné par && : « set -e » est sans effet dans une fonction appelée par un if.
start_release() { point_to "$1" && systemctl --user restart "$SERVICE" && healthy; }

# Aussi appelé sur Ctrl-C ou coupure SSH : on ne laisse pas le service arrêté.
switching=""
on_exit() {
  local status=$?
  # Un second Ctrl-C ne doit pas interrompre la remise en route.
  trap '' INT TERM HUP
  set +e
  if [ -n "$switching" ]; then
    [ -z "$good" ] || point_to "$good"
    # Sans version validée (première installation ratée), il n'y a rien à relancer.
    [ -z "$good" ] || systemctl --user restart "$SERVICE"
  fi
  exit "$status"
}
trap on_exit EXIT
trap 'exit 1' INT TERM HUP
trap '' PIPE

cat > "$UNIT_DIR/$SERVICE.service" <<UNIT
[Unit]
Description=Gestion immo

[Service]
WorkingDirectory=$APP_DIR/current
ExecStart=$APP_DIR/current/node_modules/.bin/tsx server/index.ts
Restart=on-failure

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable -q "$SERVICE"

switching=1
systemctl --user stop "$SERVICE" 2>/dev/null || true

if curl -s --max-time 5 -o /dev/null "http://localhost:$PORT/"; then
  fail "un autre programme répond sur le port $PORT (un « npm start » resté ouvert ?). Arrêtez-le puis relancez."
fi

backup=""
# Pas de copie en relançant la version déjà en service : les essais répétés chasseraient celles d'avant.
if [ -f "$DATA_DIR/immo.db" ] && [ "$good" != "$target" ]; then
  # Dossier distinct de data/backups pour ne pas entrer dans la rotation des sauvegardes quotidiennes.
  backup_dir=$DATA_DIR/backups-maj
  backup=$backup_dir/avant-$(date +%Y%m%d-%H%M%S).db
  mkdir -p "$backup_dir"
  rm -f "$backup_dir"/*.tmp
  # VACUUM INTO et non cp : SQLite répare d'abord une écriture interrompue (journal) et copie un état cohérent.
  if ! node -e '
    const { DatabaseSync } = require("node:sqlite");
    new DatabaseSync(process.argv[1]).prepare("VACUUM INTO ?").run(process.argv[2]);
  ' "$DATA_DIR/immo.db" "$backup.tmp" || ! mv "$backup.tmp" "$backup"; then
    rm -f "$backup.tmp"
    fail "copie de la base impossible, mise à jour annulée."
  fi
  # Première copie depuis le dernier succès : l'état d'avant les essais, à ne pas faire tourner.
  if [ ! -f "$(cat first-backup 2>/dev/null)" ]; then
    echo "$backup" > first-backup.new
    sync
    mv first-backup.new first-backup
  fi
  echo "== Base copiée dans $backup"
fi

if start_release "$target"; then
  switching=""
  if [ "$good" != "$target" ]; then
    previous=$good
    good=$target
    echo "$good" > deployed.new && mv deployed.new deployed
    echo "$previous" > previous
    prune
    # Rotation seulement après un succès, en gardant la copie d'avant les éventuels essais ratés.
    if [ -n "$backup" ]; then
      first=$(cat first-backup 2>/dev/null || true)
      ls -1 "$DATA_DIR"/backups-maj/avant-*.db | sort -r | tail -n +$((KEEP_BACKUPS + 1)) |
        while read -r old; do [ "$old" = "$first" ] || rm -- "$old"; done
      rm -f first-backup
    fi
  fi
  echo "== Terminé : http://$(hostname).local:$PORT"
  exit 0
fi

echo "Échec de la nouvelle version. Derniers journaux :" >&2
journalctl --user-unit "$SERVICE" -n 30 --no-pager >&2 || true
[ -z "$backup" ] || echo "La base n'a pas été restaurée. Copie d'avant mise à jour : $backup" >&2
if [ -z "$good" ] || [ "$good" = "$target" ]; then
  switching=""
  fail "aucune autre version à rétablir."
fi

echo "== Retour à la version ${good:0:7}" >&2
start_release "$good" || fail "le retour à la version précédente a aussi échoué."
switching=""
fail "la mise à jour a échoué ; la version précédente tourne de nouveau."
