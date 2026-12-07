-- =============================================================================
-- CRM TAG — Fase 1: verificação de permissões e regras de negócio
--
-- Rodar SOMENTE em banco local/descartável, com todas as migrations aplicadas
-- (ex.: `supabase start` + `supabase db reset`), nunca em produção:
--   psql "$LOCAL_DB_URL" -f supabase/tests/tag_crm_fase1_rls.sql
-- Linhas marcadas "ERRO esperado" devem falhar; contagens indicam o esperado
-- entre parênteses. Todos os dados são fictícios.
-- =============================================================================
\set ON_ERROR_STOP 0
\pset pager off
-- Setup (como backend/postgres)
INSERT INTO organizations (id, name) VALUES ('00000000-0000-0000-0000-00000000000a','TAG') ;
INSERT INTO organizations (id, name) VALUES ('00000000-0000-0000-0000-00000000000b','Outra') ;
SELECT 'regua stages', count(*) FROM board_stages s JOIN boards b ON b.id=s.board_id WHERE b.key='regua-tag';
-- usuário sem convite => recusado
INSERT INTO auth.users (email) VALUES ('intruso@gmail.com');
-- gestor via app_metadata
INSERT INTO auth.users (id,email,raw_app_meta_data) VALUES ('10000000-0000-0000-0000-000000000001','gestor@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"admin"}');
-- user_metadata não dá acesso
INSERT INTO auth.users (email,raw_user_meta_data) VALUES ('hacker@x.com','{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"admin"}');
-- convites por email
INSERT INTO organization_invites (organization_id,email,role) VALUES ('00000000-0000-0000-0000-00000000000a','Sec@Gmail.com','secretaria'),('00000000-0000-0000-0000-00000000000a','v1@gmail.com','vendedor'),('00000000-0000-0000-0000-00000000000a','v2@gmail.com','vendedor');
INSERT INTO auth.users (id,email) VALUES ('10000000-0000-0000-0000-000000000002','sec@gmail.com'),('10000000-0000-0000-0000-000000000003','v1@gmail.com'),('10000000-0000-0000-0000-000000000004','v2@gmail.com');
SELECT 'profiles', email, role, active FROM profiles ORDER BY email;
SELECT 'invites usados', count(*) FROM organization_invites WHERE used_at IS NOT NULL;
-- limite 10 vendedores
DO $$ BEGIN FOR i IN 1..9 LOOP INSERT INTO auth.users (email,raw_app_meta_data) VALUES ('extra'||i||'@x.com', '{"organization_id":"00000000-0000-0000-0000-00000000000a","role":"vendedor"}'); END LOOP; END $$;
SELECT 'vendedores ativos (esperado 10 e erro acima)', count(*) FROM profiles WHERE role='vendedor' AND active;
DELETE FROM auth.users WHERE email LIKE 'extra%'; DELETE FROM profiles WHERE email LIKE 'extra%';
-- produtos
INSERT INTO products (id,name,price,organization_id) VALUES ('20000000-0000-0000-0000-000000000001','Cota A',100000,'00000000-0000-0000-0000-00000000000a'),('20000000-0000-0000-0000-000000000002','Cota B',150000,'00000000-0000-0000-0000-00000000000a');
INSERT INTO seller_products (organization_id,seller_id,product_id) VALUES ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001');
INSERT INTO contacts (id,name,organization_id,specialty) VALUES ('30000000-0000-0000-0000-000000000001','Dr. Teste Um','00000000-0000-0000-0000-00000000000a','Ortopedia'),('30000000-0000-0000-0000-000000000002','Dra. Teste Dois','00000000-0000-0000-0000-00000000000a','Dermato');

-- ===== como GESTOR =====
SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: direciona lead 1 para v1 com Cota A (ok)'
INSERT INTO deals (id,title,value,board_id,stage_id,contact_id,owner_id,product_id,organization_id)
SELECT '40000000-0000-0000-0000-000000000001','Dr. Teste Um',100000,b.id,s.id,'30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',b.organization_id
FROM boards b JOIN board_stages s ON s.board_id=b.id AND s."order"=0 WHERE b.key='regua-tag' AND b.organization_id='00000000-0000-0000-0000-00000000000a';
\echo '--- gestor: segunda venda para o mesmo comprador (ERRO esperado)'
INSERT INTO deals (title,contact_id,owner_id,organization_id) VALUES ('dup','30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a');
\echo '--- gestor: Cota B para v1 (não liberada, ERRO esperado)'
INSERT INTO deals (title,contact_id,owner_id,product_id,organization_id) VALUES ('x','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a');
\echo '--- gestor: lead para secretaria (ERRO esperado)'
INSERT INTO deals (title,contact_id,owner_id,organization_id) VALUES ('x','30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a');
SELECT 'gestor vê deals', count(*) FROM deals;
SELECT 'gestor vê produtos', count(*) FROM products;
SELECT 'gestor vê convites', count(*) FROM organization_invites;
\echo '--- gestor: desativa v2 (ok)'
UPDATE profiles SET active=false WHERE id='10000000-0000-0000-0000-000000000004';
\echo '--- gestor: tira o próprio admin (ERRO esperado)'
UPDATE profiles SET role='vendedor' WHERE id='10000000-0000-0000-0000-000000000001';

-- ===== como VENDEDOR v1 =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT 'v1 vê deals (1)', count(*) FROM deals;
SELECT 'v1 vê contatos (1)', count(*) FROM contacts;
SELECT 'v1 vê produtos (1)', count(*) FROM products;
SELECT 'v1 vê profiles outra org (0)', count(*) FROM profiles WHERE organization_id <> '00000000-0000-0000-0000-00000000000a';
SELECT 'v1 vê convites (0)', count(*) FROM organization_invites;
\echo '--- v1 avança etapa (ok)'
UPDATE deals SET stage_id=(SELECT s.id FROM board_stages s JOIN boards b ON b.id=s.board_id WHERE b.key='regua-tag' AND s."order"=1 AND b.organization_id='00000000-0000-0000-0000-00000000000a') WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1 se autopromove (ERRO esperado)'
UPDATE profiles SET role='admin' WHERE id='10000000-0000-0000-0000-000000000003';
\echo '--- v1 troca vendedor do lead (ERRO esperado)'
UPDATE deals SET owner_id='10000000-0000-0000-0000-000000000001' WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1 marca perdido sem motivo (ERRO esperado)'
UPDATE deals SET is_lost=true WHERE id='40000000-0000-0000-0000-000000000001';
\echo '--- v1 cria lead (bloqueado: 0 linhas/erro)'
INSERT INTO contacts (name,organization_id) VALUES ('x','00000000-0000-0000-0000-00000000000a');
\echo '--- v1 cria deal (ERRO esperado)'
INSERT INTO deals (title,organization_id,owner_id) VALUES ('x','00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003');
\echo '--- v1 altera régua (0 linhas)'
UPDATE board_stages SET name='hack';
\echo '--- v1 apaga auditoria (ERRO esperado)'
DELETE FROM deal_audit_log;
SELECT 'v1 vê auditoria', event, from_label, to_label FROM deal_audit_log ORDER BY changed_at;
\echo '--- v1 marca perdido com motivo (ok)'
UPDATE deals SET is_lost=true, loss_reason='Sem orçamento' WHERE id='40000000-0000-0000-0000-000000000001';

-- ===== como SECRETÁRIA =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'sec vê deals (0)', count(*) FROM deals;
SELECT 'sec vê produtos (0)', count(*) FROM products;
SELECT 'sec vê contatos (2)', count(*) FROM contacts;
\echo '--- sec cadastra lead tentando direcionar (owner zerado)'
INSERT INTO contacts (name,organization_id,owner_id) VALUES ('Dr. Novo','00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003');
SELECT 'owner do lead da sec (vazio)', owner_id FROM contacts WHERE name='Dr. Novo';
\echo '--- sec direciona lead existente (ERRO esperado)'
UPDATE contacts SET owner_id='10000000-0000-0000-0000-000000000003' WHERE name='Dr. Novo';

-- ===== VENDEDOR DESATIVADO =====
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT 'v2 inativo vê contatos (0)', count(*) FROM contacts;
SELECT 'v2 inativo vê boards (0)', count(*) FROM boards;
RESET ROLE;
SELECT 'auditoria final', event, from_label, to_label, reason, changed_by IS NOT NULL AS com_usuario FROM deal_audit_log ORDER BY changed_at;
