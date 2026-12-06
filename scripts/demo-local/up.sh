#!/usr/bin/env bash
# Sobe um Supabase LOCAL e descartável (Docker) com dados 100% fictícios para ver o
# CRM rodando com login. Não toca em nenhum banco real.
#
#   npm run demo:up      -> sobe tudo e grava .env.local apontando para localhost
#   npm run dev          -> abre o CRM em http://localhost:3000
#   npm run demo:down    -> desliga e apaga os containers da demonstração
#
# Proteções:
#   - Recusa sobrescrever um .env.local que não tenha sido criado por este script.
#   - Gera chaves novas e aleatórias a cada ambiente (guardadas fora do repositório).
#   - Não roda supabase/seed.sql, seed-messaging.sql nem reset.sql.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
STATE="${DEMO_STATE_DIR:-$HOME/.tag-demo-local}"
NET=tagdemo-net
DB=tagdemo-db
MARKER="# TAG-DEMO-LOCAL"

IMG_DB=supabase/postgres:15.8.1.085
IMG_AUTH=supabase/gotrue:v2.180.0
IMG_REST=postgrest/postgrest:v12.2.12
IMG_STORAGE=supabase/storage-api:v1.28.0

say() { printf '\n== %s\n' "$*"; }
die() { printf 'ERRO: %s\n' "$*" >&2; exit 1; }

# ---------- Pré-requisitos
command -v docker >/dev/null || die "Docker não encontrado."
command -v node >/dev/null || die "Node não encontrado."
if ! docker info >/dev/null 2>&1; then
  if command -v dockerd >/dev/null && [ "$(id -u)" = 0 ]; then
    say "Iniciando o Docker"
    (dockerd >/tmp/tagdemo-dockerd.log 2>&1 &)
    for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
  fi
  docker info >/dev/null 2>&1 || die "O Docker não está rodando."
fi

ENV_FILE="$ROOT/.env.local"
if [ -f "$ENV_FILE" ] && ! grep -q "$MARKER" "$ENV_FILE"; then
  die ".env.local já existe e não é da demonstração. Renomeie-o antes (ex.: .env.local.bak)."
fi

if docker ps --format '{{.Names}}' | grep -qx "$DB"; then
  echo "A demonstração já está rodando. Para recomeçar do zero: npm run demo:down"
  exit 0
fi

# ---------- Chaves locais
mkdir -p "$STATE"
chmod 700 "$STATE"
node "$DIR/keys.js" > "$STATE/keys.env"
chmod 600 "$STATE/keys.env"
# shellcheck disable=SC1091
. "$STATE/keys.env"
export DEMO_SERVICE_KEY DEMO_DB_CONTAINER="$DB"

say "Baixando imagens (só na primeira vez)"
for img in "$IMG_DB" "$IMG_AUTH" "$IMG_REST" "$IMG_STORAGE"; do docker pull -q "$img" >/dev/null; done

docker network create "$NET" >/dev/null 2>&1 || true
psql_db() { docker exec -i "$DB" psql -U "${1:-postgres}" -h localhost -d postgres "${@:2}"; }

say "Banco de dados"
docker run -d --name "$DB" --network "$NET" -p 127.0.0.1:54322:5432 \
  -e POSTGRES_PASSWORD="$DEMO_DB_PASSWORD" -e JWT_SECRET="$DEMO_JWT_SECRET" -e JWT_EXP=3600 \
  "$IMG_DB" postgres -c config_file=/etc/postgresql/postgresql.conf >/dev/null
for _ in $(seq 1 90); do docker exec "$DB" pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 2; done
sleep 5
psql_db supabase_admin -qc "alter role authenticator with password '$DEMO_DB_PASSWORD';
  alter role supabase_auth_admin with password '$DEMO_DB_PASSWORD';
  alter role supabase_storage_admin with password '$DEMO_DB_PASSWORD';"

say "Login (GoTrue)"
docker run -d --name tagdemo-auth --network "$NET" -p 127.0.0.1:9999:9999 \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://localhost:54321 \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$DEMO_DB_PASSWORD@$DB:5432/postgres" \
  -e GOTRUE_SITE_URL=http://localhost:3000 -e GOTRUE_URI_ALLOW_LIST='*' -e GOTRUE_DISABLE_SIGNUP=true \
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_SECRET="$DEMO_JWT_SECRET" \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_EXTERNAL_PHONE_ENABLED=false \
  "$IMG_AUTH" >/dev/null
for _ in $(seq 1 30); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:9999/health >/dev/null || die "GoTrue não subiu (docker logs tagdemo-auth)."

say "Arquivos (Storage)"
docker run -d --name tagdemo-storage --network "$NET" \
  -e ANON_KEY="$DEMO_ANON_KEY" -e SERVICE_KEY="$DEMO_SERVICE_KEY" -e AUTH_JWT_SECRET="$DEMO_JWT_SECRET" -e PGRST_JWT_SECRET="$DEMO_JWT_SECRET" \
  -e DATABASE_URL="postgres://supabase_storage_admin:$DEMO_DB_PASSWORD@$DB:5432/postgres" \
  -e FILE_SIZE_LIMIT=52428800 -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage \
  -e TENANT_ID=stub -e REGION=stub -e GLOBAL_S3_BUCKET=stub -e ENABLE_IMAGE_TRANSFORMATION=false \
  "$IMG_STORAGE" >/dev/null
for _ in $(seq 1 60); do
  [ "$(psql_db postgres -tAc "select count(*) from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='public'")" = 1 ] && break
  sleep 2
done

say "Migrations do projeto"
for f in "$ROOT"/supabase/migrations/*.sql; do
  name="$(basename "$f")"
  src="$f"
  if [ "$name" = 20260223000002_fix_search_messages_rpc.sql ]; then
    # Em banco novo, o REVOKE/GRANT vem antes do CREATE; reordena só aqui (o arquivo não muda).
    psql_db postgres -qc "DROP FUNCTION IF EXISTS public.search_messages(uuid,text,int)" >/dev/null
    src="$(mktemp)"
    { grep -v "ON FUNCTION public.search_messages(UUID, TEXT, INT)" "$f"; grep "ON FUNCTION public.search_messages(UUID, TEXT, INT)" "$f"; } > "$src"
  fi
  errs="$(psql_db postgres -q < "$src" 2>&1 >/dev/null | grep ERROR || true)"
  if [ -n "$errs" ]; then
    case "$name" in
      2026120*) die "migration da TAG $name falhou: $errs" ;;
      *) echo "aviso (migration antiga): $name: $(echo "$errs" | head -1 | sed 's/.*ERROR: *//')" ;;
    esac
  fi
done

say "API (PostgREST)"
docker run -d --name tagdemo-rest --network "$NET" -p 127.0.0.1:3001:3000 \
  -e PGRST_DB_URI="postgres://authenticator:$DEMO_DB_PASSWORD@$DB:5432/postgres" \
  -e PGRST_DB_SCHEMAS=public,graphql_public -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$DEMO_JWT_SECRET" \
  -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
  "$IMG_REST" >/dev/null

say "Gateway local"
STORAGE_IP="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$NET\").IPAddress}}" tagdemo-storage)"
STORAGE_HOST="$STORAGE_IP" nohup node "$DIR/gateway.js" > "$STATE/gateway.log" 2>&1 &
echo $! > "$STATE/gateway.pid"
for _ in $(seq 1 30); do curl -sf -o /dev/null "http://localhost:54321/rest/v1/" -H "apikey: $DEMO_ANON_KEY" && break; sleep 1; done

say "Dados fictícios"
DEMO_SUPABASE_URL=http://localhost:54321 node "$DIR/seed.js"

cat > "$ENV_FILE" <<EOF
$MARKER — gerado por scripts/demo-local/up.sh. Banco LOCAL descartável; não usar em produção.
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$DEMO_ANON_KEY
SUPABASE_SECRET_KEY=$DEMO_SERVICE_KEY
NEXT_PUBLIC_APP_URL=http://localhost:3000
INSTALLER_ENABLED=false
EOF
chmod 600 "$ENV_FILE"

cat <<'EOF'

Pronto. Agora rode:  npm run dev   e abra http://localhost:3000

Logins fictícios (senha de todos: TagDemo#2026)
  gestor@tag.demo         Gestora
  ana.vendas@tag.demo     Vendedora
  bruno.vendas@tag.demo   Vendedor
  secretaria@tag.demo     Secretária

Para desligar e apagar: npm run demo:down
EOF
