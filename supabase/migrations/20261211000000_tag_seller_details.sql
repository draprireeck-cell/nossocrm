-- =============================================================================
-- CRM TAG — Ficha do vendedor (Configurações → Equipe)
--
-- Documento (CPF ou CNPJ), dados bancários / PIX para o pagamento de comissões
-- e observações das regras de comissão combinadas. Nome e telefone continuam
-- em public.profiles; produtos e comissão por produto em public.seller_products.
--
-- Acesso: o gestor lê e edita; o próprio vendedor só lê a sua ficha.
-- Alterações ficam registradas em tag_audit_log.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.seller_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_type TEXT CHECK (document_type IN ('cpf', 'cnpj')),
  document_number TEXT,
  legal_name TEXT,
  bank_name TEXT,
  bank_code TEXT,
  agency TEXT,
  account_number TEXT,
  account_type TEXT CHECK (account_type IN ('corrente', 'poupanca', 'pagamento')),
  account_holder_name TEXT,
  account_holder_document TEXT,
  pix_key_type TEXT CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'telefone', 'aleatoria')),
  pix_key TEXT,
  commission_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT seller_details_document_check CHECK (
    document_number IS NULL
    OR (document_type = 'cpf' AND document_number ~ '^[0-9]{11}$')
    OR (document_type = 'cnpj' AND document_number ~ '^[0-9]{14}$')
  ),
  CONSTRAINT seller_details_holder_document_check CHECK (
    account_holder_document IS NULL OR account_holder_document ~ '^([0-9]{11}|[0-9]{14})$'
  ),
  CONSTRAINT seller_details_text_lengths CHECK (
    coalesce(length(legal_name), 0) <= 200
    AND coalesce(length(bank_name), 0) <= 120
    AND coalesce(length(bank_code), 0) <= 10
    AND coalesce(length(agency), 0) <= 20
    AND coalesce(length(account_number), 0) <= 30
    AND coalesce(length(account_holder_name), 0) <= 200
    AND coalesce(length(pix_key), 0) <= 140
    AND coalesce(length(commission_notes), 0) <= 4000
  )
);

CREATE INDEX IF NOT EXISTS idx_seller_details_org ON public.seller_details (organization_id);

ALTER TABLE public.seller_details ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_details_select" ON public.seller_details;
CREATE POLICY "seller_details_select" ON public.seller_details
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR seller_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "seller_details_insert" ON public.seller_details;
CREATE POLICY "seller_details_insert" ON public.seller_details
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.is_gestor())
  );

DROP POLICY IF EXISTS "seller_details_update" ON public.seller_details;
CREATE POLICY "seller_details_update" ON public.seller_details
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.is_gestor())
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.is_gestor())
  );

DROP POLICY IF EXISTS "seller_details_delete" ON public.seller_details;
CREATE POLICY "seller_details_delete" ON public.seller_details
  FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.is_gestor())
  );

REVOKE ALL ON public.seller_details FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.seller_details TO authenticated;
GRANT ALL ON public.seller_details TO service_role;

-- O vendedor da ficha precisa ser da mesma organização; carimbo de quem alterou.
CREATE OR REPLACE FUNCTION private.seller_details_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.seller_id AND p.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'Usuário não pertence a esta organização' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.seller_id IS DISTINCT FROM OLD.seller_id THEN
    RAISE EXCEPTION 'Não é permitido trocar o vendedor da ficha' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := (SELECT auth.uid());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seller_details_stamp ON public.seller_details;
CREATE TRIGGER seller_details_stamp
  BEFORE INSERT OR UPDATE ON public.seller_details
  FOR EACH ROW EXECUTE FUNCTION private.seller_details_stamp();

DROP TRIGGER IF EXISTS seller_details_audit ON public.seller_details;
CREATE TRIGGER seller_details_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.seller_details
  FOR EACH ROW EXECUTE FUNCTION private.tag_audit();
