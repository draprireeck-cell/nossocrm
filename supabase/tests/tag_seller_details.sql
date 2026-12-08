-- =============================================================================
-- CRM TAG — Ficha do vendedor: permissões e validações.
-- Rodar SOMENTE em banco local/descartável, DEPOIS de tag_crm_fase2_rls.sql.
-- Valores esperados entre parênteses. Dados fictícios.
-- =============================================================================
\set ON_ERROR_STOP 0
\pset pager off

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: cria ficha do v1 (ok)'
INSERT INTO seller_details (organization_id, seller_id, document_type, document_number, bank_name, agency, account_number, account_type, pix_key_type, pix_key, commission_notes)
VALUES ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000003','cpf','52998224725','Banco Fictício','0001','12345-6','corrente','email','v1@x.com','Bônus fictício de teste');
\echo '--- gestor: CPF com 10 dígitos (ERRO esperado)'
UPDATE seller_details SET document_number = '5299822472' WHERE seller_id='10000000-0000-0000-0000-000000000003';
\echo '--- gestor: CNPJ válido (ok)'
UPDATE seller_details SET document_type='cnpj', document_number = '11222333000181' WHERE seller_id='10000000-0000-0000-0000-000000000003';
SELECT 'updated_by = gestor (t)', updated_by = '10000000-0000-0000-0000-000000000001' FROM seller_details;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT 'v1 vê a própria ficha (1)', count(*) FROM seller_details;
\echo '--- v1: altera a própria conta (0 linhas — sem permissão)'
UPDATE seller_details SET account_number = '999';
SELECT 'conta continua (12345-6)', account_number FROM seller_details;
\echo '--- v1: cria ficha do v2 (ERRO esperado)'
INSERT INTO seller_details (organization_id, seller_id) VALUES ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-000000000004');

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT 'v2 não vê ficha do v1 (0)', count(*) FROM seller_details;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'secretária não vê fichas (0)', count(*) FROM seller_details;
RESET ROLE;
SELECT 'auditoria registrada (>=2)', count(*) FROM tag_audit_log WHERE entity='seller_details';
