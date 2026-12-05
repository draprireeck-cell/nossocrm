-- =============================================================================
-- ROLLBACK · TAG Klinik · Etapa 3 (20261205120000_tag_etapa3_seguranca_base.sql)
--
-- Restaura as políticas, grants e funções exatamente como estavam antes da
-- Etapa 3 (definições extraídas do banco de teste após todas as migrations
-- anteriores). Não apaga dados.
--
-- Uso: somente com aprovação do gestor técnico, após backup. NÃO fica em
-- supabase/migrations/ para não ser aplicado automaticamente.
-- ATENÇÃO: reabre as falhas de segurança S1, S2, S5, S6, S7 e S8.
-- =============================================================================

BEGIN;

-- 9. Storage --------------------------------------------------------------
DROP POLICY IF EXISTS avatar_upload ON storage.objects;
DROP POLICY IF EXISTS avatar_update ON storage.objects;
DROP POLICY IF EXISTS avatar_delete ON storage.objects;
CREATE POLICY avatar_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'avatars'::text));
CREATE POLICY avatar_update ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'avatars'::text));
CREATE POLICY avatar_delete ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'avatars'::text));

UPDATE storage.buckets SET file_size_limit = 10485760, allowed_mime_types = NULL
WHERE id = 'deal-files';

DROP POLICY IF EXISTS deal_files_read ON storage.objects;
DROP POLICY IF EXISTS deal_files_upload ON storage.objects;
DROP POLICY IF EXISTS deal_files_delete ON storage.objects;
CREATE POLICY deal_files_read ON storage.objects FOR SELECT TO authenticated
  USING ((bucket_id = 'deal-files'::text));
CREATE POLICY deal_files_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'deal-files'::text));
CREATE POLICY deal_files_delete ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'deal-files'::text));

-- 8. Auditoria (versão anterior, sem organization_id) -----------------------
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_action text, p_resource_type text, p_resource_id uuid DEFAULT NULL::uuid,
  p_details jsonb DEFAULT '{}'::jsonb, p_severity text DEFAULT 'info'::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
    v_user_id UUID;
    v_log_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, details, severity)
    VALUES (v_user_id, p_action, p_resource_type, p_resource_id, p_details, p_severity)
    RETURNING id INTO v_log_id;
    RETURN v_log_id;
END;
$function$;

-- 7. Convites ---------------------------------------------------------------
DROP POLICY IF EXISTS organization_invites_select ON public.organization_invites;
CREATE POLICY organization_invites_select ON public.organization_invites FOR SELECT TO authenticated
  USING ((organization_id = get_user_org_id()));

-- 6. Segredos ---------------------------------------------------------------
GRANT SELECT ON public.organization_settings TO anon, authenticated;

-- 5. Políticas por papel ----------------------------------------------------
DROP POLICY IF EXISTS activities_select ON public.activities;
DROP POLICY IF EXISTS activities_insert ON public.activities;
DROP POLICY IF EXISTS activities_update ON public.activities;
DROP POLICY IF EXISTS activities_delete ON public.activities;
CREATE POLICY activities_org_isolate ON public.activities FOR ALL TO authenticated
  USING ((organization_id = get_user_org_id()))
  WITH CHECK ((organization_id = get_user_org_id()));

DROP POLICY IF EXISTS deal_activities_org_select ON public.deal_activities;
DROP POLICY IF EXISTS deal_activities_org_insert ON public.deal_activities;
CREATE POLICY deal_activities_org_select ON public.deal_activities FOR SELECT TO authenticated
  USING ((organization_id = get_user_org_id()));
CREATE POLICY deal_activities_org_insert ON public.deal_activities FOR INSERT TO authenticated
  WITH CHECK ((organization_id = get_user_org_id()));
CREATE POLICY "Org members view hitl_alerts" ON public.deal_activities FOR SELECT TO authenticated
  USING (((type = 'hitl_alert'::text) AND (organization_id = ( SELECT profiles.organization_id
   FROM profiles WHERE (profiles.id = ( SELECT auth.uid() AS uid))))));

DROP POLICY IF EXISTS deal_files_org_isolate ON public.deal_files;
CREATE POLICY deal_files_org_isolate ON public.deal_files FOR ALL TO public
  USING ((EXISTS ( SELECT 1 FROM deals d
    WHERE ((d.id = deal_files.deal_id) AND (d.organization_id = ( SELECT p.organization_id
      FROM profiles p WHERE (p.id = ( SELECT auth.uid() AS uid))))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM deals d
    WHERE ((d.id = deal_files.deal_id) AND (d.organization_id = ( SELECT p.organization_id
      FROM profiles p WHERE (p.id = ( SELECT auth.uid() AS uid))))))));

DROP POLICY IF EXISTS deal_notes_org_isolate ON public.deal_notes;
CREATE POLICY deal_notes_org_isolate ON public.deal_notes FOR ALL TO public
  USING ((EXISTS ( SELECT 1 FROM deals d
    WHERE ((d.id = deal_notes.deal_id) AND (d.organization_id = ( SELECT p.organization_id
      FROM profiles p WHERE (p.id = ( SELECT auth.uid() AS uid))))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM deals d
    WHERE ((d.id = deal_notes.deal_id) AND (d.organization_id = ( SELECT p.organization_id
      FROM profiles p WHERE (p.id = ( SELECT auth.uid() AS uid))))))));

DROP POLICY IF EXISTS deal_items_org_isolate ON public.deal_items;
CREATE POLICY deal_items_org_isolate ON public.deal_items FOR ALL TO authenticated
  USING ((organization_id = get_user_org_id()))
  WITH CHECK ((organization_id = get_user_org_id()));

DROP POLICY IF EXISTS deals_select ON public.deals;
DROP POLICY IF EXISTS deals_insert ON public.deals;
DROP POLICY IF EXISTS deals_update ON public.deals;
DROP POLICY IF EXISTS deals_delete ON public.deals;
CREATE POLICY deals_org_isolate ON public.deals FOR ALL TO authenticated
  USING ((organization_id = get_user_org_id()))
  WITH CHECK ((organization_id = get_user_org_id()));

DROP POLICY IF EXISTS contacts_select ON public.contacts;
DROP POLICY IF EXISTS contacts_insert ON public.contacts;
DROP POLICY IF EXISTS contacts_update ON public.contacts;
DROP POLICY IF EXISTS contacts_delete ON public.contacts;
CREATE POLICY contacts_org_isolate ON public.contacts FOR ALL TO authenticated
  USING ((organization_id = get_user_org_id()))
  WITH CHECK ((organization_id = get_user_org_id()));

-- 4. Triggers de carteira ---------------------------------------------------
DROP TRIGGER IF EXISTS trg_guard_owner_change ON public.contacts;
DROP TRIGGER IF EXISTS trg_guard_owner_change ON public.deals;
DROP TRIGGER IF EXISTS trg_set_default_owner ON public.contacts;
DROP TRIGGER IF EXISTS trg_set_default_owner ON public.deals;
DROP TRIGGER IF EXISTS trg_set_default_owner ON public.activities;
DROP FUNCTION IF EXISTS public.guard_owner_change();
DROP FUNCTION IF EXISTS public.set_default_owner();

-- 3. profiles ---------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_guard_profile_privileged_columns ON public.profiles;
DROP FUNCTION IF EXISTS public.guard_profile_privileged_columns();
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (true);

-- 2. Funções de acesso ------------------------------------------------------
DROP FUNCTION IF EXISTS public.storage_deal_id(text);
DROP FUNCTION IF EXISTS public.can_see_deal(uuid);
DROP FUNCTION IF EXISTS public.is_gestor();
DROP FUNCTION IF EXISTS public.app_role();

-- 1. Papéis -----------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;

COMMIT;
