#!/usr/bin/env bash
# =============================================================================
# Testes de RLS em Postgres LOCAL e descartável (nunca em banco real).
#
# Cria o banco "tagtest_rls", aplica o stub do Supabase, todas as migrations
# em ordem e roda os testes de acesso por papel.
#
# Uso:
#   PGHOST=/caminho/socket PGPORT=5432 PGUSER=postgres supabase/tests/rls/run.sh
#
# Migrations históricas que falham em banco novo (schema de produção divergiu
# do histórico) são relatadas e não interrompem a execução; as tabelas usadas
# pelos testes não dependem delas.
# =============================================================================
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../../.." && pwd)"
DB="${RLS_TEST_DB:-tagtest_rls}"
P=(psql -X -q -v ON_ERROR_STOP=1)

case "${PGHOST:-}${PGDATABASE:-}" in
  *supabase.co*|*pooler*) echo "Recusado: parece um banco Supabase real." >&2; exit 2;;
esac

# Cria o banco e aplica as migrations (até $1, se informado).
setup_db() {
  local UNTIL="${1:-}"
  "${P[@]}" -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null || exit 1
  "${P[@]}" -d "$DB" -c "ALTER DATABASE $DB SET search_path = \"\$user\", public, extensions" >/dev/null
  "${P[@]}" -d "$DB" -f "$DIR/supabase_stub.sql" >/dev/null 2>&1 || { echo "stub falhou"; exit 1; }

  for f in "$ROOT"/supabase/migrations/*.sql; do
    name="$(basename "$f")"
    [[ -n "$UNTIL" && "$name" > "$UNTIL" ]] && break
    if [[ "$name" == 20260223000002_fix_search_messages_rpc.sql ]]; then
      # Muda o tipo de retorno de uma função existente: só passa em banco novo
      # removendo a função antes (apenas neste teste local).
      psql -X -q -d "$DB" -c "DROP FUNCTION IF EXISTS public.search_messages(uuid,text,int)" >/dev/null
      tmp="$(mktemp)"
      { grep -v "ON FUNCTION public.search_messages(UUID, TEXT, INT)" "$f"; grep "ON FUNCTION public.search_messages(UUID, TEXT, INT)" "$f"; } > "$tmp"
      f="$tmp"
    fi
    errs="$(psql -X -q -d "$DB" -f "$f" 2>&1 >/dev/null | grep ERROR || true)"
    if [[ -n "$errs" ]]; then
      if [[ "$name" == 2026120* ]]; then echo "FALHA na migration da TAG $name:"; echo "$errs"; return 1; fi
      echo "aviso: $name: $(echo "$errs" | head -1 | sed 's/.*ERROR: *//')"
    fi
  done
}

status=0
# Etapa 3: banco no estado da Etapa 3
setup_db 20261205120000_zz || exit 1
"${P[@]}" -d "$DB" -f "$DIR/etapa3.test.sql" || status=1

# Etapa 4: banco com todas as migrations
setup_db || exit 1
"${P[@]}" -d "$DB" -f "$DIR/etapa4.test.sql" || status=1
exit $status
