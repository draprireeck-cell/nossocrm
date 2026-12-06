-- =============================================================================
-- TAG Klinik · Etapa 4 · Leads, distribuição e transferência aprovada
-- =============================================================================
-- Decisões da TAG (06/12/2026):
--   * Cadastro mínimo do lead: nome, telefone e profissão. Para médico,
--     CRM e UF são obrigatórios; o gestor confere e marca o CRM como validado.
--   * O vendedor NÃO cadastra lead nem pede transferência: só recebe leads
--     autorizados pelo gestor.
--   * Distribuição manual: a secretária solicita, o gestor aprova; ou o gestor
--     encaminha direto.
--   * Na transferência, vendas em aberto e compromissos pendentes vão junto;
--     vendas ganhas (e suas comissões) ficam com o vendedor original.
--
-- Idempotente. Rollback: supabase/rollback/20261206120000_tag_etapa4_leads_transferencia.down.sql
-- Depende da migration 20261205120000 (Etapa 3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Origem do lead (lista mantida pelo gestor)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_origins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_origins_org_name_uq
  ON public.lead_origins (organization_id, lower(btrim(name)));
ALTER TABLE public.lead_origins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_origins_select ON public.lead_origins;
DROP POLICY IF EXISTS lead_origins_write ON public.lead_origins;
CREATE POLICY lead_origins_select ON public.lead_origins FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()));
CREATE POLICY lead_origins_write ON public.lead_origins FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT public.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT public.is_gestor()));

REVOKE ALL ON public.lead_origins FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_origins TO authenticated;
GRANT ALL ON public.lead_origins TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Campos do lead: profissão e CRM
-- -----------------------------------------------------------------------------
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS profession_kind text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS profession text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_number text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_uf text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_validated_at timestamptz;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_validated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS lead_origin_id uuid REFERENCES public.lead_origins(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_profession_kind_check') THEN
    ALTER TABLE public.contacts ADD CONSTRAINT contacts_profession_kind_check
      CHECK (profession_kind IS NULL OR profession_kind IN ('medico', 'outro'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_crm_uf_check') THEN
    ALTER TABLE public.contacts ADD CONSTRAINT contacts_crm_uf_check
      CHECK (crm_uf IS NULL OR crm_uf IN (
        'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
        'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_crm_number_check') THEN
    ALTER TABLE public.contacts ADD CONSTRAINT contacts_crm_number_check
      CHECK (crm_number IS NULL OR crm_number ~ '^[0-9]{1,10}$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS contacts_crm_idx
  ON public.contacts (organization_id, crm_uf, crm_number)
  WHERE crm_number IS NOT NULL;

COMMENT ON COLUMN public.contacts.profession_kind IS 'medico | outro (TAG Etapa 4)';
COMMENT ON COLUMN public.contacts.profession IS 'Profissão (quando outro) ou especialidade (quando médico)';
COMMENT ON COLUMN public.contacts.crm_validated_at IS 'Preenchido só pelo gestor via validate_lead_crm()';

-- Validação no banco (vale para tela, importação e API).
-- Linhas antigas, sem profissão, não são forçadas até alguém informar a profissão.
-- Escritas do servidor (auth.uid() nulo) não são validadas aqui.
CREATE OR REPLACE FUNCTION public.validate_lead_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  -- Normalização
  NEW.crm_number := NULLIF(regexp_replace(COALESCE(NEW.crm_number, ''), '[^0-9]', '', 'g'), '');
  NEW.crm_uf := NULLIF(upper(btrim(COALESCE(NEW.crm_uf, ''))), '');
  NEW.profession := NULLIF(btrim(COALESCE(NEW.profession, '')), '');

  IF NEW.profession_kind = 'outro' THEN
    NEW.crm_number := NULL;
    NEW.crm_uf := NULL;
  END IF;

  -- Validação do CRM: só pelo gestor, via validate_lead_crm()
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      NEW.crm_validated_at := NULL;
      NEW.crm_validated_by := NULL;
    END IF;
  ELSIF (NEW.crm_validated_at IS DISTINCT FROM OLD.crm_validated_at
         OR NEW.crm_validated_by IS DISTINCT FROM OLD.crm_validated_by)
        AND auth.uid() IS NOT NULL
        AND COALESCE(current_setting('app.crm_validate', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Somente o gestor valida o CRM' USING ERRCODE = '42501';
  END IF;

  -- Mudou o CRM: a validação anterior deixa de valer
  IF TG_OP = 'UPDATE'
     AND (NEW.crm_number IS DISTINCT FROM OLD.crm_number
          OR NEW.crm_uf IS DISTINCT FROM OLD.crm_uf
          OR NEW.profession_kind IS DISTINCT FROM OLD.profession_kind)
     AND COALESCE(current_setting('app.crm_validate', true), '') <> 'on' THEN
    NEW.crm_validated_at := NULL;
    NEW.crm_validated_by := NULL;
  END IF;

  -- Origem precisa ser da mesma organização
  IF NEW.lead_origin_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.lead_origins o
    WHERE o.id = NEW.lead_origin_id AND o.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'Origem do lead inválida' USING ERRCODE = '23514';
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Campos obrigatórios (usuário)
  IF TG_OP = 'INSERT' OR NEW.profession_kind IS NOT NULL THEN
    IF btrim(COALESCE(NEW.name, '')) = '' THEN
      RAISE EXCEPTION 'Informe o nome do lead' USING ERRCODE = '23514';
    END IF;
    IF btrim(COALESCE(NEW.phone, '')) = '' THEN
      RAISE EXCEPTION 'Informe o telefone do lead' USING ERRCODE = '23514';
    END IF;
    IF NEW.profession_kind IS NULL THEN
      RAISE EXCEPTION 'Informe a profissão do lead' USING ERRCODE = '23514';
    END IF;
    IF NEW.profession_kind = 'outro' AND NEW.profession IS NULL THEN
      RAISE EXCEPTION 'Informe qual é a profissão' USING ERRCODE = '23514';
    END IF;
    IF NEW.profession_kind = 'medico' AND (NEW.crm_number IS NULL OR NEW.crm_uf IS NULL) THEN
      RAISE EXCEPTION 'Para médico, informe CRM e UF' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_validate_lead_fields ON public.contacts;
CREATE TRIGGER trg_validate_lead_fields BEFORE INSERT OR UPDATE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_lead_fields();

-- Gestor marca (ou desmarca) o CRM como conferido.
CREATE OR REPLACE FUNCTION public.validate_lead_crm(p_contact_id uuid, p_valid boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_row public.contacts%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_gestor() THEN
    RAISE EXCEPTION 'Somente o gestor valida o CRM' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_row FROM public.contacts
   WHERE id = p_contact_id AND organization_id = v_org AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF p_valid AND (v_row.profession_kind IS DISTINCT FROM 'medico'
                  OR v_row.crm_number IS NULL OR v_row.crm_uf IS NULL) THEN
    RAISE EXCEPTION 'O lead não tem CRM e UF para validar' USING ERRCODE = '23514';
  END IF;

  PERFORM set_config('app.crm_validate', 'on', true);
  UPDATE public.contacts
     SET crm_validated_at = CASE WHEN p_valid THEN now() END,
         crm_validated_by = CASE WHEN p_valid THEN auth.uid() END,
         updated_at = now()
   WHERE id = p_contact_id;
  PERFORM set_config('app.crm_validate', 'off', true);

  INSERT INTO public.audit_logs (user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (auth.uid(), v_org, CASE WHEN p_valid THEN 'crm_validated' ELSE 'crm_unvalidated' END,
          'contact', p_contact_id,
          jsonb_build_object('crm_number', v_row.crm_number, 'crm_uf', v_row.crm_uf));
END $$;

-- -----------------------------------------------------------------------------
-- 3. Cadastro de lead: gestor e secretária (vendedor não cadastra)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS contacts_insert ON public.contacts;
CREATE POLICY contacts_insert ON public.contacts FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT public.app_role()) IN ('gestor', 'secretaria')
  );

-- -----------------------------------------------------------------------------
-- 4. Troca de responsável: só pelas funções de transferência
-- -----------------------------------------------------------------------------
-- Leads: somente via assign_lead / approve_lead_transfer (auditadas).
-- Vendas: idem; exceção para o gestor dar o primeiro responsável a uma venda
-- que está sem responsável.
CREATE OR REPLACE FUNCTION public.guard_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     AND auth.uid() IS NOT NULL
     AND COALESCE(current_setting('app.owner_change', true), '') <> 'on'
     AND NOT (TG_TABLE_NAME = 'deals' AND OLD.owner_id IS NULL AND public.is_gestor()) THEN
    RAISE EXCEPTION 'A troca de responsável é feita por transferência aprovada pelo gestor'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Solicitações de transferência
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_transfer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  from_owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'request' CHECK (kind IN ('request', 'direct')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_reason text CHECK (decision_reason IS NULL OR length(decision_reason) <= 500),
  moved jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_transfer_requests_one_pending
  ON public.lead_transfer_requests (contact_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS lead_transfer_requests_org_status
  ON public.lead_transfer_requests (organization_id, status, created_at DESC);
ALTER TABLE public.lead_transfer_requests ENABLE ROW LEVEL SECURITY;

-- Leitura: gestor vê todas da organização; secretária vê as que pediu;
-- vendedor vê as que o envolvem (histórico do próprio lead).
DROP POLICY IF EXISTS lead_transfer_requests_select ON public.lead_transfer_requests;
CREATE POLICY lead_transfer_requests_select ON public.lead_transfer_requests FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT public.is_gestor())
      OR requested_by = (SELECT auth.uid())
      OR (status = 'approved' AND to_owner_id = (SELECT auth.uid()))
    )
  );
-- Escrita: somente pelas funções abaixo.
REVOKE ALL ON public.lead_transfer_requests FROM anon, authenticated;
GRANT SELECT ON public.lead_transfer_requests TO authenticated;
GRANT ALL ON public.lead_transfer_requests TO service_role;

-- Destino válido: perfil da mesma organização que não seja secretária.
CREATE OR REPLACE FUNCTION public._lead_transfer_check_target(p_org uuid, p_to uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_to IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_to AND p.organization_id = p_org
      AND COALESCE(p.role, '') <> 'secretaria'
  ) THEN
    RAISE EXCEPTION 'Vendedor de destino inválido' USING ERRCODE = '23514';
  END IF;
END $$;

-- Move o lead, as vendas em aberto e os compromissos pendentes do responsável
-- anterior. Vendas ganhas ou perdidas ficam como estão (comissão preservada).
CREATE OR REPLACE FUNCTION public._lead_transfer_apply(p_org uuid, p_contact_id uuid, p_from uuid, p_to uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deals uuid[];
  v_acts int;
BEGIN
  PERFORM set_config('app.owner_change', 'on', true);

  UPDATE public.contacts SET owner_id = p_to, updated_at = now()
   WHERE id = p_contact_id AND organization_id = p_org;

  WITH moved AS (
    UPDATE public.deals d SET owner_id = p_to, updated_at = now()
     WHERE d.contact_id = p_contact_id AND d.organization_id = p_org
       AND d.deleted_at IS NULL
       AND COALESCE(d.is_won, false) = false AND COALESCE(d.is_lost, false) = false
       AND d.owner_id IS NOT DISTINCT FROM p_from
    RETURNING d.id
  )
  SELECT COALESCE(array_agg(id), '{}') INTO v_deals FROM moved;

  UPDATE public.activities a SET owner_id = p_to
   WHERE a.organization_id = p_org
     AND a.deleted_at IS NULL
     AND COALESCE(a.completed, false) = false
     AND a.owner_id IS NOT DISTINCT FROM p_from
     AND (a.contact_id = p_contact_id OR a.deal_id = ANY (v_deals));
  GET DIAGNOSTICS v_acts = ROW_COUNT;

  PERFORM set_config('app.owner_change', 'off', true);

  RETURN jsonb_build_object('deals', to_jsonb(v_deals), 'activities', v_acts);
END $$;

-- Secretária (ou gestor) pede a transferência/distribuição de um lead.
CREATE OR REPLACE FUNCTION public.request_lead_transfer(p_contact_id uuid, p_to_owner_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_owner uuid;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR COALESCE(public.app_role(), '') NOT IN ('gestor', 'secretaria') THEN
    RAISE EXCEPTION 'Somente secretária ou gestor solicitam transferência' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo da solicitação' USING ERRCODE = '23514';
  END IF;

  SELECT owner_id INTO v_owner FROM public.contacts
   WHERE id = p_contact_id AND organization_id = v_org AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead não encontrado' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public._lead_transfer_check_target(v_org, p_to_owner_id);
  IF v_owner IS NOT DISTINCT FROM p_to_owner_id THEN
    RAISE EXCEPTION 'Este vendedor já é o responsável' USING ERRCODE = '23514';
  END IF;

  BEGIN
    INSERT INTO public.lead_transfer_requests
      (organization_id, contact_id, from_owner_id, to_owner_id, requested_by, reason)
    VALUES (v_org, p_contact_id, v_owner, p_to_owner_id, auth.uid(), btrim(p_reason))
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Já existe uma solicitação pendente para este lead' USING ERRCODE = '23505';
  END;

  INSERT INTO public.audit_logs (user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (auth.uid(), v_org, 'lead_transfer_requested', 'contact', p_contact_id,
          jsonb_build_object('request_id', v_id, 'from', v_owner, 'to', p_to_owner_id));
  RETURN v_id;
END $$;

-- Gestor aprova (pode trocar o vendedor de destino).
CREATE OR REPLACE FUNCTION public.approve_lead_transfer(p_request_id uuid, p_to_owner_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_req public.lead_transfer_requests%ROWTYPE;
  v_owner uuid;
  v_to uuid;
  v_moved jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_gestor() THEN
    RAISE EXCEPTION 'Somente o gestor aprova transferências' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.lead_transfer_requests
   WHERE id = p_request_id AND organization_id = v_org
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Solicitação já decidida' USING ERRCODE = '23514';
  END IF;

  SELECT owner_id INTO v_owner FROM public.contacts
   WHERE id = v_req.contact_id AND organization_id = v_org AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF v_owner IS DISTINCT FROM v_req.from_owner_id THEN
    RAISE EXCEPTION 'O responsável mudou desde a solicitação. Recuse e peça de novo.' USING ERRCODE = '40001';
  END IF;

  v_to := COALESCE(p_to_owner_id, v_req.to_owner_id);
  PERFORM public._lead_transfer_check_target(v_org, v_to);
  IF v_owner IS NOT DISTINCT FROM v_to THEN
    RAISE EXCEPTION 'Este vendedor já é o responsável' USING ERRCODE = '23514';
  END IF;

  v_moved := public._lead_transfer_apply(v_org, v_req.contact_id, v_owner, v_to);

  UPDATE public.lead_transfer_requests
     SET status = 'approved', to_owner_id = v_to, decided_by = auth.uid(),
         decided_at = now(), moved = v_moved
   WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (auth.uid(), v_org, 'lead_transfer_approved', 'contact', v_req.contact_id,
          jsonb_build_object('request_id', p_request_id, 'from', v_owner, 'to', v_to, 'moved', v_moved));
  RETURN v_moved;
END $$;

-- Gestor recusa (motivo obrigatório).
CREATE OR REPLACE FUNCTION public.reject_lead_transfer(p_request_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_req public.lead_transfer_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_gestor() THEN
    RAISE EXCEPTION 'Somente o gestor recusa transferências' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo da recusa' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO v_req FROM public.lead_transfer_requests
   WHERE id = p_request_id AND organization_id = v_org
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solicitação não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Solicitação já decidida' USING ERRCODE = '23514';
  END IF;

  UPDATE public.lead_transfer_requests
     SET status = 'rejected', decided_by = auth.uid(), decided_at = now(),
         decision_reason = btrim(p_reason)
   WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (auth.uid(), v_org, 'lead_transfer_rejected', 'contact', v_req.contact_id,
          jsonb_build_object('request_id', p_request_id, 'reason', btrim(p_reason)));
END $$;

-- Quem pediu (ou o gestor) cancela uma solicitação pendente.
CREATE OR REPLACE FUNCTION public.cancel_lead_transfer(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_n int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.lead_transfer_requests
     SET status = 'cancelled', decided_by = auth.uid(), decided_at = now()
   WHERE id = p_request_id AND organization_id = v_org AND status = 'pending'
     AND (requested_by = auth.uid() OR public.is_gestor());
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'Solicitação pendente não encontrada' USING ERRCODE = 'P0002';
  END IF;
END $$;

-- Gestor encaminha direto (distribuição de lead novo ou troca de vendedor).
-- Fica registrado como solicitação aprovada, do tipo 'direct'.
CREATE OR REPLACE FUNCTION public.assign_lead(p_contact_id uuid, p_to_owner_id uuid, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid := public.get_user_org_id();
  v_owner uuid;
  v_moved jsonb;
  v_reason text := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'Encaminhado pelo gestor');
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_gestor() THEN
    RAISE EXCEPTION 'Somente o gestor encaminha leads' USING ERRCODE = '42501';
  END IF;

  SELECT owner_id INTO v_owner FROM public.contacts
   WHERE id = p_contact_id AND organization_id = v_org AND deleted_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead não encontrado' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public._lead_transfer_check_target(v_org, p_to_owner_id);
  IF v_owner IS NOT DISTINCT FROM p_to_owner_id THEN
    RAISE EXCEPTION 'Este vendedor já é o responsável' USING ERRCODE = '23514';
  END IF;

  -- Solicitação pendente perde o efeito
  UPDATE public.lead_transfer_requests
     SET status = 'cancelled', decided_by = auth.uid(), decided_at = now(),
         decision_reason = 'Substituída por encaminhamento direto do gestor'
   WHERE contact_id = p_contact_id AND status = 'pending';

  v_moved := public._lead_transfer_apply(v_org, p_contact_id, v_owner, p_to_owner_id);

  INSERT INTO public.lead_transfer_requests
    (organization_id, contact_id, from_owner_id, to_owner_id, requested_by, kind, reason,
     status, decided_by, decided_at, moved)
  VALUES (v_org, p_contact_id, v_owner, p_to_owner_id, auth.uid(), 'direct', left(v_reason, 500),
          'approved', auth.uid(), now(), v_moved)
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (user_id, organization_id, action, resource_type, resource_id, details)
  VALUES (auth.uid(), v_org, 'lead_assigned', 'contact', p_contact_id,
          jsonb_build_object('request_id', v_id, 'from', v_owner, 'to', p_to_owner_id, 'moved', v_moved));
  RETURN v_moved;
END $$;

REVOKE ALL ON FUNCTION public._lead_transfer_check_target(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._lead_transfer_apply(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_lead_crm(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_lead_transfer(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_lead_transfer(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_lead_transfer(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_lead_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_lead(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_lead_crm(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_lead_transfer(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_lead_transfer(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_lead_transfer(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_lead_transfer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_lead(uuid, uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Visão operacional das vendas, sem valores (secretária)
-- -----------------------------------------------------------------------------
-- A secretária acompanha a etapa de cada lead na régua sem ver valor, itens,
-- resumo de IA nem campos personalizados. Gestor vê tudo; vendedor, as próprias.
CREATE OR REPLACE VIEW public.deals_operational
WITH (security_barrier = true) AS
SELECT d.id, d.title, d.status, d.board_id, d.stage_id, d.contact_id, d.owner_id,
       d.is_won, d.is_lost, d.closed_at, d.last_stage_change_date,
       d.created_at, d.updated_at, d.organization_id
FROM public.deals d
WHERE d.deleted_at IS NULL
  AND d.organization_id = (SELECT public.get_user_org_id())
  AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR d.owner_id = (SELECT auth.uid()));
COMMENT ON VIEW public.deals_operational IS
  'Vendas sem valores (TAG Etapa 4). Filtra organização e papel dentro da própria view.';
REVOKE ALL ON public.deals_operational FROM PUBLIC, anon;
GRANT SELECT ON public.deals_operational TO authenticated, service_role;
