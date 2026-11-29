# Déploiement sur Raspberry Pi : conception

## Intention

Installer l'application sur un Raspberry Pi vierge qui sert le réseau local, puis la mettre à jour
souvent avec le moins d'effort possible : une commande lancée depuis le Mac.

## Objectifs

- `npm run deploy` fait la première installation comme les mises à jour (relançable sans risque).
- Les données du Raspberry (`data/`, `.env`) ne sont jamais écrasées.
- Une erreur est visible tout de suite dans le terminal du Mac.

Hors périmètre : mise à jour automatique, accès depuis Internet, authentification, HTTPS,
préparation de la carte SD (Raspberry Pi Imager).

## Approches

| Approche | Pour | Contre |
|---|---|---|
| **Commande depuis le Mac, par SSH (retenue)** | on choisit le moment, erreurs visibles | il faut penser à la lancer |
| Le Raspberry vérifie GitHub chaque nuit | rien à faire | tout `main` part en service, panne silencieuse |

## Contraintes

- Raspberry Pi OS Lite 64 bits, SSH activé.
- Node ≥ 22.13 (`node:sqlite`, `pdfjs-dist`) : Node 24 via NodeSource.
- Dépôt GitHub public : le Raspberry le clone sans identifiants.
- `vite` et `tsx` sont des dépendances de développement : `npm ci` complet.

## Fonctionnement

Les propositions ci-dessous sont les miennes, à corriger au besoin.

- **Cible** : `DEPLOY_HOST=utilisateur@immo.local` dans le `.env` du Mac (ajouté à `.env.example`).
- **Ce qui est déployé** : `origin/main`. La commande s'arrête si des commits ne sont pas poussés et
  avertit seulement s'il reste des modifications non commitées.
- **Fichiers** : `deploy/deploy.sh` (Mac) envoie `deploy/remote.sh` au Raspberry par SSH.
- **Première fois** : installe `git` et Node, clone le dépôt, crée le service systemd **utilisateur**
  `gestion-immo` (port 3000, démarrage avec le Raspberry grâce à `enable-linger`). `sudo` ne sert
  qu'à cette étape.
- **Disposition** : un dossier complet par version dans `~/gestion-immo/releases/`, un lien `current`
  vers la version en service, `data/` et `.env` partagés.
- **Mise à jour** : préparer la nouvelle version à part pendant que l'ancienne tourne, arrêter le
  service, copier `data/immo.db` dans `data/backups-maj/` (10 conservées ; dossier à part pour ne pas
  entrer dans la rotation des 30 sauvegardes quotidiennes), basculer le lien, redémarrer.
- **Vérification** : l'API doit répondre après le redémarrage. Sinon, retour à la dernière version
  qui a répondu (sans réseau ni reconstruction) et affichage des journaux. La base n'est **pas**
  restaurée automatiquement ; le chemin de la copie est affiché.
- **Transfert des données existantes** : une seule fois, à la main, service arrêté
  (`data/immo.db` et `.env`). Commandes dans le README, pour éviter qu'un déploiement écrase la base.

## Vérification du travail

Syntaxe des scripts (`bash -n`), puis essai réel sur le Raspberry (installation, mise à jour).
Sans Raspberry disponible, les scripts restent non éprouvés.
