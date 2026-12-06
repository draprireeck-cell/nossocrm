# Demonstração local do CRM TAG Klinik

Sobe o CRM **real**, com login, em cima de um Supabase **local e descartável** (Docker),
preenchido com dados **100% fictícios**. Serve para ver as telas e testar fluxos sem
encostar em nenhum banco da TAG.

## Como usar

```bash
npm run demo:up     # sobe banco, login, API e dados fictícios; grava .env.local
npm run dev         # http://localhost:3000
npm run demo:down   # desliga e apaga os containers
```

Logins (senha de todos: `TagDemo#2026`):

| E-mail | Perfil |
|---|---|
| gestor@tag.demo | Gestora (vê tudo) |
| ana.vendas@tag.demo | Vendedora |
| bruno.vendas@tag.demo | Vendedor |
| secretaria@tag.demo | Secretária (sem valores) |

## O que sobe

| Peça | Porta (só 127.0.0.1) |
|---|---|
| Postgres (imagem Supabase) | 54322 |
| GoTrue (login) | 9999 |
| PostgREST (API) | 3001 |
| Storage | rede Docker interna |
| Gateway Node (`gateway.js`, faz o papel do Kong) | 54321 |

Realtime não sobe: as telas atualizam ao recarregar.

## Proteções

- Recusa sobrescrever um `.env.local` que não tenha sido criado por este script.
- Chaves geradas na hora, aleatórias, guardadas em `~/.tag-demo-local` (fora do repositório).
- O seed recusa qualquer URL que não seja `localhost`.
- Não executa `supabase/seed.sql`, `seed-messaging.sql` nem `reset.sql`.
- Nenhum dado real de médico ou paciente; nenhum dado clínico.

## Migrations antigas com erro em banco novo

Ao aplicar `supabase/migrations` do zero, três migrations antigas (anteriores à TAG)
dão erro. O script segue com aviso e **para** se qualquer migration da TAG (`2026120*`) falhar:

- `20260223000002_fix_search_messages_rpc.sql`: o REVOKE/GRANT vem antes do CREATE. O script reordena só na execução local.
- `20260224000000_performance_indexes_and_rls_cache.sql`: referencia `organization_id` em tabela que não tem a coluna.
- `20260409120000_hitl_pending_alerts.sql`: muda o tipo de retorno de uma função sem DROP.

Vale corrigir essas três antes de criar qualquer ambiente novo (homologação, por exemplo).
