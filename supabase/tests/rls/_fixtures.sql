-- Infra e dados fictícios compartilhados pelos testes de acesso (TAG).

-- ---------------------------------------------------------------------------
-- Infra de teste
-- ---------------------------------------------------------------------------
CREATE SCHEMA tst;
CREATE TABLE tst.results (n serial, id text, descr text, ok boolean);
GRANT USAGE ON SCHEMA tst TO authenticated, anon;

CREATE FUNCTION tst.check(p_id text, p_descr text, p_ok boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER AS $$
  INSERT INTO tst.results (id, descr, ok) VALUES (p_id, p_descr, coalesce(p_ok, false))
$$;
-- true se o comando falhar (permissão, trigger ou política)
CREATE FUNCTION tst.fails(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN others THEN
  RETURN true;
END $$;
-- linhas afetadas por um UPDATE/DELETE (0 = bloqueado pela política)
CREATE FUNCTION tst.affected(p_sql text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA tst TO authenticated, anon;

CREATE FUNCTION tst.login(p_uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, false)
$$;

-- ---------------------------------------------------------------------------
-- Dados fictícios
-- ---------------------------------------------------------------------------
-- Org A (TAG fictícia) e Org B (outra empresa)
INSERT INTO public.organizations (id, name) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Organização Teste A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Organização Teste B');

-- sem o trigger handle_new_user (perfis criados explicitamente abaixo)
SET session_replication_role = replica;
INSERT INTO auth.users (id, email) VALUES
  ('11111111-0000-0000-0000-000000000001', 'gestor@teste.invalid'),
  ('11111111-0000-0000-0000-000000000002', 'secretaria@teste.invalid'),
  ('11111111-0000-0000-0000-000000000003', 'vendedor1@teste.invalid'),
  ('11111111-0000-0000-0000-000000000004', 'vendedor2@teste.invalid'),
  ('22222222-0000-0000-0000-000000000001', 'gestor-b@teste.invalid');
SET session_replication_role = origin;

-- profiles pode ter sido criado por trigger em auth.users
INSERT INTO public.profiles (id, email, name, role, organization_id) VALUES
  ('11111111-0000-0000-0000-000000000001', 'gestor@teste.invalid', 'Gestor Teste', 'admin', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('11111111-0000-0000-0000-000000000002', 'secretaria@teste.invalid', 'Secretaria Teste', 'secretaria', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('11111111-0000-0000-0000-000000000003', 'vendedor1@teste.invalid', 'Vendedor Um', 'vendedor', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('11111111-0000-0000-0000-000000000004', 'vendedor2@teste.invalid', 'Vendedor Dois', 'user', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('22222222-0000-0000-0000-000000000001', 'gestor-b@teste.invalid', 'Gestor B', 'admin', 'bbbbbbbb-0000-0000-0000-000000000001')
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, organization_id = EXCLUDED.organization_id, name = EXCLUDED.name;

INSERT INTO public.contacts (id, name, owner_id, organization_id) VALUES
  ('c0000000-0000-0000-0000-000000000001', 'Lead Fictício 1', '11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000002', 'Lead Fictício 2', '11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000003', 'Lead Sem Dono',   NULL,                                   'aaaaaaaa-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-0000000000b1', 'Lead Org B',      '22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001');

INSERT INTO public.deals (id, title, value, contact_id, owner_id, organization_id) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'Venda cota 1', 100000, 'c0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000002', 'Venda cota 2', 200000, 'c0000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-0000000000b1', 'Venda org B',  300000, 'c0000000-0000-0000-0000-0000000000b1', '22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001');

INSERT INTO public.deal_items (deal_id, name, quantity, price, organization_id) VALUES
  ('d0000000-0000-0000-0000-000000000001', 'Cota A', 1, 100000, 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000002', 'Cota B', 1, 200000, 'aaaaaaaa-0000-0000-0000-000000000001');

INSERT INTO public.activities (title, type, date, deal_id, owner_id, organization_id) VALUES
  ('Reunião lead 1', 'MEETING', now(), 'd0000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('Reunião lead 2', 'MEETING', now(), 'd0000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('Ligação secretaria', 'CALL', now(), NULL, '11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001');

INSERT INTO public.organization_settings (organization_id, ai_google_key, telegram_bot_token)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'chave-ficticia-nao-real', 'token-ficticio')
ON CONFLICT (organization_id) DO UPDATE SET ai_google_key = EXCLUDED.ai_google_key, telegram_bot_token = EXCLUDED.telegram_bot_token;

INSERT INTO public.organization_invites (organization_id, role, token, email)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'admin', gen_random_uuid(), 'novo@teste.invalid');

INSERT INTO storage.objects (bucket_id, name) VALUES
  ('deal-files', 'd0000000-0000-0000-0000-000000000001/contrato.pdf'),
  ('deal-files', 'd0000000-0000-0000-0000-000000000002/contrato.pdf'),
  ('avatars', 'avatars/11111111-0000-0000-0000-000000000004.png');

