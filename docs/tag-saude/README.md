# CRM Tag Saúde

Cópia do CRM TAG (venda de cotas) adaptada para a venda do cartão de benefícios
Tag Saúde. Vive na branch `tag-saude` e usa um **banco Supabase separado**; o CRM
das cotas (branch `claude/eager-johnson-b8t5bc`, banco `nossocrm`) não muda.

## O que muda em relação ao CRM das cotas

| Área | CRM das cotas | CRM Tag Saúde |
|---|---|---|
| Régua | 6 etapas (Contato → Comissão) | 8 etapas: Oferta → Explicação → Documentos → Contrato → Pagamento → Cadastro Tenex → Onboarding → NPS 7 dias |
| Travas | contrato de intenção, contrato definitivo, 100% pago | documentos do cliente → contrato assinado → 1º pagamento → cadastro no Tenex → onboarding enviado |
| Perfis | Gestor, Secretária, Vendedor | Consultor (vê tudo), Operacional (tudo menos Financeiro), Vendedor (só os próprios leads e produção) |
| Ficha da venda | — | PF/empresa, plano (produto), nº de vidas, valor mensal, forma de pagamento, NPS |
| Produtos | nome, preço | público (PF/empresa), preço, cobrança e características; planos iniciais do Tag Saúde |
| Metas | não há | meta mensal por vendedor (vendas e valor), definida pelo consultor e vista no painel do vendedor |
| Alertas | lead parado 3 dias | lead parado 2 dias (escala ao consultor em 4) |
| Leads | especialidade, CRM/CFM | segmento, CPF/CNPJ (importação de Excel aceita os dois nomes de coluna) |

O papel "consultor" continua gravado como `admin` e o "operacional" como
`secretaria`, para reaproveitar as regras de acesso do banco.

## Banco de teste

Projeto Supabase `crm-tag-saude-teste` (região São Paulo). Montado em 20/12/2026 com
as 51 migrações do CRM TAG + `20261220000000_tag_saude.sql`.

As migrações herdadas do NossoCRM não rodam limpas num banco novo. Para montar
outro banco do zero foi preciso:

1. antes de `20260223000002_fix_search_messages_rpc.sql`: apagar
   `public.search_messages(uuid,text,integer)` e criar um esboço com o retorno novo;
2. em `20260224000000_performance_indexes_and_rls_cache.sql`: pular os índices de
   `organization_id` em `ai_decisions` e `messaging_webhook_events` (colunas não existem);
3. antes de `20260409120000_hitl_pending_alerts.sql`: `create extension pg_cron, pg_net`
   e apagar `expire_old_pending_advances()` e `trigger_hitl_alerts()`.

## Publicar (somente com o sim da Priscilla)

1. Criar um projeto de hospedagem próprio para o Tag Saúde (Vercel ou Cloudflare),
   apontando para a branch `tag-saude` e para as chaves do banco Tag Saúde.
2. Abrir `/install` ou `/setup` para criar a organização e o primeiro consultor.
3. A branch tem `git.deploymentEnabled.tag-saude = false` no `vercel.json` para que os
   projetos Vercel das cotas não gerem prévias desta branch com o banco das cotas.
   Ao criar o projeto próprio, remova essa linha nele.
