# Gestion immo

Application personnelle de suivi du coût de logements : dépenses et rentrées, catégories, opérations récurrentes, avec plusieurs logements indépendants. L'interface est en français.

## Fonctionnalités

- Plusieurs logements, chacun avec ses propres catégories et opérations.
- Saisie des dépenses et des rentrées ; le solde est calculé (rentrées − dépenses).
- Opérations récurrentes (mensuelles, trimestrielles, annuelles) générées automatiquement jusqu'à aujourd'hui.
- Aperçu des opérations récurrentes de l'année suivante, sans rien écrire.
- Graphiques (histogramme et camemberts) sur la page d'accueil.
- Export et import JSON (import en fusion, sans suppression).
- Sauvegarde quotidienne automatique de la base (au démarrage et tant que le serveur tourne).

## Prérequis

- Node.js ≥ 22.13 (le stockage utilise le module intégré `node:sqlite`, sans dépendance native).

## Utilisation

```sh
npm install
npm start
```

L'application est alors disponible sur http://localhost:3000.

Les données sont stockées dans un seul fichier, `data/immo.db`, qui n'est pas versionné. Une copie quotidienne est faite dans `data/backups/` (30 conservées). Variables d'environnement : `PORT` (défaut 3000) et `DATA_DIR` (défaut `./data`).

## Installation sur un Raspberry Pi

L'application n'a pas d'authentification : réservez-la au réseau local, sans redirection de port sur la box.

1. Avec Raspberry Pi Imager, installer Raspberry Pi OS Lite **64 bits** en activant SSH (nom d'hôte `immo` par exemple).
2. Sur le Mac, pour ne pas retaper le mot de passe : `ssh-copy-id utilisateur@immo.local`.
3. Dans le `.env` du Mac : `DEPLOY_HOST=utilisateur@immo.local`.
4. `npm run deploy`

L'application est alors sur http://immo.local:3000 et démarre avec le Raspberry.

La même commande met à jour : elle déploie `origin/main` (pousser d'abord), construit la nouvelle version pendant que l'ancienne tourne, copie la base dans `data/backups-maj/` (10 conservées) puis bascule. Si la nouvelle version ne répond pas, la précédente est rétablie ; la base n'est pas restaurée automatiquement. Le service est un service systemd de votre utilisateur. Journaux, sur le Raspberry : `journalctl --user-unit gestion-immo -f` ; redémarrage : `systemctl --user restart gestion-immo`. Un `DATA_DIR` défini dans le `.env` du Raspberry doit être un chemin absolu.

### Un nom par projet, sans port (facultatif)

Pour accéder à http://immo.local au lieu de `http://machine.local:3000`, notamment quand le Raspberry héberge plusieurs projets : Caddy aiguille chaque nom vers son port, Avahi annonce les noms.

```sh
deploy/proxy/setup.sh utilisateur@machine.local
```

La liste est dans `deploy/proxy/projects.conf`, un projet par ligne (`nom port`) : la compléter puis relancer la commande. La commande **remplace la configuration de Caddy** du Raspberry (une copie de la précédente est gardée si elle différait). La liste vaut pour **tout le Raspberry** : un nom retiré de la liste n'est plus annoncé (sauf le nom de la machine, toujours annoncé). Les autres projets s'installent séparément, chacun sur un port différent.

Si l'adresse IP du Raspberry change, le redémarrer ; mieux : réserver son adresse dans la box. Vérifier un alias : `systemctl status avahi-alias@<nom>` (le nom de la machine elle-même n'a pas ce service : Avahi l'annonce déjà).

### Reprendre les données du Mac (une seule fois)

Arrêter d'abord l'application sur le Mac. **La base du Raspberry est remplacée.** Si le `.env` du Mac ou du Raspberry définit `DATA_DIR`, remplacer `data` (Mac) ou `gestion-immo/data` (Raspberry) par ce dossier. S'arrêter à la première erreur.

```sh
test -f data/immo.db && sqlite3 data/immo.db '.backup data/immo-copie.db'   # copie cohérente de la base
ssh utilisateur@immo.local 'systemctl --user stop gestion-immo && rm -f gestion-immo/data/immo.db-journal'
scp data/immo-copie.db utilisateur@immo.local:gestion-immo/data/immo.db
rm data/immo-copie.db
# Seulement pour le site du syndic (ne pas copier tout le .env du Mac) :
grep '^SYNDIC_SITE_' .env | ssh utilisateur@immo.local 'umask 077; { echo; cat; } >> gestion-immo/.env'
ssh utilisateur@immo.local 'systemctl --user start gestion-immo'
```

## Développement

```sh
npm run dev        # serveur (port 3000) + Vite (port 5173), rechargement auto
npm test           # tests Vitest
npm run lint       # ESLint
npx tsc            # vérification des types
```

Un hook git pre-commit (activé par `npm install`) lance `tsc`, le lint et les tests avant chaque commit qui touche du code.

## Architecture

- `server/` : API Express et stockage SQLite (`node:sqlite`).
- `src/` : interface en TypeScript sans framework, construite avec Vite.

Le détail de l'architecture et des règles métier est dans [CLAUDE.md](CLAUDE.md).
