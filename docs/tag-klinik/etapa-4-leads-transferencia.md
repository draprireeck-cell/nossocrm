# TAG Klinik · Etapa 4 · Leads, distribuição e transferência aprovada

Decisões da TAG em 06/12/2026. Nada foi aplicado em banco real.

## Regras

| Tema | Regra |
| --- | --- |
| Cadastro do lead | Obrigatórios: nome, telefone e profissão (médico ou outra). Para médico, também CRM e UF. Para outra profissão, informar qual. E-mail é opcional. |
| CRM | Normalizado (só dígitos, UF maiúscula). O gestor confere e marca como conferido. Alterar CRM, UF ou profissão desfaz a conferência. |
| Vendedor | Não cadastra, não importa e não pede transferência. Só recebe leads autorizados pelo gestor. |
| Distribuição | Manual. A secretária solicita, com motivo obrigatório, e o gestor aprova ou recusa (recusa também exige motivo). O gestor também pode encaminhar direto. |
| O que vai junto | O lead, as vendas em aberto e os compromissos pendentes do responsável anterior. Vendas ganhas ou perdidas, e as comissões delas, ficam com o vendedor original. Compromissos concluídos ficam no histórico. |
| Troca direta | Ninguém troca o responsável de um lead por edição, nem o gestor: a troca só acontece pelas funções de transferência, que registram auditoria. Exceção: o gestor pode dar o primeiro responsável a uma venda sem responsável. |
| Pedido desatualizado | Se o responsável mudou depois da solicitação, a aprovação é bloqueada. O gestor recusa e a secretária pede de novo. |
| Secretária e vendas | A secretária acompanha as vendas pela visão `deals_operational`, que não mostra valores, itens, resumo de IA nem campos personalizados. |
| Assistente de IA | A ferramenta `assignDeal` não troca mais o responsável: ela cria uma solicitação pendente que o gestor aprova. |

## O que muda

| Item | Arquivo |
| --- | --- |
| Colunas de profissão e CRM, validação no banco, tabela de origem do lead | migration `20261206120000_tag_etapa4_leads_transferencia.sql` |
| Tabela `lead_transfer_requests`, gravada só pelas funções `request_lead_transfer`, `approve_lead_transfer`, `reject_lead_transfer`, `cancel_lead_transfer`, `assign_lead` e `validate_lead_crm` | migration |
| Vendedor fora da política de cadastro de leads | migration |
| Formulário do lead com profissão, CRM e UF; telefone obrigatório | `features/contacts/components/ContactFormModal.tsx`, `features/contacts/utils/leadFields.ts` |
| Tela de leads: "Novo lead" e importação ocultos para o vendedor; botões para encaminhar e conferir o CRM; painel de pendências; exclusão só para o gestor | `features/contacts/ContactsPage.tsx`, `components/LeadTransferDialog.tsx`, `components/PendingTransfersPanel.tsx` |
| Importação de planilha: colunas `profissao`, `crm` e `uf`; linhas incompletas viram erro; vendedor recebe 403 | `app/api/contacts/import/route.ts` |
| Serviço e hooks | `lib/supabase/leadTransfers.ts`, `lib/query/hooks/useLeadTransfersQuery.ts` |
| Ferramenta de IA | `lib/ai/tools.ts` (`assignDeal`) |

## Testes

```bash
PGHOST=/caminho/do/socket PGPORT=5432 PGUSER=postgres supabase/tests/rls/run.sh
```

O script roda duas vezes num Postgres local descartável:

1. com o banco no estado da Etapa 3, para as 55 verificações da Etapa 3;
2. com todas as migrations, para as 69 verificações da Etapa 4.

Resultado em 06/12/2026: 124 aprovados, 0 falhas. Usa somente dados fictícios.

A migration também foi verificada assim:

- aplicada duas vezes, sem erro (idempotente);
- desfeita pelo rollback, voltando o schema ao estado da Etapa 3 sem nenhuma diferença.

Aplicação: lint, typecheck, 352 testes unitários, 103 histórias e build aprovados.

## Aplicação em staging

1. Aplicar antes a Etapa 3, se ainda não foi aplicada.
2. Fazer backup e aplicar `supabase/migrations/20261206120000_tag_etapa4_leads_transferencia.sql`.
3. Testar com usuários fictícios:
   - a secretária cadastra um médico sem CRM e é recusada; com CRM, é aceita;
   - a secretária solicita o encaminhamento, e o gestor aprova; as vendas em aberto vão junto, e a venda ganha fica;
   - o vendedor não vê "Novo lead" e não importa;
   - o gestor marca o CRM como conferido.
4. Produção só com aprovação da TAG.

Rollback: `supabase/rollback/20261206120000_tag_etapa4_leads_transferencia.down.sql`.

> **Atenção:** o rollback apaga as colunas de profissão e CRM e o histórico de transferências.

## Pontos de atenção

- **Leads antigos:** sem profissão, não são bloqueados. A obrigatoriedade começa quando alguém informa a profissão ou cadastra um lead novo. Vale um mutirão para completar os cadastros.
- **Outros pontos de cadastro:** a criação de lead na conversa do WhatsApp e no "novo negócio com contato novo" não pede profissão. Pelo usuário, o banco recusa com a mensagem "Informe a profissão do lead". Integrações e webhooks (servidor) continuam gravando. Ajustar essas telas na próxima etapa.
- **CRM repetido:** dois leads com o mesmo CRM são permitidos. Há um índice para consulta, mas não uma trava. Definir se deve haver bloqueio por duplicidade.
- **Alerta do Supabase:** a visão `deals_operational` filtra organização e papel dentro dela mesma, porque roda com os privilégios do dono. O linter do Supabase vai apontá-la como "security definer view". É intencional.
- **Origens do lead:** a tabela `lead_origins` está pronta, mas a tela de cadastro de origens fica para a configuração.
