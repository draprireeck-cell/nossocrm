-- =============================================================================
-- Rollback · TAG Klinik · Etapa 4 (leads e transferência aprovada)
-- Volta ao estado da Etapa 3. ATENÇÃO: apaga as colunas de profissão/CRM,
-- as origens e o histórico de transferências. Fazer backup antes e usar só
-- com aprovação da TAG.
-- =============================================================================
BEGIN;

DROP VIEW IF EXISTS public.deals_operational;

DROP FUNCTION IF EXISTS public.assign_lead(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.cancel_lead_transfer(uuid);
DROP FUNCTION IF EXISTS public.reject_lead_transfer(uuid, text);
DROP FUNCTION IF EXISTS public.approve_lead_transfer(uuid, uuid);
DROP FUNCTION IF EXISTS public.request_lead_transfer(uuid, uuid, text);
DROP FUNCTION IF EXISTS public._lead_transfer_apply(uuid, uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public._lead_transfer_check_target(uuid, uuid);
DROP TABLE IF EXISTS public.lead_transfer_requests;

DROP FUNCTION IF EXISTS public.validate_lead_crm(uuid, boolean);
DROP TRIGGER IF EXISTS trg_validate_lead_fields ON public.contacts;
DROP FUNCTION IF EXISTS public.validate_lead_fields();

DROP INDEX IF EXISTS public.contacts_crm_idx;
ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS contacts_profession_kind_check;
ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS contacts_crm_uf_check;
ALTER TABLE public.contacts DROP CONSTRAINT IF EXISTS contacts_crm_number_check;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS lead_origin_id;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS crm_validated_by;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS crm_validated_at;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS crm_uf;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS crm_number;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS profession;
ALTER TABLE public.contacts DROP COLUMN IF EXISTS profession_kind;
DROP TABLE IF EXISTS public.lead_origins;

-- Política de cadastro da Etapa 3 (vendedor cadastrava o próprio lead)
DROP POLICY IF EXISTS contacts_insert ON public.contacts;
CREATE POLICY contacts_insert ON public.contacts FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT public.app_role()) IN ('gestor', 'secretaria') OR owner_id = (SELECT auth.uid()))
  );

-- Troca de responsável da Etapa 3 (gestor trocava direto)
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

COMMIT;
