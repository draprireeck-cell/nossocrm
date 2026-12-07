-- =============================================================================
-- CRM TAG — Alertas (P11): verificação do motor e das permissões.
-- Rodar SOMENTE em banco local/descartável, DEPOIS de tag_crm_fase2_rls.sql.
-- Valores esperados entre parênteses. Dados fictícios.
-- =============================================================================
\set ON_ERROR_STOP 0
\pset pager off

CREATE TEMP TABLE IF NOT EXISTS st AS SELECT s."order" o, s.id FROM board_stages s JOIN boards b ON b.id=s.board_id
  WHERE b.key='regua-tag' AND b.organization_id='00000000-0000-0000-0000-00000000000a';

-- Cenário: lead parado há 10 dias, atividade vencida, parcela vencida e outra a vencer.
INSERT INTO deals (id,title,value,board_id,stage_id,contact_id,owner_id,organization_id,created_at)
SELECT '40000000-0000-0000-0000-0000000000a1','Dra. Parada Fictícia',50000,b.id,(SELECT id FROM st WHERE o=1),
  '30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004',b.organization_id, now() - interval '10 days'
FROM boards b WHERE b.key='regua-tag' AND b.organization_id='00000000-0000-0000-0000-00000000000a';
UPDATE deal_audit_log SET changed_at = now() - interval '10 days' WHERE deal_id='40000000-0000-0000-0000-0000000000a1';
INSERT INTO activities (title,type,date,completed,deal_id,owner_id,organization_id) VALUES
 ('Ligar (fictício)','CALL', now() - interval '3 days', false,'40000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a');
INSERT INTO deal_installments (organization_id,deal_id,number,amount,due_date) VALUES
 ('00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001',90,1000,private.today_sp() - 5),
 ('00000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-000000000001',91,2000,private.today_sp() + 2);
-- Garante a janela diária (00h) para o teste independente do horário.
INSERT INTO tag_alert_settings (organization_id, daily_hour) VALUES ('00000000-0000-0000-0000-00000000000a', 0)
  ON CONFLICT (organization_id) DO UPDATE SET daily_hour = 0;

SELECT 'execução 1 (>0)', private.tag_run_alerts(NULL);
SELECT 'execução 2 idempotente (0, salvo resumo/diários já gerados)', private.tag_run_alerts(NULL);
SELECT alert_key, p.email, title FROM tag_notifications n JOIN profiles p ON p.id=n.recipient_id ORDER BY alert_key, p.email;
SELECT 'e-mails pendentes sem remetente (0)', count(*) FROM tag_notifications WHERE email_status='pendente';

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT 'v2 vê só os próprios (todos do v2)', count(*) = count(*) FILTER (WHERE recipient_id='10000000-0000-0000-0000-000000000004') FROM tag_notifications;
SELECT 'v2 configurações (0)', count(*) FROM tag_alert_settings;
\echo '--- v2: marca como lido (ok)'
UPDATE tag_notifications SET read_at = now() WHERE recipient_id='10000000-0000-0000-0000-000000000004';
\echo '--- v2: altera título (ERRO esperado)'
UPDATE tag_notifications SET title = 'x';
\echo '--- v2: executa alertas (ERRO esperado)'
SELECT tag_run_alerts_now();
\echo '--- v2: grava configurações (ERRO esperado)'
UPDATE tag_alert_settings SET email_enabled = true;
INSERT INTO tag_alert_settings (organization_id) VALUES ('00000000-0000-0000-0000-00000000000a');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
\echo '--- gestor: define remetente e liga e-mail (ok)'
UPDATE tag_alert_settings SET sender_email = '  Alertas@Exemplo.com ', email_enabled = true,
  rules = '{"lead_parado": {"days": 5}}' WHERE organization_id='00000000-0000-0000-0000-00000000000a';
SELECT 'remetente normalizado (alertas@exemplo.com)', sender_email FROM tag_alert_settings;
\echo '--- gestor: e-mail inválido (ERRO esperado)'
UPDATE tag_alert_settings SET sender_email = 'invalido';
SELECT 'gestor executa (>=0)', tag_run_alerts_now();
RESET ROLE;
SELECT 'regra mesclada (5 dias, escalonamento 7)', private.tag_alert_rule(rules,'lead_parado') FROM tag_alert_settings;
