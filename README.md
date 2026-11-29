# Gestion immo

Application personnelle de suivi du coût de logements : dépenses et rentrées, catégories, opérations récurrentes, avec plusieurs logements indépendants. L'interface est en français.

## Fonctionnalités

- Plusieurs logements, chacun avec ses propres catégories et opérations.
- Saisie des dépenses et des rentrées ; le solde est calculé (rentrées − dépenses).
- Opérations récurrentes (mensuelles, trimestrielles, annuelles) générées automatiquement jusqu'à aujourd'hui.
- Aperçu des opérations récurrentes de l'année suivante, sans rien écrire.
- Accueil : solde de l'année et montants du mois, histogramme mensuel, barres par catégorie, dernières opérations et évolution d'une catégorie année par année.
- Export et import JSON (import en fusion, sans suppression).
- Sauvegarde quotidienne automatique de la base (au démarrage et tant que le serveur tourne).
- Documents de chaque logement (PDF) : liste par année, case « Imprimé » à cocher à la main, ajout manuel, téléchargement quotidien depuis le site du syndic de chaque logement, types à votre main (renommer un type déplace les fichiers).
- Double sauvegarde : documents et base sont copiés sur un second stockage (clé USB), avec alerte s'il manque.
- Les appels de fonds du syndic créent automatiquement leur dépense.
- Un « Avis de taxes foncières » ajouté à la main crée sa dépense (« Somme à payer », à la date limite de paiement), un document « Assurance habitation » aussi (« Montant à payer », à la date « avant le »). Une règle récurrente existante (taxe foncière ou assurance) n'est pas touchée : supprimez-la sur la page des opérations récurrentes pour éviter les doublons. Ces deux types ne peuvent être ni renommés ni supprimés.
- Chaque logement peut ne payer qu'une part d'un avis (en pour cent, dans « Types de documents ») ; changer la part ne modifie pas les dépenses déjà créées.
- Un fichier déjà présent dans un logement ne peut pas y être ajouté une seconde fois.

## Prérequis

- Node.js ≥ 22.13 (le stockage utilise le module intégré `node:sqlite`, sans dépendance native).

## Utilisation

```sh
npm install
npm start
```

L'application est alors disponible sur http://localhost:3000.

Les données sont stockées dans un seul fichier, `data/immo.db`, qui n'est pas versionné. Une copie quotidienne est faite dans `data/backups/` (30 conservées). Les documents sont dans `data/documents/`. Variables d'environnement : `PORT` (défaut 3000), `DATA_DIR` (défaut `./data`), `DOCUMENTS_DIR` (défaut `<DATA_DIR>/documents`) et `SECOND_STORAGE_DIR` (second stockage, vide par défaut) ; modèle : `.env.example`.

## Syndics

Chaque logement peut avoir son syndic, et en changer.

1. Décrire chaque syndic dans le `.env`, un bloc numéroté chacun (modèle : `.env.example`), puis relancer le serveur :
   ```
   SYNDIC_1_NAME=Syndic A
   SYNDIC_1_TYPE=crypto
   SYNDIC_1_URL=https://syndic-a.example
   SYNDIC_1_USER=…
   SYNDIC_1_PASSWORD=…
   ```
   Types de sites reconnus : `crypto` et `orchestra`.
2. Sur la page **Logements**, choisir le syndic de chaque logement. Un syndic ne sert qu'à un logement.

Au changement de syndic, les anciens documents et leurs dépenses restent, et le nouveau ajoute les siens. Synchroniser **avant** de changer : l'ancien site n'est ensuite plus contacté. Limite : des archives de l'ancien republiées par le nouveau apparaissent en double, et un ancien appel de fonds republié crée une seconde dépense. Un document de syndic ne peut pas être supprimé : vérifier le logement avant de synchroniser. Renommer un bloc oblige à rechoisir le syndic du logement (rien n'est retéléchargé) ; changer l'adresse d'un site fait retélécharger ses documents.

### Mise à jour depuis un syndic unique

Les variables `SYNDIC_SITE_*` ne sont plus lues : les renommer en bloc `SYNDIC_1_*` avec `SYNDIC_1_TYPE=crypto`, sur le Mac comme sur le Raspberry. À la première synchronisation réussie, le logement du compte et ses documents sont repris, sans retéléchargement.

## Installation sur un Raspberry Pi

L'application n'a pas d'authentification : réservez-la au réseau local, sans redirection de port sur la box.

1. Avec Raspberry Pi Imager, installer Raspberry Pi OS Lite **64 bits** en activant SSH (nom d'hôte `immo` par exemple).
2. Sur le Mac, pour ne pas retaper le mot de passe : `ssh-copy-id utilisateur@immo.local`.
3. Dans le `.env` du Mac : `DEPLOY_HOST=utilisateur@immo.local`.
4. `npm run deploy`

L'application est alors sur http://immo.local:3000 et démarre avec le Raspberry.

La même commande met à jour : elle déploie `origin/main` (pousser d'abord), construit la nouvelle version pendant que l'ancienne tourne, copie la base dans `data/backups-maj/` (10 conservées) puis bascule. Si la nouvelle version ne répond pas, la précédente est rétablie ; la base n'est pas restaurée automatiquement. Le service est un service systemd de votre utilisateur. Journaux, sur le Raspberry : `journalctl --user-unit gestion-immo -f` ; redémarrage : `systemctl --user restart gestion-immo`. Un `DATA_DIR` défini dans le `.env` du Raspberry doit être un chemin absolu.

### Clé USB de sauvegarde

À faire **après** la reprise des données du Mac (plus bas), si vous la faites. Sur le Raspberry, clé formatée en exFAT :

1. Brancher la clé et relever son identifiant : `lsblk -f` (colonne UUID).
2. `sudo mkdir -p /media/cle`, puis ajouter à `/etc/fstab` (une seule ligne ; `uid`/`gid` donnés par `id -u` et `id -g`) :
   ```
   UUID=XXXX-XXXX /media/cle exfat nofail,x-systemd.automount,x-systemd.device-timeout=2,uid=1000,gid=1000,umask=022 0 0
   ```
   `nofail` : le Raspberry démarre sans la clé. `x-systemd.automount` : elle est remontée après un rebranchement.
3. `sudo systemctl daemon-reload && sudo systemctl restart local-fs.target remote-fs.target`
4. Créer le dossier et son témoin : `mkdir -p /media/cle/gestion-immo && touch /media/cle/gestion-immo/.gestion-immo-cle`
5. Dans `~/gestion-immo/.env` : `SECOND_STORAGE_DIR=/media/cle/gestion-immo`, puis `systemctl --user restart gestion-immo`.

Sans le témoin, l'application n'écrit rien : une clé débranchée n'est jamais remplacée par un dossier de la carte SD. Le témoin retient l'identifiant de la base ; une autre base ne peut ni lire ni écraser la sauvegarde. Pour donner volontairement la clé à la base actuelle : `: > /media/cle/gestion-immo/.gestion-immo-cle`. Ses copies de base du même jour seront alors remplacées ; un document de même chemin mais de taille différente est mis de côté (« (ancien …) ») ; à taille égale, le fichier de la clé est gardé et tenu pour la copie. Mieux vaut donc vider le dossier de la clé s'il vient d'une autre installation dont vous n'avez plus besoin.

La clé contient `documents/{logement}/{année}/{type}/{nom}.pdf` et `base/immo-AAAA-MM-JJ.db` (30 conservées).

### Restaurer après une panne de la carte SD

Les chemins ci-dessous sont ceux par défaut : avec un `DATA_DIR` personnalisé, y copier la base à la place de `~/gestion-immo/data`.

1. Préparer une nouvelle carte et réinstaller (section « Installation sur un Raspberry Pi »). Le Raspberry réinstallé a une nouvelle clé SSH : sur le Mac, lancer d'abord `ssh-keygen -R immo.local` (avec votre nom d'hôte).
2. Monter la clé (étapes 1 à 3 de « Clé USB de sauvegarde » ; **ne pas recréer le témoin**).
3. `systemctl --user stop gestion-immo && rm -f ~/gestion-immo/data/immo.db-journal`
4. Recréer `~/gestion-immo/.env` : il n'est **pas** sauvegardé (blocs `SYNDIC_*` à ressaisir, `SECOND_STORAGE_DIR`, et `DATA_DIR`/`DOCUMENTS_DIR` si vous les utilisiez).
5. `ls /media/cle/gestion-immo/base/` puis copier la plus récente : `cp /media/cle/gestion-immo/base/immo-AAAA-MM-JJ.db ~/gestion-immo/data/immo.db`
6. `systemctl --user start gestion-immo` : les documents reviennent de la clé à la première synchronisation.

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
# Les documents (avec un DOCUMENTS_DIR, adapter les deux chemins) :
test -d data/documents && ssh utilisateur@immo.local 'mkdir -p gestion-immo/data/documents' && scp -r data/documents/. utilisateur@immo.local:gestion-immo/data/documents/
# Seulement les syndics (ne pas copier tout le .env du Mac) :
grep -E '^SYNDIC_[0-9]+_' .env | ssh utilisateur@immo.local 'umask 077; { echo; cat; } >> gestion-immo/.env'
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
