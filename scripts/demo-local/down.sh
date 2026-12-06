#!/usr/bin/env bash
# Desliga a demonstração local: para o gateway e apaga os containers e a rede tagdemo-*.
# Mantém o .env.local para você decidir o que fazer com ele (é só da demonstração).
set -uo pipefail

STATE="${DEMO_STATE_DIR:-$HOME/.tag-demo-local}"

if [ -f "$STATE/gateway.pid" ]; then
  kill "$(cat "$STATE/gateway.pid")" 2>/dev/null || true
  rm -f -- "$STATE/gateway.pid"
fi

for c in tagdemo-rest tagdemo-storage tagdemo-auth tagdemo-db; do
  docker rm -f -v "$c" >/dev/null 2>&1 && echo "removido: $c"
done
docker network rm tagdemo-net >/dev/null 2>&1 || true
rm -f -- "$STATE/keys.env"

echo "Demonstração desligada. O .env.local continua apontando para localhost; renomeie-o se for usar outro banco."
