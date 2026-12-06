-- =============================================================================
-- Testes de aceitação de acesso · TAG Klinik · Etapa 3
-- Plano técnico, seção 9 (P1–P12). Somente dados fictícios.
-- Executar via supabase/tests/rls/run.sh (Postgres local descartável).
-- =============================================================================
\set ON_ERROR_STOP 1
SET client_min_messages = warning;
\o /dev/null
\ir _fixtures.sql

-- ---------------------------------------------------------------------------
-- Vendedor 1
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login('11111111-0000-0000-0000-000000000003');

SELECT tst.check('P1a', 'vendedor vê só os próprios leads',
  (SELECT array_agg(name ORDER BY name) FROM public.contacts) = ARRAY['Lead Fictício 1']);
SELECT tst.check('P1b', 'vendedor não lê lead de outro vendedor por id',
  NOT EXISTS (SELECT 1 FROM public.contacts WHERE id = 'c0000000-0000-0000-0000-000000000002'));
SELECT tst.check('P1c', 'vendedor vê só as próprias vendas',
  (SELECT array_agg(title) FROM public.deals) = ARRAY['Venda cota 1']);
SELECT tst.check('P1d', 'vendedor vê itens só das próprias vendas',
  (SELECT array_agg(name) FROM public.deal_items) = ARRAY['Cota A']);
SELECT tst.check('P1e', 'vendedor vê compromissos só das próprias vendas',
  (SELECT array_agg(title) FROM public.activities) = ARRAY['Reunião lead 1']);
SELECT tst.check('P1f', 'vendedor não altera lead de outro vendedor',
  tst.affected($$UPDATE public.contacts SET name = 'x' WHERE id = 'c0000000-0000-0000-0000-000000000002'$$) = 0);
SELECT tst.check('P1g', 'vendedor não lê anexo de venda de outro vendedor',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'deal-files') = 1);
SELECT tst.check('P1h', 'vendedor não grava anexo em venda de outro',
  tst.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('deal-files', 'd0000000-0000-0000-0000-000000000002/x.pdf')$$));
SELECT tst.check('P1i', 'vendedor grava anexo na própria venda',
  NOT tst.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('deal-files', 'd0000000-0000-0000-0000-000000000001/proposta.pdf')$$));

SELECT tst.check('P3a', 'vendedor não troca o responsável do próprio lead',
  tst.fails($$UPDATE public.contacts SET owner_id = '11111111-0000-0000-0000-000000000004' WHERE id = 'c0000000-0000-0000-0000-000000000001'$$));
SELECT tst.check('P3b', 'vendedor não troca o responsável da própria venda',
  tst.fails($$UPDATE public.deals SET owner_id = '11111111-0000-0000-0000-000000000004' WHERE id = 'd0000000-0000-0000-0000-000000000001'$$));
SELECT tst.check('P3c', 'vendedor não apaga venda (só gestor)',
  tst.affected($$DELETE FROM public.deals WHERE id = 'd0000000-0000-0000-0000-000000000001'$$) = 0);

SELECT tst.check('P3d', 'vendedor cadastra lead',
  NOT tst.fails($$INSERT INTO public.contacts (name, organization_id) VALUES ('Lead do vendedor', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('P3d2', 'lead criado pelo vendedor nasce com ele como responsável',
  (SELECT owner_id FROM public.contacts WHERE name = 'Lead do vendedor') = '11111111-0000-0000-0000-000000000003');
SELECT tst.check('P3e', 'vendedor não cria lead em nome de outro vendedor',
  tst.fails($$INSERT INTO public.contacts (name, owner_id, organization_id) VALUES ('Lead alheio', '11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('P3f', 'venda criada pelo vendedor nasce com ele como responsável',
  NOT tst.fails($$INSERT INTO public.deals (title, organization_id) VALUES ('Venda nova vendedor', 'aaaaaaaa-0000-0000-0000-000000000001')$$));

SELECT tst.check('P4', 'vendedor não lê convites (token)',
  (SELECT count(*) FROM public.organization_invites) = 0);

SELECT tst.check('P11a', 'vendedor não altera o próprio papel',
  tst.fails($$UPDATE public.profiles SET role = 'admin' WHERE id = '11111111-0000-0000-0000-000000000003'$$));
SELECT tst.check('P11b', 'vendedor não muda de organização',
  tst.fails($$UPDATE public.profiles SET organization_id = 'bbbbbbbb-0000-0000-0000-000000000001' WHERE id = '11111111-0000-0000-0000-000000000003'$$));
SELECT tst.check('P11c', 'vendedor altera o próprio nome',
  tst.affected($$UPDATE public.profiles SET name = 'Vendedor Um Novo' WHERE id = '11111111-0000-0000-0000-000000000003'$$) = 1);
SELECT tst.check('P11d', 'vendedor não altera perfil de outra pessoa',
  tst.affected($$UPDATE public.profiles SET name = 'x' WHERE id = '11111111-0000-0000-0000-000000000004'$$) = 0);

SELECT tst.check('P12a', 'vendedor não lê chave de IA',
  tst.fails($$SELECT ai_google_key FROM public.organization_settings$$));
SELECT tst.check('P12b', 'vendedor não lê token do Telegram',
  tst.fails($$SELECT telegram_bot_token FROM public.organization_settings$$));
SELECT tst.check('P12c', 'select * em organization_settings é negado (expõe segredos)',
  tst.fails($$SELECT * FROM public.organization_settings$$));
SELECT tst.check('P12d', 'configurações sem segredo seguem legíveis',
  NOT tst.fails($$SELECT ai_enabled, ai_model, timezone FROM public.organization_settings$$));

SELECT tst.check('S8a', 'usuário não apaga avatar de outro usuário',
  tst.affected($$DELETE FROM storage.objects WHERE name = 'avatars/11111111-0000-0000-0000-000000000004.png'$$) = 0);
SELECT tst.check('S8b', 'usuário grava o próprio avatar',
  NOT tst.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'avatars/11111111-0000-0000-0000-000000000003.jpg')$$));
SELECT tst.check('S8c', 'usuário não grava avatar no nome de outro',
  tst.fails($$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'avatars/11111111-0000-0000-0000-000000000004.jpg')$$));

SELECT public.log_audit_event('teste_etapa3', 'contact') IS NOT NULL AS auditado;
RESET ROLE;
SELECT tst.check('S5', 'auditoria grava a organização do usuário',
  (SELECT bool_and(organization_id = 'aaaaaaaa-0000-0000-0000-000000000001') FROM public.audit_logs WHERE action = 'teste_etapa3'));

-- ---------------------------------------------------------------------------
-- Secretaria
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login('11111111-0000-0000-0000-000000000002');

SELECT tst.check('P6a', 'secretaria vê todos os leads da organização',
  (SELECT count(*) FROM public.contacts) = 4);
SELECT tst.check('P6b', 'secretaria cadastra lead',
  NOT tst.fails($$INSERT INTO public.contacts (name, owner_id, organization_id) VALUES ('Lead secretaria', '11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('P6b2', 'lead criado pela secretaria nasce sem responsável (aguarda distribuição)',
  EXISTS (SELECT 1 FROM public.contacts WHERE name = 'Lead secretaria' AND owner_id IS NULL));
SELECT tst.check('P6c', 'secretaria agenda compromisso',
  NOT tst.fails($$INSERT INTO public.activities (title, type, date, contact_id, organization_id) VALUES ('Reunião agendada', 'MEETING', now(), 'c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$$));
SELECT tst.check('P6d', 'secretaria vê a agenda de todos',
  (SELECT count(*) FROM public.activities) >= 3);
SELECT tst.check('P7a', 'secretaria não vê vendas (valores)',
  (SELECT count(*) FROM public.deals) = 0);
SELECT tst.check('P7b', 'secretaria não vê itens de venda',
  (SELECT count(*) FROM public.deal_items) = 0);
SELECT tst.check('P7c', 'secretaria não lê anexos de venda',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'deal-files') = 0);
SELECT tst.check('P8', 'secretaria não troca responsável diretamente',
  tst.fails($$UPDATE public.contacts SET owner_id = '11111111-0000-0000-0000-000000000004' WHERE id = 'c0000000-0000-0000-0000-000000000001'$$));
SELECT tst.check('P7d', 'secretaria não lê convites',
  (SELECT count(*) FROM public.organization_invites) = 0);
SELECT tst.check('P12e', 'secretaria não lê chave de IA',
  tst.fails($$SELECT ai_google_key FROM public.organization_settings$$));
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Gestor (papel legado 'admin')
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login('11111111-0000-0000-0000-000000000001');

SELECT tst.check('P9a', 'gestor vê todos os leads da organização (3 + vendedor + secretaria)',
  (SELECT count(*) FROM public.contacts) = 5);
SELECT tst.check('P9b', 'gestor vê todas as vendas da organização',
  (SELECT count(*) FROM public.deals) = 3);
SELECT tst.check('P9c', 'gestor troca o responsável',
  tst.affected($$UPDATE public.contacts SET owner_id = '11111111-0000-0000-0000-000000000004' WHERE id = 'c0000000-0000-0000-0000-000000000003'$$) = 1);
SELECT tst.check('P9d', 'gestor lê convites',
  (SELECT count(*) FROM public.organization_invites) = 1);
SELECT tst.check('P9e', 'gestor vê todos os anexos de venda da organização',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'deal-files') = 3);
SELECT tst.check('P9f', 'gestor também não lê chave de IA pelo cliente',
  tst.fails($$SELECT ai_google_key FROM public.organization_settings$$));
SELECT tst.check('P11e', 'gestor não muda o próprio papel pelo cliente',
  tst.fails($$UPDATE public.profiles SET role = 'vendedor' WHERE id = '11111111-0000-0000-0000-000000000001'$$));
SELECT tst.check('P10a', 'gestor A não vê leads da organização B',
  NOT EXISTS (SELECT 1 FROM public.contacts WHERE organization_id = 'bbbbbbbb-0000-0000-0000-000000000001'));
SELECT tst.check('P10b', 'gestor A não vê vendas da organização B',
  NOT EXISTS (SELECT 1 FROM public.deals WHERE organization_id = 'bbbbbbbb-0000-0000-0000-000000000001'));
SELECT tst.check('P10c', 'gestor A não vê perfis da organização B',
  NOT EXISTS (SELECT 1 FROM public.profiles WHERE organization_id = 'bbbbbbbb-0000-0000-0000-000000000001'));
SELECT tst.check('P9g', 'gestor apaga venda',
  tst.affected($$DELETE FROM public.deals WHERE title = 'Venda nova vendedor'$$) = 1);
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Gestor da organização B e anônimo
-- ---------------------------------------------------------------------------
SET ROLE authenticated;
SELECT tst.login('22222222-0000-0000-0000-000000000001');
SELECT tst.check('P10d', 'gestor B não vê nada da organização A',
  (SELECT count(*) FROM public.contacts) = 1 AND (SELECT count(*) FROM public.deals) = 1
  AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'deal-files') = 0);
RESET ROLE;

SET ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', false);
SELECT tst.check('P10e', 'anônimo não lê leads, vendas nem perfis',
  (SELECT count(*) FROM public.contacts) = 0 AND (SELECT count(*) FROM public.deals) = 0
  AND (SELECT count(*) FROM public.profiles) = 0);
SELECT tst.check('P12f', 'anônimo não lê configurações',
  tst.fails($$SELECT ai_enabled FROM public.organization_settings$$));
RESET ROLE;

-- Servidor (service role / migrations) continua podendo trocar papel
SELECT set_config('request.jwt.claims', '', false);
SELECT tst.check('SRV', 'servidor altera papel (convites, setup)',
  tst.affected($$UPDATE public.profiles SET role = 'secretaria' WHERE id = '11111111-0000-0000-0000-000000000004'$$) = 1);


\ir _report.sql
