-- =============================================================================
-- Testes de aceitação · TAG Klinik · Etapa 4 (leads e transferência aprovada)
-- Somente dados fictícios. Executar via supabase/tests/rls/run.sh.
-- =============================================================================
\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\o /dev/null
\ir _fixtures.sql

-- IDs fictícios
\set G   '''11111111-0000-0000-0000-000000000001'''
\set SEC '''11111111-0000-0000-0000-000000000002'''
\set V1  '''11111111-0000-0000-0000-000000000003'''
\set V2  '''11111111-0000-0000-0000-000000000004'''
\set GB  '''22222222-0000-0000-0000-000000000001'''
\set C1  '''c0000000-0000-0000-0000-000000000001'''
\set C2  '''c0000000-0000-0000-0000-000000000002'''
\set C3  '''c0000000-0000-0000-0000-000000000003'''

-- Dados extras da Etapa 4 (gravados pelo servidor)
INSERT INTO public.deals (id, title, value, contact_id, owner_id, organization_id, is_won, closed_at) VALUES
  ('d0000000-0000-0000-0000-0000000000a1', 'Venda ganha lead 1', 50000, :C1, :V1, 'aaaaaaaa-0000-0000-0000-000000000001', true, now()),
  ('d0000000-0000-0000-0000-0000000000a2', 'Venda sem responsável', 10000, :C3, NULL, 'aaaaaaaa-0000-0000-0000-000000000001', false, NULL);
INSERT INTO public.activities (title, type, date, contact_id, owner_id, organization_id, completed) VALUES
  ('Ligar lead 1', 'CALL', now() + interval '1 day', :C1, :V1, 'aaaaaaaa-0000-0000-0000-000000000001', false),
  ('Ligação feita lead 1', 'CALL', now() - interval '1 day', :C1, :V1, 'aaaaaaaa-0000-0000-0000-000000000001', true);
INSERT INTO public.lead_origins (id, organization_id, name) VALUES
  ('0a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Indicação'),
  ('0b000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'Evento B');

SELECT tst.check('L0', 'servidor ainda grava lead sem telefone (dados antigos, integrações)',
  NOT tst.fails($$INSERT INTO public.contacts (name, organization_id) VALUES ('Lead legado', 'aaaaaaaa-0000-0000-0000-000000000001')$$));

-- ---------------------------------------------------------------------------
-- Vendedor 1: só recebe leads autorizados
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login(:V1);

SELECT tst.check('V1', 'vendedor não cadastra lead, mesmo completo',
  tst.fails($$INSERT INTO public.contacts (name, phone, profession_kind, profession, organization_id)
              VALUES ('Lead V', '+5511900000001', 'outro', 'Dentista', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('V2', 'vendedor não pede transferência',
  tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C1, :V2, 'quero passar')));
SELECT tst.check('V3', 'vendedor não encaminha lead',
  tst.fails(format('SELECT public.assign_lead(%L, %L, NULL)', :C1, :V2)));
SELECT tst.check('V4', 'vendedor não troca responsável do próprio lead',
  tst.fails(format('UPDATE public.contacts SET owner_id = %L WHERE id = %L', :V2, :C1)));
SELECT tst.check('V5', 'vendedor não grava solicitação direto na tabela',
  tst.fails(format('INSERT INTO public.lead_transfer_requests (organization_id, contact_id, to_owner_id, reason) VALUES (%L, %L, %L, %L)',
    'aaaaaaaa-0000-0000-0000-000000000001', :C1, :V1, 'burlar')));
SELECT tst.check('V6', 'vendedor não valida CRM',
  tst.fails(format('SELECT public.validate_lead_crm(%L, true)', :C1)));
SELECT tst.check('V7', 'médico sem CRM é recusado na edição',
  tst.fails(format('UPDATE public.contacts SET profession_kind = %L, phone = %L WHERE id = %L', 'medico', '+5511900000002', :C1)));
SELECT tst.check('V8', 'vendedor completa profissão e CRM do próprio lead',
  NOT tst.fails(format('UPDATE public.contacts SET profession_kind = %L, phone = %L, crm_number = %L, crm_uf = %L WHERE id = %L',
    'medico', '+5511900000002', '123.456', 'sp', :C1)));
SELECT tst.check('V9', 'vendedor não marca CRM como validado direto',
  tst.fails(format('UPDATE public.contacts SET crm_validated_at = now() WHERE id = %L', :C1)));
SELECT tst.check('V10', 'vendedor não chama a função interna de transferência',
  tst.fails(format('SELECT public._lead_transfer_apply(%L, %L, %L, %L)',
    'aaaaaaaa-0000-0000-0000-000000000001', :C2, :V2, :V1)));
SELECT tst.check('V11', 'vendedor lê origens da própria organização apenas',
  (SELECT array_agg(name) FROM public.lead_origins) = ARRAY['Indicação']);
SELECT tst.check('V12', 'vendedor não cria origem',
  tst.fails($$INSERT INTO public.lead_origins (organization_id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Nova')$$));
RESET ROLE;

SELECT tst.check('V8b', 'CRM normalizado (só dígitos, UF maiúscula)',
  (SELECT crm_number = '123456' AND crm_uf = 'SP' FROM public.contacts WHERE id = :C1));

-- ---------------------------------------------------------------------------
-- Secretária: cadastra e solicita
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login(:SEC);

SELECT tst.check('S1', 'lead sem telefone é recusado',
  tst.fails($$INSERT INTO public.contacts (name, profession_kind, profession, organization_id)
              VALUES ('Sem fone', 'outro', 'Fisioterapeuta', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('S2', 'lead sem profissão é recusado',
  tst.fails($$INSERT INTO public.contacts (name, phone, organization_id)
              VALUES ('Sem profissão', '+5511900000003', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('S3', 'médico sem CRM é recusado',
  tst.fails($$INSERT INTO public.contacts (name, phone, profession_kind, organization_id)
              VALUES ('Médico sem CRM', '+5511900000004', 'medico', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('S4', 'outra profissão sem dizer qual é recusada',
  tst.fails($$INSERT INTO public.contacts (name, phone, profession_kind, organization_id)
              VALUES ('Outro', '+5511900000005', 'outro', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('S5', 'UF inválida é recusada',
  tst.fails($$INSERT INTO public.contacts (name, phone, profession_kind, crm_number, crm_uf, organization_id)
              VALUES ('UF ruim', '+5511900000006', 'medico', '1', 'XX', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('S6', 'origem de outra organização é recusada',
  tst.fails(format('INSERT INTO public.contacts (name, phone, profession_kind, profession, lead_origin_id, organization_id) VALUES (%L, %L, %L, %L, %L, %L)',
    'Origem B', '+5511900000007', 'outro', 'Dentista',
    '0b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')));
SELECT tst.check('S7', 'médico completo é cadastrado',
  NOT tst.fails($$INSERT INTO public.contacts (name, phone, profession_kind, profession, crm_number, crm_uf, crm_validated_at, organization_id)
                  VALUES ('Dra. Fictícia', '+5511900000008', 'medico', 'Dermatologia', '98765', 'rj', now(), 'aaaaaaaa-0000-0000-0000-000000000001')$$));
RESET ROLE;
SELECT tst.check('S7b', 'lead da secretária nasce sem responsável e sem CRM validado',
  (SELECT owner_id IS NULL AND crm_validated_at IS NULL AND crm_uf = 'RJ' FROM public.contacts WHERE name = 'Dra. Fictícia'));
SET ROLE authenticated;
SELECT tst.login(:SEC);

SELECT tst.check('S8', 'secretária não troca responsável direto',
  tst.fails(format('UPDATE public.contacts SET owner_id = %L WHERE id = %L', :V1, :C3)));
SELECT tst.check('S9', 'solicitação sem motivo é recusada',
  tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C3, :V1, ' ')));
SELECT tst.check('S10', 'destino secretária é recusado',
  tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C3, :SEC, 'motivo ok')));
SELECT tst.check('S11', 'destino de outra organização é recusado',
  tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C3, :GB, 'motivo ok')));
SELECT tst.check('S12', 'secretária solicita distribuição de lead sem responsável',
  NOT tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C3, :V1, 'Lead de evento, região do vendedor 1')));
SELECT tst.check('S13', 'segunda solicitação pendente para o mesmo lead é recusada',
  tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C3, :V2, 'outra')));
SELECT tst.check('S14', 'secretária solicita transferência de lead com vendedor',
  NOT tst.fails(format('SELECT public.request_lead_transfer(%L, %L, %L)', :C1, :V2, 'Cliente pediu outro atendimento')));
SELECT tst.check('S15', 'secretária vê as próprias solicitações',
  (SELECT count(*) FROM public.lead_transfer_requests) = 2);
SELECT tst.check('S16', 'secretária não aprova',
  tst.fails(format('SELECT public.approve_lead_transfer(%L, NULL)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C3))));
SELECT tst.check('S17', 'secretária não valida CRM',
  tst.fails(format('SELECT public.validate_lead_crm(%L, true)', (SELECT id FROM public.contacts WHERE name = 'Dra. Fictícia'))));
SELECT tst.check('S18', 'secretária acompanha as vendas na visão operacional',
  (SELECT count(*) FROM public.deals_operational) = 4);
SELECT tst.check('S19', 'visão operacional não tem valor',
  tst.fails($$SELECT value FROM public.deals_operational$$));
SELECT tst.check('S20', 'secretária continua sem acesso à tabela de vendas',
  (SELECT count(*) FROM public.deals) = 0);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Gestor: aprova, recusa, encaminha e valida
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login(:G);

SELECT tst.check('G1', 'gestor vê as solicitações pendentes',
  (SELECT count(*) FROM public.lead_transfer_requests WHERE status = 'pending') = 2);
SELECT tst.check('G2', 'gestor também não troca responsável de lead por UPDATE',
  tst.fails(format('UPDATE public.contacts SET owner_id = %L WHERE id = %L', :V1, :C2)));
SELECT tst.check('G3', 'recusa sem motivo é bloqueada',
  tst.fails(format('SELECT public.reject_lead_transfer(%L, %L)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C3), '')));
SELECT tst.check('G4', 'gestor aprova a distribuição',
  NOT tst.fails(format('SELECT public.approve_lead_transfer(%L, NULL)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C3))));
SELECT tst.check('G4b', 'lead passou para o vendedor 1',
  (SELECT owner_id FROM public.contacts WHERE id = :C3) = :V1::uuid);
SELECT tst.check('G5', 'gestor aprova a transferência do lead 1',
  NOT tst.fails(format('SELECT public.approve_lead_transfer(%L, NULL)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C1 AND status = 'pending'))));
SELECT tst.check('G5a', 'lead 1 agora é do vendedor 2',
  (SELECT owner_id FROM public.contacts WHERE id = :C1) = :V2::uuid);
SELECT tst.check('G5b', 'venda em aberto foi junto',
  (SELECT owner_id FROM public.deals WHERE id = 'd0000000-0000-0000-0000-000000000001') = :V2::uuid);
SELECT tst.check('G5c', 'venda ganha ficou com o vendedor original (comissão)',
  (SELECT owner_id FROM public.deals WHERE id = 'd0000000-0000-0000-0000-0000000000a1') = :V1::uuid);
SELECT tst.check('G5d', 'compromissos pendentes foram junto',
  (SELECT array_agg(title ORDER BY title) FROM public.activities WHERE owner_id = :V2::uuid AND title LIKE '%lead 1')
    = ARRAY['Ligar lead 1', 'Reunião lead 1']);
SELECT tst.check('G5e', 'compromisso concluído ficou no histórico do vendedor original',
  (SELECT owner_id FROM public.activities WHERE title = 'Ligação feita lead 1') = :V1::uuid);
SELECT tst.check('G5f', 'aprovação registra o que foi movido',
  (SELECT (moved->>'activities')::int = 2 AND jsonb_array_length(moved->'deals') = 1
     FROM public.lead_transfer_requests WHERE contact_id = :C1 AND status = 'approved'));
SELECT tst.check('G6', 'solicitação já decidida não é aprovada de novo',
  tst.fails(format('SELECT public.approve_lead_transfer(%L, NULL)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C1 AND status = 'approved'))));
SELECT tst.check('G7', 'gestor encaminha direto',
  NOT tst.fails(format('SELECT public.assign_lead(%L, %L, NULL)', :C2, :V1)));
SELECT tst.check('G7b', 'encaminhamento direto fica registrado como aprovado',
  (SELECT count(*) FROM public.lead_transfer_requests WHERE contact_id = :C2 AND kind = 'direct' AND status = 'approved') = 1
  AND (SELECT owner_id FROM public.deals WHERE id = 'd0000000-0000-0000-0000-000000000002') = :V1::uuid);
SELECT tst.check('G8', 'gestor valida o CRM do médico',
  NOT tst.fails(format('SELECT public.validate_lead_crm(%L, true)', (SELECT id FROM public.contacts WHERE name = 'Dra. Fictícia'))));
SELECT tst.check('G8b', 'CRM marcado como validado por quem validou',
  (SELECT crm_validated_by FROM public.contacts WHERE name = 'Dra. Fictícia') = :G::uuid);
UPDATE public.contacts SET crm_number = '98766' WHERE name = 'Dra. Fictícia';
SELECT tst.check('G8c', 'trocar o CRM desfaz a validação',
  (SELECT crm_validated_at IS NULL FROM public.contacts WHERE name = 'Dra. Fictícia'));
SELECT tst.check('G9', 'não valida CRM de quem não é médico',
  tst.fails(format('SELECT public.validate_lead_crm(%L, true)', :C3)));
SELECT tst.check('G10', 'gestor dá o primeiro responsável a venda sem responsável',
  tst.affected($$UPDATE public.deals SET owner_id = '11111111-0000-0000-0000-000000000003' WHERE id = 'd0000000-0000-0000-0000-0000000000a2'$$) = 1);
SELECT tst.check('G10b', 'mas não troca o responsável de venda que já tem',
  tst.fails($$UPDATE public.deals SET owner_id = '11111111-0000-0000-0000-000000000004' WHERE id = 'd0000000-0000-0000-0000-0000000000a2'$$));
SELECT tst.check('G11', 'gestor cria origem do lead',
  NOT tst.fails($$INSERT INTO public.lead_origins (organization_id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Instagram')$$));
RESET ROLE;

-- Solicitação desatualizada: o responsável mudou depois do pedido
SET ROLE authenticated;
SELECT tst.login(:SEC);
SELECT public.request_lead_transfer(:C2, :V2, 'Teste de pedido desatualizado');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', false);
UPDATE public.contacts SET owner_id = '11111111-0000-0000-0000-000000000001' WHERE id = 'c0000000-0000-0000-0000-000000000002';
SET ROLE authenticated;
SELECT tst.login(:G);
SELECT tst.check('G12', 'pedido desatualizado não é aprovado',
  tst.fails(format('SELECT public.approve_lead_transfer(%L, NULL)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C2 AND status = 'pending'))));
SELECT tst.check('G13', 'gestor recusa com motivo',
  NOT tst.fails(format('SELECT public.reject_lead_transfer(%L, %L)', (SELECT id FROM public.lead_transfer_requests WHERE contact_id = :C2 AND status = 'pending'), 'Responsável já mudou')));
RESET ROLE;

-- Gestor de outra organização
SET ROLE authenticated;
SELECT tst.login(:GB);
SELECT tst.check('B1', 'gestor de outra organização não vê as solicitações',
  (SELECT count(*) FROM public.lead_transfer_requests) = 0);
SELECT tst.check('B2', 'gestor de outra organização não encaminha lead da TAG',
  tst.fails(format('SELECT public.assign_lead(%L, %L, NULL)', :C3, :GB)));
SELECT tst.check('B3', 'visão operacional não mostra vendas de outra organização',
  (SELECT count(*) FROM public.deals_operational WHERE organization_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Carteiras depois das transferências
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login(:V2);
SELECT tst.check('W1', 'vendedor 2 recebeu o lead 1 e a venda em aberto',
  EXISTS (SELECT 1 FROM public.contacts WHERE id = :C1)
  AND EXISTS (SELECT 1 FROM public.deals WHERE id = 'd0000000-0000-0000-0000-000000000001'));
SELECT tst.check('W2', 'vendedor 2 não vê a venda ganha do vendedor 1',
  NOT EXISTS (SELECT 1 FROM public.deals WHERE id = 'd0000000-0000-0000-0000-0000000000a1'));
SELECT tst.check('W3', 'vendedor 2 vê o histórico da transferência que recebeu',
  (SELECT count(*) FROM public.lead_transfer_requests WHERE contact_id = :C1) = 1);
SELECT tst.check('W4', 'vendedor 2 vê na visão operacional só as próprias vendas',
  (SELECT count(*) FROM public.deals_operational WHERE owner_id IS DISTINCT FROM :V2::uuid) = 0);
RESET ROLE;

SET ROLE authenticated;
SELECT tst.login(:V1);
SELECT tst.check('W5', 'vendedor 1 perdeu o lead 1 e ficou com o lead 3 (o 2 foi ao gestor no teste G12)',
  (SELECT array_agg(id::text) FROM public.contacts WHERE id IN (:C1, :C2, :C3))
    = ARRAY['c0000000-0000-0000-0000-000000000003']);
SELECT tst.check('W6', 'vendedor 1 mantém a venda ganha',
  EXISTS (SELECT 1 FROM public.deals WHERE id = 'd0000000-0000-0000-0000-0000000000a1'));
RESET ROLE;

-- Auditoria
SELECT tst.check('A1', 'transferências ficaram na auditoria com a organização',
  (SELECT count(*) FROM public.audit_logs
    WHERE action IN ('lead_transfer_requested', 'lead_transfer_approved', 'lead_transfer_rejected', 'lead_assigned', 'crm_validated')
      AND organization_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 8);

SELECT set_config('request.jwt.claims', '', false);
\ir _report.sql
