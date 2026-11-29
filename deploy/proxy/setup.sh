#!/usr/bin/env bash
# Depuis le Mac : deploy/proxy/setup.sh utilisateur@machine.local   (relançable après chaque modification)
set -euo pipefail
cd "$(dirname "$0")"
host=${1:?usage : deploy/proxy/setup.sh utilisateur@machine.local}
ssh "$host" 'mkdir -p raspberry-proxy'
scp -q projects.conf remote.sh "$host:raspberry-proxy/"
ssh -t "$host" 'sudo bash raspberry-proxy/remote.sh'
