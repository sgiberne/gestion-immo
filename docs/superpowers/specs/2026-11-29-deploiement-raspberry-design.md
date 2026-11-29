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
- Node ≥ 22.5 (`node:sqlite`) : Node 24 via NodeSource.
- Dépôt GitHub public : le Raspberry le clone sans identifiants.
- `vite` et `tsx` sont des dépendances de développement : `npm ci` complet.

## Fonctionnement

Les propositions ci-dessous sont les miennes, à corriger au besoin.

- **Cible** : `DEPLOY_HOST=utilisateur@immo.local` dans le `.env` du Mac (ajouté à `.env.example`).
- **Ce qui est déployé** : `origin/main`. La commande s'arrête si des commits ne sont pas poussés et
  avertit seulement s'il reste des modifications non commitées.
- **Fichiers** : `deploy/deploy.sh` (Mac) envoie `deploy/remote.sh` au Raspberry par SSH.
  Le mot de passe `sudo` peut être demandé.
- **Première fois** : installe `git` et Node, clone dans `~/gestion-immo`, crée le service systemd
  `gestion-immo` (démarrage automatique, port 3000).
- **Mise à jour** : arrêter le service, copier `data/immo.db` dans `data/backups-maj/`
  (10 conservées ; dossier à part pour ne pas entrer dans la rotation des 30 sauvegardes
  quotidiennes), récupérer le code, `npm ci`, construire, redémarrer.
- **Démarrage** : le service lance le serveur sans reconstruire ; le build a lieu au déploiement.
- **Vérification** : l'API doit répondre après le redémarrage. Sinon, retour au commit précédent,
  reconstruction, redémarrage, et affichage des journaux. La base n'est **pas** restaurée
  automatiquement ; le chemin de la copie est affiché.
- **Transfert des données existantes** : une seule fois, à la main, service arrêté
  (`data/immo.db` et `.env`). Commandes dans le README, pour éviter qu'un déploiement écrase la base.

## Vérification du travail

Syntaxe des scripts (`bash -n`), puis essai réel sur le Raspberry (installation, mise à jour).
Sans Raspberry disponible, les scripts restent non éprouvés.
