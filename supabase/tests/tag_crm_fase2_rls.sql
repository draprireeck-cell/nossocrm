-- =============================================================================
-- CRM TAG — Fase 2: verificação de regras (P1, P2, P4, P5, P12) e permissões
--
-- Rodar SOMENTE em banco local/descartável com todas as migrations aplicadas,
-- nunca em produção:
--   psql "$LOCAL_DB_URL" -f supabase/tests/tag_crm_fase2_rls.sql
-- Linhas "ERRO esperado" devem falhar; valores esperados entre parênteses.
-- Todos os dados são fictícios.
-- =============================================================================
\set ON_ERROR_STOP 0
\pset pager off

-- ----- Setup (backend) -----
INSERT INTO organizations (id, name) VALUES ('00000000-0000-0000-0000-00000000000a','TAG');
INSERT INTO auth.users (id,email,raw_app_meta_data) VALUES
 ('10000000-0000-0000-0000-000000000001','gestor@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"admin"}'),
 ('10000000-0000-0000-0000-000000000002','sec@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"secretaria"}'),
 ('10000000-0000-0000-0000-000000000003','v1@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"vendedor"}'),
 ('10000000-0000-0000-0000-000000000004','v2@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"vendedor"}');
INSERT INTO products (id,name,price,organization_id) VALUES
 ('20000000-0000-0000-0000-000000000001','Cota A',100000,'00000000-0000-0000-0000-00000000000a');
INSERT INTO seller_products (organization_id,seller_id,product_id,commission_type,commission_value) VALUES
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','percentual',5),
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','valor_fixo',3000);
INSERT INTO contacts (id,name,organization_id) VALUES
 ('30000000-0000-0000-0000-000000000001','Dr. Fictício Um','00000000-0000-0000-0000-00000000000a'),
 ('30000000-0000-0000-0000-000000000002','Dra. Fictícia Dois','00000000-0000-0000-0000-00000000000a');
CREATE TEMP TABLE st AS SELECT s."order" o, s.id FROM board_stages s JOIN boards b ON b.id=s.board_id
  WHERE b.key='regua-tag' AND b.organization_id='00000000-0000-0000-0000-00000000000a';
GRANT SELECT ON st TO authenticated;
INSERT INTO deals (id,title,value,board_id,stage_id,contact_id,owner_id,product_id,organization_id)
SELECT '40000000-0000-0000-0000-000000000001','Dr. Fictício Um',100000,b.id,(SELECT id FROM st WHERE o=0),
  '30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',b.organization_id
FROM boards b WHERE b.key='regua-tag' AND b.organization_id='00000000-0000-0000-0000-00000000000a';

SET ROLE authenticated;

-- ===== VENDEDOR v1: régua (P4) =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
\echo '--- v1: Contato -> Proposta (ok)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=2) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1: Proposta -> Fechamento sem contrato de intenção (ERRO esperado)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=3) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1: registra intenção e avança para Fechamento (ok)'
UPDATE deals SET intent_signed_on='2026-12-01', intent_document_path='00000000-0000-0000-0000-00000000000a/deal/40000000-0000-0000-0000-000000000001/intencao.pdf',
  stage_id=(SELECT id FROM st WHERE o=3) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1: Fechamento -> Pagamento sem contrato definitivo (ERRO esperado)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=4) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1: conclui venda sem contrato definitivo (ERRO esperado)'
UPDATE deals SET is_won=true WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1: tenta lançar parcela (ERRO esperado)'
INSERT INTO deal_installments (organization_id,deal_id,number,amount) VALUES ('00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001',1,50000);

-- ===== GESTOR: P1 até Fechamento =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: troca vendedor em Fechamento (ok, P1)'
UPDATE deals SET owner_id='10000000-0000-0000-0000-000000000004' WHERE id='40000000-0000-0000-0000-000000000001';
UPDATE deals SET owner_id='10000000-0000-0000-0000-000000000003' WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- gestor: contrato definitivo e Pagamento (ok)'
UPDATE deals SET contract_signed_on='2026-12-05', contract_document_path='00000000-0000-0000-0000-00000000000a/deal/40000000-0000-0000-0000-000000000001/contrato.pdf',
  stage_id=(SELECT id FROM st WHERE o=4) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- gestor: troca vendedor em Pagamento (ERRO esperado, P1)'
UPDATE deals SET owner_id='10000000-0000-0000-0000-000000000004' WHERE id='40000000-0000-0000-0000-000000000001';

-- ===== SECRETÁRIA: parcelas e financeiro (P12) =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'sec vê vendas (1)', count(*) FROM deals;
SELECT 'sec vê produtos (1)', count(*) FROM products;
\echo '--- sec: lança 2 parcelas de 50 mil (ok)'
INSERT INTO deal_installments (id,organization_id,deal_id,number,amount,due_date) VALUES
 ('50000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001',1,50000,'2026-12-10'),
 ('50000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001',2,50000,'2027-01-10');
\echo '--- sec: registra pagamento da parcela 1 (ok)'
UPDATE deal_installments SET paid_on='2026-12-10' WHERE id='50000000-0000-0000-0000-000000000001';
SELECT 'sec vê comissões (0)', count(*) FROM commissions;
SELECT 'sec vê regra de comissão (0)', count(*) FROM seller_products;
\echo '--- sec: altera valor de parcela paga (ERRO esperado)'
UPDATE deal_installments SET amount=1 WHERE id='50000000-0000-0000-0000-000000000001';
\echo '--- sec: lança despesa (ok)'
INSERT INTO financial_entries (organization_id,kind,amount,description,category) VALUES ('00000000-0000-0000-0000-00000000000a','despesa',85.5,'Almoço com lead','alimentação');
SELECT 'sec vê lançamentos (1)', count(*) FROM financial_entries;
\echo '--- sec: edita lançamento (0 linhas)'
UPDATE financial_entries SET amount=1;
\echo '--- sec: muda etapa da venda (0 linhas)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=0);
SELECT 'sec vê auditoria geral (0)', count(*) FROM tag_audit_log;

-- ===== VENDEDOR v1: comissões (P5) =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT 'v1 comissão (5% de 50000 = 2500.00, pendente)', amount, status, rule_type FROM commissions;
SELECT 'v1 vê parcelas (2)', count(*) FROM deal_installments;
SELECT 'v1 vê lançamentos (0)', count(*) FROM financial_entries;
\echo '--- v1: marca comissão como paga (0 linhas)'
UPDATE commissions SET status='paga';
\echo '--- v1: avança para Comissão sem quitação (ERRO esperado)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=5) WHERE id='40000000-0000-0000-0000-000000000001';

-- ===== GESTOR: regra muda, não recalcula; quitação; pagamento de comissão =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: altera regra para 10% (ok)'
UPDATE seller_products SET commission_value=10 WHERE seller_id='10000000-0000-0000-0000-000000000003';
SELECT 'comissão parcela 1 continua 2500.00', amount FROM commissions WHERE installment_id='50000000-0000-0000-0000-000000000001';
UPDATE deal_installments SET paid_on='2027-01-10' WHERE id='50000000-0000-0000-0000-000000000002';
SELECT 'comissão parcela 2 com nova regra (5000.00)', amount FROM commissions WHERE installment_id='50000000-0000-0000-0000-000000000002';
\echo '--- gestor: avança para Comissão com 100% pago (ok)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=5) WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- gestor: paga comissão da parcela 1 (ok)'
UPDATE commissions SET status='paga' WHERE installment_id='50000000-0000-0000-0000-000000000001';
SELECT 'paga com data e responsável', status, paid_on IS NOT NULL, paid_by IS NOT NULL FROM commissions WHERE installment_id='50000000-0000-0000-0000-000000000001';
\echo '--- gestor: altera valor da comissão (ERRO esperado)'
UPDATE commissions SET amount=1 WHERE installment_id='50000000-0000-0000-0000-000000000001';
\echo '--- gestor: estorna parcela 1 com comissão paga (ERRO esperado)'
UPDATE deal_installments SET paid_on=NULL WHERE id='50000000-0000-0000-0000-000000000001';
\echo '--- gestor: estorna parcela 2 (ok, comissão pendente removida)'
UPDATE deals SET stage_id=(SELECT id FROM st WHERE o=4) WHERE id='40000000-0000-0000-0000-000000000001';
UPDATE deal_installments SET paid_on=NULL WHERE id='50000000-0000-0000-0000-000000000002';
SELECT 'comissões restantes (1)', count(*) FROM commissions;
\echo '--- gestor: inserir comissão manual (ERRO esperado)'
INSERT INTO commissions (organization_id,deal_id,installment_id,seller_id,rule_type,rule_value,sale_value,base_amount,amount)
VALUES ('00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','percentual',99,1,1,1);
SELECT 'auditoria da régua', event, coalesce(to_label, from_label) FROM deal_audit_log WHERE event IN ('intent_signed','contract_signed','installment_paid','installment_reverted') ORDER BY changed_at, event;
SELECT 'auditoria geral por entidade', entity, count(*) FROM tag_audit_log GROUP BY entity ORDER BY entity;

-- ===== P2: solicitação de direcionamento =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
\echo '--- sec: solicita direcionamento do lead 2 para v2 (ok)'
INSERT INTO lead_assignment_requests (id,organization_id,contact_id,suggested_owner_id,suggested_product_id,note)
VALUES ('60000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','Indicação do Dr. Um');
\echo '--- sec: segunda solicitação pendente para o mesmo lead (ERRO esperado)'
INSERT INTO lead_assignment_requests (organization_id,contact_id,suggested_owner_id) VALUES ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003');
\echo '--- sec: sugere a si mesma (ERRO esperado)'
INSERT INTO lead_assignment_requests (organization_id,contact_id,suggested_owner_id) VALUES ('00000000-0000-0000-0000-00000000000a','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');
\echo '--- sec: aprova a própria solicitação (0 linhas)'
UPDATE lead_assignment_requests SET status='aprovada';
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT 'v2 vê solicitações (0)', count(*) FROM lead_assignment_requests;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: aprova (ok)'
UPDATE lead_assignment_requests SET status='aprovada', decision_note='ok' WHERE id='60000000-0000-0000-0000-000000000001';
SELECT 'decidida por gestor', status, decided_by IS NOT NULL FROM lead_assignment_requests;
\echo '--- gestor: decide de novo (ERRO esperado)'
UPDATE lead_assignment_requests SET status='recusada' WHERE id='60000000-0000-0000-0000-000000000001';

-- ===== Materiais e mensagens =====
INSERT INTO materials (id,organization_id,title,category,visible_to_vendedor) VALUES
 ('70000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','Script de venda','script_venda',true),
 ('70000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','Contrato interno','contrato_definitivo',false);
INSERT INTO seller_messages (organization_id,seller_id,subject,body) VALUES ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','Reunião','Revisar propostas');
\echo '--- gestor: mensagem para secretária (ERRO esperado)'
INSERT INTO seller_messages (organization_id,seller_id,subject,body) VALUES ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000002','x','y');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT 'v1 vê materiais (1)', count(*) FROM materials;
SELECT 'v1 vê mensagens (1)', count(*) FROM seller_messages;
\echo '--- v1: marca como lida (ok) e tenta editar texto (ERRO esperado)'
UPDATE seller_messages SET read_at=now();
UPDATE seller_messages SET body='editado';
\echo '--- v1: cria material (ERRO esperado)'
INSERT INTO materials (organization_id,title) VALUES ('00000000-0000-0000-0000-00000000000a','x');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT 'v2 vê mensagens de v1 (0)', count(*) FROM seller_messages;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'sec vê materiais (0)', count(*) FROM materials;

-- ===== Storage =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
\echo '--- v2: envia contrato para venda de v1 (ERRO esperado)'
INSERT INTO storage.objects (bucket_id,name) VALUES ('tag-documents','00000000-0000-0000-0000-00000000000a/deal/40000000-0000-0000-0000-000000000001/x.pdf');
\echo '--- v2: lê material liberado (1) e oculto (0)'
RESET ROLE;
INSERT INTO storage.objects (bucket_id,name) VALUES
 ('tag-materials','00000000-0000-0000-0000-00000000000a/70000000-0000-0000-0000-000000000001/script.pdf'),
 ('tag-materials','00000000-0000-0000-0000-00000000000a/70000000-0000-0000-0000-000000000002/contrato.pdf'),
 ('tag-documents','00000000-0000-0000-0000-00000000000a/finance/abc/recibo.pdf');
SET ROLE authenticated;
SELECT 'v2 materiais visíveis (1)', count(*) FROM storage.objects WHERE bucket_id='tag-materials';
SELECT 'v2 comprovantes financeiros (0)', count(*) FROM storage.objects WHERE bucket_id='tag-documents';
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
\echo '--- v1: envia contrato da própria venda (ok)'
INSERT INTO storage.objects (bucket_id,name) VALUES ('tag-documents','00000000-0000-0000-0000-00000000000a/deal/40000000-0000-0000-0000-000000000001/contrato2.pdf');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'sec comprovantes (finance 1 + contrato da venda 1 = 2)', count(*) FROM storage.objects WHERE bucket_id='tag-documents';
RESET ROLE;
