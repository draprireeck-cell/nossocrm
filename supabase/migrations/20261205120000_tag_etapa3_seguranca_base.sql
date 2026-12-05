-- =============================================================================
-- TAG Klinik · Etapa 3 · Segurança e base de acesso
--
-- Plano técnico da Etapa 2, seções 4 e 7. Aditiva e idempotente.
-- Rollback: supabase/rollback/20261205120000_tag_etapa3_seguranca_base.down.sql
--
-- O que muda
--  1. Papéis: gestor, secretaria, vendedor. O valor legado 'admin' é tratado
--     como gestor e 'user' como vendedor (sem migrar dados nesta etapa).
--  2. Funções de acesso: app_role(), is_gestor(), can_see_deal(), storage_deal_id().
--  3. profiles: leitura só da própria organização (S7); papel e organização
--     não podem ser alterados pelo próprio usuário (S6).
--  4. Carteira: vendedor vê e altera só os próprios leads, vendas e
--     compromissos; secretaria vê leads e agenda, sem vendas (valores);
--     só o gestor troca o responsável e exclui leads e vendas.
--  5. Chaves de IA e token do Telegram deixam de ser legíveis por usuários
--     (S1): leitura apenas no servidor, com service role.
--  6. Convites: tokens legíveis só pelo gestor (evita autoconvite como admin).
--  7. Auditoria grava organization_id (S5).
--  8. Storage: anexos de venda checados pela venda e pela organização (S2);
--     tipos de arquivo permitidos (S8); avatar só do próprio usuário.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Papéis
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass AND conname = 'profiles_role_check'
  ) THEN
    -- NOT VALID: não bloqueia a migração se houver valor legado inesperado;
    -- vale para toda escrita nova.
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('admin', 'gestor', 'secretaria', 'vendedor', 'user')) NOT VALID;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Funções de acesso
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_role()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p.role
           WHEN 'admin' THEN 'gestor'
           WHEN 'gestor' THEN 'gestor'
           WHEN 'secretaria' THEN 'secretaria'
           ELSE 'vendedor'
         END
  FROM public.profiles p
  WHERE p.id = auth.uid()
$$;
COMMENT ON FUNCTION public.app_role() IS
  'Papel do usuário autenticado (gestor | secretaria | vendedor). admin legado = gestor. NULL sem perfil.';

CREATE OR REPLACE FUNCTION public.is_gestor()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.app_role() = 'gestor', false)
$$;

CREATE OR REPLACE FUNCTION public.can_see_deal(p_deal_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.deals d
    WHERE d.id = p_deal_id
      AND d.organization_id = public.get_user_org_id()
      AND (public.is_gestor() OR d.owner_id = auth.uid())
  )
$$;
COMMENT ON FUNCTION public.can_see_deal(uuid) IS
  'Gestor: qualquer venda da organização. Vendedor: só as próprias. Secretaria: nenhuma.';

-- Extrai o id da venda do caminho "<deal_id>/<arquivo>" no bucket deal-files.
CREATE OR REPLACE FUNCTION public.storage_deal_id(p_name text)
RETURNS uuid
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN split_part(p_name, '/', 1)::uuid
  END
$$;

REVOKE ALL ON FUNCTION public.app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_gestor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_see_deal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_gestor() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_see_deal(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_deal_id(text) TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. profiles
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR organization_id = (SELECT public.get_user_org_id())
  );

-- Papel e organização só mudam pelo servidor (service role: convites, setup).
-- Usuário autenticado (auth.uid() preenchido) não altera nem o próprio.
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role
      OR NEW.organization_id IS DISTINCT FROM OLD.organization_id)
     AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'Papel e organização não podem ser alterados por esta via'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_columns();

-- -----------------------------------------------------------------------------
-- 4. Carteira: responsável padrão e troca de responsável
-- -----------------------------------------------------------------------------
-- Vendedor que cria lead, venda ou compromisso vira o responsável.
-- Lead criado pela secretaria nasce sem responsável (aguarda distribuição).
CREATE OR REPLACE FUNCTION public.set_default_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- servidor / service role
  END IF;
  v_role := public.app_role();
  IF v_role = 'vendedor' AND NEW.owner_id IS NULL THEN
    NEW.owner_id := auth.uid();
  ELSIF v_role = 'secretaria' AND TG_TABLE_NAME = 'contacts' THEN
    NEW.owner_id := NULL;
  END IF;
  RETURN NEW;
END $$;

-- Só o gestor troca o responsável. A Etapa 4 substitui a troca direta do
-- gestor pela solicitação aprovada (lead_transfer_requests).
CREATE OR REPLACE FUNCTION public.guard_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     AND auth.uid() IS NOT NULL
     AND NOT public.is_gestor() THEN
    RAISE EXCEPTION 'Somente o gestor pode trocar o responsável'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_set_default_owner ON public.contacts;
CREATE TRIGGER trg_set_default_owner BEFORE INSERT ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.set_default_owner();
DROP TRIGGER IF EXISTS trg_set_default_owner ON public.deals;
CREATE TRIGGER trg_set_default_owner BEFORE INSERT ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.set_default_owner();
DROP TRIGGER IF EXISTS trg_set_default_owner ON public.activities;
CREATE TRIGGER trg_set_default_owner BEFORE INSERT ON public.activities
  FOR EACH ROW EXECUTE FUNCTION public.set_default_owner();

DROP TRIGGER IF EXISTS trg_guard_owner_change ON public.contacts;
CREATE TRIGGER trg_guard_owner_change BEFORE UPDATE OF owner_id ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.guard_owner_change();
DROP TRIGGER IF EXISTS trg_guard_owner_change ON public.deals;
CREATE TRIGGER trg_guard_owner_change BEFORE UPDATE OF owner_id ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.guard_owner_change();

-- -----------------------------------------------------------------------------
-- 5. Políticas por papel
-- -----------------------------------------------------------------------------
-- contacts (leads): gestor e secretaria = todos; vendedor = próprios.
DROP POLICY IF EXISTS contacts_org_isolate ON public.contacts;
DROP POLICY IF EXISTS contacts_select ON public.contacts;
DROP POLICY IF EXISTS contacts_insert ON public.contacts;
DROP POLICY IF EXISTS contacts_update ON public.contacts;
DROP POLICY IF EXISTS contacts_delete ON public.contacts;
CREATE POLICY contacts_select ON public.contacts FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY contacts_insert ON public.contacts FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY contacts_update ON public.contacts FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY contacts_delete ON public.contacts FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT public.is_gestor()));

-- deals (vendas): gestor = todas; vendedor = próprias; secretaria = nenhuma
-- (a Etapa 4 entrega a visão operacional sem valores para a secretaria).
DROP POLICY IF EXISTS deals_org_isolate ON public.deals;
DROP POLICY IF EXISTS deals_select ON public.deals;
DROP POLICY IF EXISTS deals_insert ON public.deals;
DROP POLICY IF EXISTS deals_update ON public.deals;
DROP POLICY IF EXISTS deals_delete ON public.deals;
CREATE POLICY deals_select ON public.deals FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.is_gestor()) OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY deals_insert ON public.deals FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.is_gestor())
         OR ((SELECT public.app_role()) = 'vendedor' AND owner_id = (SELECT auth.uid())))
  );
CREATE POLICY deals_update ON public.deals FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.is_gestor()) OR owner_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.is_gestor()) OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY deals_delete ON public.deals FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT public.is_gestor()));

-- deal_items, deal_notes, deal_files: seguem a venda.
DROP POLICY IF EXISTS deal_items_org_isolate ON public.deal_items;
CREATE POLICY deal_items_org_isolate ON public.deal_items FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND public.can_see_deal(deal_id))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND public.can_see_deal(deal_id));

DROP POLICY IF EXISTS deal_notes_org_isolate ON public.deal_notes;
CREATE POLICY deal_notes_org_isolate ON public.deal_notes FOR ALL TO authenticated
  USING (public.can_see_deal(deal_id))
  WITH CHECK (public.can_see_deal(deal_id));

DROP POLICY IF EXISTS deal_files_org_isolate ON public.deal_files;
CREATE POLICY deal_files_org_isolate ON public.deal_files FOR ALL TO authenticated
  USING (public.can_see_deal(deal_id))
  WITH CHECK (public.can_see_deal(deal_id));

DROP POLICY IF EXISTS deal_activities_org_select ON public.deal_activities;
DROP POLICY IF EXISTS deal_activities_org_insert ON public.deal_activities;
DROP POLICY IF EXISTS "Org members view hitl_alerts" ON public.deal_activities;
CREATE POLICY deal_activities_org_select ON public.deal_activities FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (public.can_see_deal(deal_id) OR (type = 'hitl_alert' AND (SELECT public.is_gestor())))
  );
CREATE POLICY deal_activities_org_insert ON public.deal_activities FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND public.can_see_deal(deal_id));

-- activities (régua/agenda): gestor e secretaria = todas; vendedor = próprias
-- ou ligadas a uma venda dele.
DROP POLICY IF EXISTS activities_org_isolate ON public.activities;
DROP POLICY IF EXISTS activities_select ON public.activities;
DROP POLICY IF EXISTS activities_insert ON public.activities;
DROP POLICY IF EXISTS activities_update ON public.activities;
DROP POLICY IF EXISTS activities_delete ON public.activities;
CREATE POLICY activities_select ON public.activities FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria')
         OR owner_id = (SELECT auth.uid())
         OR (deal_id IS NOT NULL AND public.can_see_deal(deal_id)))
  );
CREATE POLICY activities_insert ON public.activities FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY activities_update ON public.activities FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria')
         OR owner_id = (SELECT auth.uid())
         OR (deal_id IS NOT NULL AND public.can_see_deal(deal_id)))
  )
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()));
CREATE POLICY activities_delete ON public.activities FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.is_gestor()) OR owner_id = (SELECT auth.uid()))
  );

-- -----------------------------------------------------------------------------
-- 6. Segredos da organização (S1)
-- -----------------------------------------------------------------------------
-- Usuários continuam lendo as configurações, mas não as colunas de segredo.
-- O servidor lê os segredos com service role (lib/supabase/orgSecrets.ts).
-- ATENÇÃO: coluna nova em organization_settings precisa de GRANT SELECT
-- explícito para authenticated (ver bloco abaixo).
REVOKE SELECT ON public.organization_settings FROM anon, authenticated;
DO $$
DECLARE
  v_cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO v_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'organization_settings'
    AND column_name NOT IN ('ai_google_key', 'ai_openai_key', 'ai_anthropic_key', 'telegram_bot_token');
  EXECUTE format('GRANT SELECT (%s) ON public.organization_settings TO authenticated', v_cols);
END $$;

-- -----------------------------------------------------------------------------
-- 7. Convites: token só para o gestor
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS organization_invites_select ON public.organization_invites;
CREATE POLICY organization_invites_select ON public.organization_invites FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT public.is_gestor()));

-- -----------------------------------------------------------------------------
-- 8. Auditoria com organização (S5)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_action text,
  p_resource_type text,
  p_resource_id uuid DEFAULT NULL::uuid,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_severity text DEFAULT 'info'::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_user_id UUID;
    v_log_id UUID;
BEGIN
    v_user_id := auth.uid();

    -- Reject unauthenticated callers — never store NULL user_id audit records
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.audit_logs (
        user_id, organization_id, action, resource_type, resource_id, details, severity
    ) VALUES (
        v_user_id, public.get_user_org_id(), p_action, p_resource_type, p_resource_id, p_details, p_severity
    )
    RETURNING id INTO v_log_id;

    RETURN v_log_id;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 9. Storage
-- -----------------------------------------------------------------------------
-- Anexos de venda: caminho "<deal_id>/<uuid>.<ext>"; acesso segue a venda.
DROP POLICY IF EXISTS deal_files_read ON storage.objects;
DROP POLICY IF EXISTS deal_files_upload ON storage.objects;
DROP POLICY IF EXISTS deal_files_delete ON storage.objects;
CREATE POLICY deal_files_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'deal-files' AND public.can_see_deal(public.storage_deal_id(name)));
CREATE POLICY deal_files_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'deal-files' AND public.can_see_deal(public.storage_deal_id(name)));
CREATE POLICY deal_files_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'deal-files' AND public.can_see_deal(public.storage_deal_id(name)));

-- Mantém o limite atual de 10 MB e restringe os tipos (espelhado em lib/supabase/dealFiles.ts).
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY[
      'application/pdf',
      'image/jpeg', 'image/png', 'image/webp', 'image/heic',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain', 'text/csv'
    ]
WHERE id = 'deal-files';

-- Avatares: cada usuário grava e apaga só o próprio arquivo "avatars/<uid>.<ext>".
DROP POLICY IF EXISTS avatar_upload ON storage.objects;
DROP POLICY IF EXISTS avatar_update ON storage.objects;
DROP POLICY IF EXISTS avatar_delete ON storage.objects;
CREATE POLICY avatar_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND name ~ ('^avatars/' || (SELECT auth.uid())::text || '\.[A-Za-z0-9]+$'));
CREATE POLICY avatar_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND name ~ ('^avatars/' || (SELECT auth.uid())::text || '\.[A-Za-z0-9]+$'));
CREATE POLICY avatar_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND name ~ ('^avatars/' || (SELECT auth.uid())::text || '\.[A-Za-z0-9]+$'));
