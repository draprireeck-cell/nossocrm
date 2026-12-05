# TAG Klinik · Etapa 3 · Segurança e base de acesso

Implementa as seções 4 e 7 do plano técnico da Etapa 2. Nada foi aplicado em banco real.

## O que muda

| Item | Antes | Depois | Arquivo |
| --- | --- | --- | --- |
| Papéis | `admin` e `vendedor` | gestor (`admin` legado), secretária, vendedor | migration, `lib/auth/roles.ts` |
| Carteira do vendedor | via todos os leads, vendas e compromissos da organização | vê e altera só os próprios | migration, seção 5 |
| Secretária | não existia | vê e cadastra leads e agenda; não vê vendas nem valores; lead criado por ela nasce sem responsável | migration |
| Troca de responsável | qualquer usuário | só o gestor (a Etapa 4 troca por solicitação aprovada) | trigger `guard_owner_change` |
| Exclusão de lead e venda | qualquer usuário da organização | só o gestor | migration |
| Perfis (S6, S7) | todos os perfis de todas as organizações; usuário podia trocar o próprio papel e a organização | só a própria organização; papel e organização mudam só pelo servidor | migration |
| Chaves de IA e token do Telegram (S1) | legíveis no navegador (`select('*')`) | colunas sem leitura para usuários; servidor lê com `lib/supabase/orgSecrets.ts` | migration, rotas de IA |
| Convites | qualquer usuário lia o token (podia criar conta de gestor) | só o gestor | migration |
| Auditoria (S5) | sem `organization_id` | com `organization_id` | migration |
| Anexos de venda (S2, S8) | qualquer usuário autenticado lia qualquer anexo | acesso segue a venda; tipos permitidos no bucket e no cliente | migration, `lib/supabase/dealFiles.ts` |
| Avatares | qualquer usuário apagava o avatar de outro | cada um grava e apaga só o próprio | migration |
| Assistente de IA com ferramentas | qualquer usuário (ferramentas ignoram a carteira) | só o gestor, até a Etapa 4 | `app/api/ai/chat/route.ts` |

## Testes

```bash
PGHOST=/caminho/do/socket PGPORT=5432 PGUSER=postgres supabase/tests/rls/run.sh
```

O script cria um Postgres local descartável, aplica todas as migrations e roda 55 verificações por papel (P1–P12 do plano, mais S5 e S8). Usa somente dados fictícios e recusa hosts do Supabase.

Resultado em 05/12/2026: 55 aprovados, 0 falhas. O rollback também foi verificado: aplicado depois da migration, devolveu políticas, permissões, funções e buckets ao estado anterior, sem nenhuma diferença.

## Aplicação em staging (antes da produção)

1. Fazer backup (`pg_dump`) e confirmar o PITR.
2. Aplicar `supabase/migrations/20261205120000_tag_etapa3_seguranca_base.sql`.
3. Testar com um usuário fictício de cada papel:
   - o vendedor não vê o lead de outro vendedor;
   - a secretária não vê vendas;
   - o gestor vê tudo;
   - a tela de IA continua mostrando apenas a chave mascarada.
4. Só depois, com aprovação da TAG, aplicar em produção, fora do horário comercial.

Rollback: `supabase/rollback/20261205120000_tag_etapa3_seguranca_base.down.sql`. Ele reabre as falhas corrigidas, por isso só deve ser usado com aprovação.

## Pontos de atenção

- **O histórico de migrations não reconstrói o banco do zero.** Três migrations antigas falham em banco novo:
  - `20260223000002`: muda o tipo de retorno de uma função;
  - `20260224000000`: cria índices em colunas `organization_id` inexistentes em `leads` e `ai_decisions`;
  - `20260409120000`: também muda o tipo de retorno de uma função.

  O schema de produção divergiu do histórico. Antes de qualquer restauração, gerar o schema de produção com `supabase db dump`.
- **Coluna nova em `organization_settings` precisa de `GRANT SELECT (coluna) ... TO authenticated`.** Sem isso, a coluna fica ilegível para os usuários.
- **Vendas e leads sem responsável só aparecem para o gestor.**
- **O bucket público `messaging-media` não foi alterado.** Não usar para documentos da TAG.

## Fica para as próximas etapas

- Etapa 4:
  - visão operacional da régua para a secretária, sem valores;
  - transferência por solicitação aprovada;
  - ferramentas da IA respeitando a carteira.
- Migração de dados `admin` → `gestor`: opcional, porque o banco já trata `admin` como gestor.
- Bucket privado de materiais (Etapa 7).
