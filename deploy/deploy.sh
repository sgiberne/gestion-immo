#!/usr/bin/env bash
# À lancer depuis le Mac (npm run deploy) : installe ou met à jour l'application sur le Raspberry.
set -euo pipefail
cd "$(dirname "$0")/.."

# La variable d'environnement l'emporte sur le .env.
if [ -z "${DEPLOY_HOST:-}" ] && [ -f .env ]; then
  DEPLOY_HOST=$(env -u DEPLOY_HOST node -e 'process.loadEnvFile(".env"); console.log(process.env.DEPLOY_HOST ?? "")')
fi
if [ -z "${DEPLOY_HOST:-}" ]; then
  echo "DEPLOY_HOST manquant : ajoutez DEPLOY_HOST=utilisateur@immo.local dans le .env." >&2
  exit 1
fi

git fetch -q origin main
if [ "$(git rev-list --count origin/main..main)" -gt 0 ]; then
  echo "Des commits de main ne sont pas poussés : lancez « git push » puis recommencez." >&2
  exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
  echo "Attention : les modifications non commitées ne seront pas déployées."
fi

echo "Déploiement de $(git log -1 --format='%h %s' origin/main) sur $DEPLOY_HOST"
# Le script envoyé est celui de origin/main, comme le code : pas une version en cours de modification.
# Écrit à part puis renommé : un déploiement en cours ne voit pas son script changer.
git show origin/main:deploy/remote.sh |
  ssh "$DEPLOY_HOST" 'cat > .gestion-immo-deploy.new && mv .gestion-immo-deploy.new .gestion-immo-deploy.sh'
# -t : à la première installation, sudo peut demander un mot de passe sur le Raspberry.
ssh -t "$DEPLOY_HOST" 'bash .gestion-immo-deploy.sh'
