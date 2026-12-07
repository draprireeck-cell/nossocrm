-- =============================================================================
-- CRM TAG — Fase 2
--
-- Decisões aplicadas (respostas do gestor às pendências do documento):
--   P1 = A  Troca de vendedor permitida até a etapa Fechamento; auditada.
--   P2 = B  Secretária sugere o direcionamento; gestor aprova ou recusa.
--   P4      Régua: assinatura de intenção (data + documento) para entrar em
--           Fechamento; contrato definitivo (data + documento) para entrar em
--           Pagamento; pagamento 100% quitado para entrar em Comissão.
--   P5 = B  Comissão sobre o valor efetivamente pago, devida a cada parcela
--           recebida; regra (percentual ou valor fixo) por vendedor × produto,
--           congelada no momento da apuração.
--   P12     Secretária: consulta valores de venda, lança e consulta parcelas e
--           lançamentos; não vê comissões. Vendedor: só as próprias vendas,
--           parcelas e comissões.
--
-- Ainda pendentes e NÃO presumidas: P3, P6 (metas), P7, P8, P9, P10, P11 (alertas).
--
-- Idempotente: pode ser reaplicada sem efeitos colaterais.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Helpers
-- -----------------------------------------------------------------------------

-- Posição (0..5) de uma etapa da Régua TAG; NULL para etapas de outros funis.
CREATE OR REPLACE FUNCTION private.regua_stage_order(p_stage UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT bs."order"
  FROM public.board_stages bs
  JOIN public.boards b ON b.id = bs.board_id
  WHERE bs.id = p_stage AND b.key = 'regua-tag'
$$;

CREATE OR REPLACE FUNCTION private.is_secretaria()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(private.current_role_name() = 'secretaria', false)
$$;

CREATE OR REPLACE FUNCTION private.today_sp()
RETURNS DATE
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date
$$;

REVOKE ALL ON FUNCTION private.regua_stage_order(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_secretaria() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.today_sp() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.regua_stage_order(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_secretaria() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.today_sp() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Trilha de auditoria geral (financeiro, comissões, parcelas, materiais,
--    solicitações, regras de comissão). Somente o gestor consulta.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tag_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  entity_id UUID,
  action TEXT NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  old_data JSONB,
  new_data JSONB,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tag_audit_log_org ON public.tag_audit_log (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tag_audit_log_entity ON public.tag_audit_log (entity, entity_id);

ALTER TABLE public.tag_audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tag_audit_log_select" ON public.tag_audit_log;
CREATE POLICY "tag_audit_log_select" ON public.tag_audit_log
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

REVOKE ALL ON public.tag_audit_log FROM anon, authenticated;
GRANT SELECT ON public.tag_audit_log TO authenticated;
GRANT ALL ON public.tag_audit_log TO service_role;

CREATE OR REPLACE FUNCTION private.tag_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row JSONB := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
BEGIN
  INSERT INTO public.tag_audit_log (organization_id, entity, entity_id, action, old_data, new_data, actor_id)
  VALUES (
    (v_row->>'organization_id')::uuid,
    TG_TABLE_NAME,
    (v_row->>'id')::uuid,
    lower(TG_OP),
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    (SELECT auth.uid())
  );
  RETURN NULL;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. P12 — Secretária consulta vendas (somente leitura) e produtos
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "deals_select" ON public.deals;
CREATE POLICY "deals_select" ON public.deals
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR (SELECT private.is_secretaria())
      OR owner_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR (SELECT private.is_secretaria())
      OR EXISTS (
        SELECT 1 FROM public.seller_products sp
        WHERE sp.product_id = products.id AND sp.seller_id = (SELECT auth.uid())
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. P4 — Contrato de intenção e contrato definitivo dentro das 6 etapas
-- -----------------------------------------------------------------------------
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS intent_signed_on DATE;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS intent_document_path TEXT;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS contract_signed_on DATE;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS contract_document_path TEXT;

-- Novos eventos na auditoria da régua.
ALTER TABLE public.deal_audit_log DROP CONSTRAINT IF EXISTS deal_audit_log_event_check;
ALTER TABLE public.deal_audit_log ADD CONSTRAINT deal_audit_log_event_check CHECK (event IN (
  'created', 'stage_changed', 'owner_changed', 'product_changed', 'lost', 'won', 'reopened', 'deleted',
  'intent_signed', 'contract_signed', 'installment_paid', 'installment_reverted'
));

-- -----------------------------------------------------------------------------
-- 4. Parcelas de pagamento da cota
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number > 0),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  due_date DATE,
  paid_on DATE,
  paid_amount NUMERIC(14, 2) CHECK (paid_amount IS NULL OR paid_amount > 0),
  receipt_path TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  paid_registered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (deal_id, number)
);

CREATE INDEX IF NOT EXISTS idx_deal_installments_org ON public.deal_installments (organization_id, paid_on);
CREATE INDEX IF NOT EXISTS idx_deal_installments_deal ON public.deal_installments (deal_id);

ALTER TABLE public.deal_installments ENABLE ROW LEVEL SECURITY;

-- Leitura herda a visibilidade de deals (gestor, secretária, vendedor dono).
DROP POLICY IF EXISTS "deal_installments_select" ON public.deal_installments;
CREATE POLICY "deal_installments_select" ON public.deal_installments
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_installments.deal_id)
  );
-- Lançamento e edição: gestor e secretária.
DROP POLICY IF EXISTS "deal_installments_insert" ON public.deal_installments;
CREATE POLICY "deal_installments_insert" ON public.deal_installments
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
DROP POLICY IF EXISTS "deal_installments_update" ON public.deal_installments;
CREATE POLICY "deal_installments_update" ON public.deal_installments
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
DROP POLICY IF EXISTS "deal_installments_delete" ON public.deal_installments;
CREATE POLICY "deal_installments_delete" ON public.deal_installments
  FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_installments TO authenticated;
GRANT ALL ON public.deal_installments TO service_role;

-- -----------------------------------------------------------------------------
-- 5. P5 — Regras e comissões
-- -----------------------------------------------------------------------------
ALTER TABLE public.seller_products ADD COLUMN IF NOT EXISTS commission_type TEXT;
ALTER TABLE public.seller_products ADD COLUMN IF NOT EXISTS commission_value NUMERIC(14, 4);
ALTER TABLE public.seller_products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.seller_products DROP CONSTRAINT IF EXISTS seller_products_commission_check;
ALTER TABLE public.seller_products ADD CONSTRAINT seller_products_commission_check CHECK (
  (commission_type IS NULL AND commission_value IS NULL)
  OR (commission_type = 'percentual' AND commission_value >= 0 AND commission_value <= 100)
  OR (commission_type = 'valor_fixo' AND commission_value >= 0)
);

CREATE TABLE IF NOT EXISTS public.commissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  installment_id UUID NOT NULL UNIQUE REFERENCES public.deal_installments(id) ON DELETE RESTRICT,
  seller_id UUID NOT NULL REFERENCES public.profiles(id),
  product_id UUID REFERENCES public.products(id),
  -- Regra congelada no momento da apuração (alterar a regra depois não recalcula).
  rule_type TEXT NOT NULL CHECK (rule_type IN ('percentual', 'valor_fixo')),
  rule_value NUMERIC(14, 4) NOT NULL,
  sale_value NUMERIC(14, 2) NOT NULL,
  base_amount NUMERIC(14, 2) NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'paga')),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_on DATE,
  paid_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_commissions_org ON public.commissions (organization_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_seller ON public.commissions (seller_id, status);
CREATE INDEX IF NOT EXISTS idx_commissions_deal ON public.commissions (deal_id);

ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "commissions_select" ON public.commissions;
CREATE POLICY "commissions_select" ON public.commissions
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR seller_id = (SELECT auth.uid()))
  );
DROP POLICY IF EXISTS "commissions_update" ON public.commissions;
CREATE POLICY "commissions_update" ON public.commissions
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- Comissões são geradas somente pelo banco (trigger de parcelas).
REVOKE ALL ON public.commissions FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.commissions TO authenticated;
GRANT ALL ON public.commissions TO service_role;

-- Valores apurados são imutáveis; só status/pagamento/observação mudam.
CREATE OR REPLACE FUNCTION private.commissions_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.deal_id, NEW.installment_id, NEW.seller_id, NEW.product_id, NEW.rule_type, NEW.rule_value,
      NEW.sale_value, NEW.base_amount, NEW.amount, NEW.organization_id, NEW.generated_at)
     IS DISTINCT FROM
     (OLD.deal_id, OLD.installment_id, OLD.seller_id, OLD.product_id, OLD.rule_type, OLD.rule_value,
      OLD.sale_value, OLD.base_amount, OLD.amount, OLD.organization_id, OLD.generated_at) THEN
    RAISE EXCEPTION 'Os valores de uma comissão apurada não podem ser alterados' USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'paga' AND OLD.status <> 'paga' THEN
    NEW.paid_on := COALESCE(NEW.paid_on, private.today_sp());
    NEW.paid_by := (SELECT auth.uid());
  ELSIF NEW.status = 'pendente' THEN
    NEW.paid_on := NULL;
    NEW.paid_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS commissions_guard ON public.commissions;
CREATE TRIGGER commissions_guard
  BEFORE UPDATE ON public.commissions
  FOR EACH ROW EXECUTE FUNCTION private.commissions_guard();

-- Regras das parcelas (antes de gravar).
CREATE OR REPLACE FUNCTION private.deal_installments_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deal_org UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.paid_on IS NOT NULL THEN
      RAISE EXCEPTION 'Parcela paga não pode ser excluída. Estorne o pagamento antes.' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  SELECT d.organization_id INTO v_deal_org FROM public.deals d WHERE d.id = NEW.deal_id;
  IF v_deal_org IS NULL OR v_deal_org <> NEW.organization_id THEN
    RAISE EXCEPTION 'Venda não encontrada nesta organização';
  END IF;

  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE((SELECT auth.uid()), NEW.created_by);
  ELSE
    IF NEW.deal_id <> OLD.deal_id OR NEW.organization_id <> OLD.organization_id THEN
      RAISE EXCEPTION 'Não é permitido mover a parcela para outra venda';
    END IF;
    IF OLD.paid_on IS NOT NULL AND NEW.paid_on IS NOT NULL
       AND (NEW.amount IS DISTINCT FROM OLD.amount OR NEW.paid_amount IS DISTINCT FROM OLD.paid_amount) THEN
      RAISE EXCEPTION 'Parcela já paga: estorne o pagamento antes de alterar valores' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Registro de pagamento
  IF NEW.paid_on IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.paid_on IS NULL) THEN
    NEW.paid_amount := COALESCE(NEW.paid_amount, NEW.amount);
    NEW.paid_registered_by := COALESCE((SELECT auth.uid()), NEW.paid_registered_by);
  END IF;

  -- Estorno de pagamento
  IF TG_OP = 'UPDATE' AND OLD.paid_on IS NOT NULL AND NEW.paid_on IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.commissions c WHERE c.installment_id = OLD.id AND c.status = 'paga') THEN
      RAISE EXCEPTION 'A comissão desta parcela já foi paga. Estorne a comissão antes de estornar o pagamento.'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.paid_amount := NULL;
    NEW.paid_registered_by := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deal_installments_guard ON public.deal_installments;
CREATE TRIGGER deal_installments_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.deal_installments
  FOR EACH ROW EXECUTE FUNCTION private.deal_installments_guard();

-- Apuração da comissão (P5 = B): a cada parcela recebida, sobre o valor pago.
--   percentual: valor pago × % da regra
--   valor fixo: valor fixo × (valor pago ÷ valor da venda)  — proporcional
CREATE OR REPLACE FUNCTION private.deal_installments_after()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deal RECORD;
  v_rule RECORD;
  v_sale NUMERIC;
  v_amount NUMERIC;
BEGIN
  -- Pagamento registrado
  IF NEW.paid_on IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.paid_on IS NULL) THEN
    SELECT d.id, d.owner_id, d.product_id, d.value, d.organization_id INTO v_deal
    FROM public.deals d WHERE d.id = NEW.deal_id;

    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, to_value, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.deal_id, 'installment_paid', NEW.paid_amount::text,
            'Parcela ' || NEW.number, (SELECT auth.uid()));

    IF v_deal.owner_id IS NOT NULL AND v_deal.product_id IS NOT NULL THEN
      SELECT sp.commission_type, sp.commission_value INTO v_rule
      FROM public.seller_products sp
      WHERE sp.seller_id = v_deal.owner_id AND sp.product_id = v_deal.product_id
        AND sp.commission_type IS NOT NULL;

      IF FOUND THEN
        SELECT COALESCE(NULLIF(v_deal.value, 0), SUM(i.amount)) INTO v_sale
        FROM public.deal_installments i WHERE i.deal_id = NEW.deal_id;

        IF v_rule.commission_type = 'percentual' THEN
          v_amount := round(NEW.paid_amount * v_rule.commission_value / 100, 2);
        ELSE
          v_amount := round(v_rule.commission_value * NEW.paid_amount / NULLIF(v_sale, 0), 2);
        END IF;

        INSERT INTO public.commissions (organization_id, deal_id, installment_id, seller_id, product_id,
                                        rule_type, rule_value, sale_value, base_amount, amount)
        VALUES (NEW.organization_id, NEW.deal_id, NEW.id, v_deal.owner_id, v_deal.product_id,
                v_rule.commission_type, v_rule.commission_value, COALESCE(v_sale, 0), NEW.paid_amount,
                COALESCE(v_amount, 0))
        ON CONFLICT (installment_id) DO NOTHING;
      END IF;
    END IF;

  -- Pagamento estornado: comissão ainda não paga deixa de existir
  ELSIF TG_OP = 'UPDATE' AND OLD.paid_on IS NOT NULL AND NEW.paid_on IS NULL THEN
    DELETE FROM public.commissions c WHERE c.installment_id = OLD.id AND c.status = 'pendente';
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_value, from_label, changed_by)
    VALUES (NEW.organization_id, NEW.deal_id, 'installment_reverted', OLD.paid_amount::text,
            'Parcela ' || NEW.number, (SELECT auth.uid()));
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS deal_installments_after ON public.deal_installments;
CREATE TRIGGER deal_installments_after
  AFTER INSERT OR UPDATE ON public.deal_installments
  FOR EACH ROW EXECUTE FUNCTION private.deal_installments_after();

-- -----------------------------------------------------------------------------
-- 6. P1 + P4 — Regras da régua nas vendas
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.deals_tag_rules()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old_order INTEGER := private.regua_stage_order(OLD.stage_id);
  v_new_order INTEGER := private.regua_stage_order(NEW.stage_id);
  v_paid NUMERIC;
  v_planned NUMERIC;
  v_due NUMERIC;
  v_checks BOOLEAN;
BEGIN
  -- P1: troca de vendedor somente até a etapa Fechamento (posição 3).
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND OLD.owner_id IS NOT NULL
     AND NOT private.is_backend()
     AND (OLD.is_won OR COALESCE(v_old_order, 0) > 3) THEN
    RAISE EXCEPTION 'Troca de vendedor permitida somente até a etapa Fechamento' USING ERRCODE = 'check_violation';
  END IF;

  -- Documentos só podem ser retirados por quem pode editar a venda e sem
  -- deixá-la numa etapa que os exige (verificado abaixo).
  v_checks := NEW.stage_id IS DISTINCT FROM OLD.stage_id
    OR NEW.intent_signed_on IS DISTINCT FROM OLD.intent_signed_on
    OR NEW.intent_document_path IS DISTINCT FROM OLD.intent_document_path
    OR NEW.contract_signed_on IS DISTINCT FROM OLD.contract_signed_on
    OR NEW.contract_document_path IS DISTINCT FROM OLD.contract_document_path
    OR (NEW.is_won AND NOT OLD.is_won);

  IF v_checks AND v_new_order IS NOT NULL THEN
    IF v_new_order >= 3 AND (NEW.intent_signed_on IS NULL OR NEW.intent_document_path IS NULL) THEN
      RAISE EXCEPTION 'Para a etapa Fechamento, registre a assinatura do contrato de intenção (data e documento)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_new_order >= 4 AND (NEW.contract_signed_on IS NULL OR NEW.contract_document_path IS NULL) THEN
      RAISE EXCEPTION 'Para a etapa Pagamento, registre o contrato definitivo assinado (data e documento)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_new_order >= 5 AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
      SELECT COALESCE(SUM(i.paid_amount) FILTER (WHERE i.paid_on IS NOT NULL), 0), COALESCE(SUM(i.amount), 0)
      INTO v_paid, v_planned
      FROM public.deal_installments i WHERE i.deal_id = NEW.id;
      v_due := COALESCE(NULLIF(NEW.value, 0), v_planned);
      IF v_due IS NULL OR v_due <= 0 OR v_paid < v_due THEN
        RAISE EXCEPTION 'Para a etapa Comissão, o pagamento precisa estar 100%% quitado' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  -- Venda concluída exige contrato definitivo assinado.
  IF NEW.is_won AND NOT OLD.is_won AND v_new_order IS NOT NULL AND NEW.contract_signed_on IS NULL THEN
    RAISE EXCEPTION 'Para concluir a venda, registre o contrato definitivo assinado' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deals_tag_rules ON public.deals;
CREATE TRIGGER deals_tag_rules
  BEFORE UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION private.deals_tag_rules();

-- Auditoria das assinaturas.
CREATE OR REPLACE FUNCTION private.deals_tag_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.intent_signed_on IS DISTINCT FROM OLD.intent_signed_on THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_label, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'intent_signed',
            to_char(OLD.intent_signed_on, 'DD/MM/YYYY'), to_char(NEW.intent_signed_on, 'DD/MM/YYYY'), (SELECT auth.uid()));
  END IF;
  IF NEW.contract_signed_on IS DISTINCT FROM OLD.contract_signed_on THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_label, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'contract_signed',
            to_char(OLD.contract_signed_on, 'DD/MM/YYYY'), to_char(NEW.contract_signed_on, 'DD/MM/YYYY'), (SELECT auth.uid()));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS deals_tag_audit ON public.deals;
CREATE TRIGGER deals_tag_audit
  AFTER UPDATE OF intent_signed_on, contract_signed_on ON public.deals
  FOR EACH ROW EXECUTE FUNCTION private.deals_tag_audit();

-- -----------------------------------------------------------------------------
-- 7. P2 — Solicitações de direcionamento (secretária sugere, gestor decide)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_assignment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  suggested_owner_id UUID NOT NULL REFERENCES public.profiles(id),
  suggested_product_id UUID REFERENCES public.products(id),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovada', 'recusada')),
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  decision_note TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_assignment_requests_pending
  ON public.lead_assignment_requests (contact_id) WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS idx_lead_assignment_requests_org
  ON public.lead_assignment_requests (organization_id, status, requested_at DESC);

ALTER TABLE public.lead_assignment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lead_assignment_requests_select" ON public.lead_assignment_requests;
CREATE POLICY "lead_assignment_requests_select" ON public.lead_assignment_requests
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
DROP POLICY IF EXISTS "lead_assignment_requests_insert" ON public.lead_assignment_requests;
CREATE POLICY "lead_assignment_requests_insert" ON public.lead_assignment_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
DROP POLICY IF EXISTS "lead_assignment_requests_update" ON public.lead_assignment_requests;
CREATE POLICY "lead_assignment_requests_update" ON public.lead_assignment_requests
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

REVOKE ALL ON public.lead_assignment_requests FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lead_assignment_requests TO authenticated;
GRANT ALL ON public.lead_assignment_requests TO service_role;

CREATE OR REPLACE FUNCTION private.lead_assignment_requests_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role TEXT;
  v_active BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = NEW.contact_id AND c.organization_id = NEW.organization_id) THEN
      RAISE EXCEPTION 'Lead não encontrado nesta organização';
    END IF;
    SELECT p.role, p.active INTO v_role, v_active
    FROM public.profiles p WHERE p.id = NEW.suggested_owner_id AND p.organization_id = NEW.organization_id;
    IF v_role IS NULL OR v_role = 'secretaria' OR NOT v_active THEN
      RAISE EXCEPTION 'Sugira um vendedor ativo';
    END IF;
    IF NEW.suggested_product_id IS NOT NULL AND v_role = 'vendedor' AND NOT EXISTS (
      SELECT 1 FROM public.seller_products sp
      WHERE sp.seller_id = NEW.suggested_owner_id AND sp.product_id = NEW.suggested_product_id
    ) THEN
      RAISE EXCEPTION 'Este produto não está liberado para o vendedor escolhido';
    END IF;
    NEW.status := 'pendente';
    NEW.requested_by := COALESCE((SELECT auth.uid()), NEW.requested_by);
    NEW.requested_at := now();
    NEW.decided_by := NULL;
    NEW.decided_at := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE: somente a decisão do gestor, uma única vez.
  IF OLD.status <> 'pendente' THEN
    RAISE EXCEPTION 'Esta solicitação já foi decidida';
  END IF;
  IF (NEW.contact_id, NEW.suggested_owner_id, NEW.suggested_product_id, NEW.note, NEW.requested_by,
      NEW.requested_at, NEW.organization_id)
     IS DISTINCT FROM
     (OLD.contact_id, OLD.suggested_owner_id, OLD.suggested_product_id, OLD.note, OLD.requested_by,
      OLD.requested_at, OLD.organization_id) THEN
    RAISE EXCEPTION 'Somente a decisão da solicitação pode ser registrada';
  END IF;
  IF NEW.status NOT IN ('aprovada', 'recusada') THEN
    RAISE EXCEPTION 'Decisão inválida';
  END IF;
  NEW.decided_by := COALESCE((SELECT auth.uid()), NEW.decided_by);
  NEW.decided_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lead_assignment_requests_guard ON public.lead_assignment_requests;
CREATE TRIGGER lead_assignment_requests_guard
  BEFORE INSERT OR UPDATE ON public.lead_assignment_requests
  FOR EACH ROW EXECUTE FUNCTION private.lead_assignment_requests_guard();

-- -----------------------------------------------------------------------------
-- 8. Financeiro — receitas e despesas operacionais
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financial_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('receita', 'despesa')),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL CHECK (length(btrim(description)) > 0),
  category TEXT,
  occurred_on DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date),
  receipt_path TEXT,
  deal_id UUID REFERENCES public.deals(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_financial_entries_org ON public.financial_entries (organization_id, occurred_on DESC);

ALTER TABLE public.financial_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "financial_entries_select" ON public.financial_entries;
CREATE POLICY "financial_entries_select" ON public.financial_entries
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
DROP POLICY IF EXISTS "financial_entries_insert" ON public.financial_entries;
CREATE POLICY "financial_entries_insert" ON public.financial_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );
-- Correção e exclusão: somente o gestor (auditadas).
DROP POLICY IF EXISTS "financial_entries_update" ON public.financial_entries;
CREATE POLICY "financial_entries_update" ON public.financial_entries
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));
DROP POLICY IF EXISTS "financial_entries_delete" ON public.financial_entries;
CREATE POLICY "financial_entries_delete" ON public.financial_entries
  FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

REVOKE ALL ON public.financial_entries FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_entries TO authenticated;
GRANT ALL ON public.financial_entries TO service_role;

CREATE OR REPLACE FUNCTION private.financial_entries_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE((SELECT auth.uid()), NEW.created_by);
    NEW.created_at := now();
  ELSE
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  IF NEW.deal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.deals d WHERE d.id = NEW.deal_id AND d.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'Venda não encontrada nesta organização';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS financial_entries_guard ON public.financial_entries;
CREATE TRIGGER financial_entries_guard
  BEFORE INSERT OR UPDATE ON public.financial_entries
  FOR EACH ROW EXECUTE FUNCTION private.financial_entries_guard();

-- -----------------------------------------------------------------------------
-- 9. Materiais de apoio (privados por padrão; liberação por perfil)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(btrim(title)) > 0),
  category TEXT NOT NULL DEFAULT 'outro' CHECK (category IN (
    'contrato_intencao', 'contrato_definitivo', 'marketing', 'script_venda', 'planilha_modelo', 'outro'
  )),
  description TEXT,
  file_path TEXT,
  file_name TEXT,
  mime_type TEXT,
  file_size BIGINT,
  visible_to_vendedor BOOLEAN NOT NULL DEFAULT false,
  visible_to_secretaria BOOLEAN NOT NULL DEFAULT false,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_materials_org ON public.materials (organization_id, category);

ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "materials_select" ON public.materials;
CREATE POLICY "materials_select" ON public.materials
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR (visible_to_vendedor AND (SELECT private.current_role_name()) = 'vendedor')
      OR (visible_to_secretaria AND (SELECT private.is_secretaria()))
    )
  );
DROP POLICY IF EXISTS "materials_write" ON public.materials;
CREATE POLICY "materials_write" ON public.materials
  FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

REVOKE ALL ON public.materials FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.materials TO authenticated;
GRANT ALL ON public.materials TO service_role;

-- -----------------------------------------------------------------------------
-- 10. Mensagens do gestor ao vendedor
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seller_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject TEXT NOT NULL CHECK (length(btrim(subject)) > 0),
  body TEXT NOT NULL CHECK (length(btrim(body)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_seller_messages_seller ON public.seller_messages (seller_id, created_at DESC);

ALTER TABLE public.seller_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_messages_select" ON public.seller_messages;
CREATE POLICY "seller_messages_select" ON public.seller_messages
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR seller_id = (SELECT auth.uid()))
  );
DROP POLICY IF EXISTS "seller_messages_insert" ON public.seller_messages;
CREATE POLICY "seller_messages_insert" ON public.seller_messages
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));
-- Vendedor marca como lida (trigger impede qualquer outra alteração).
DROP POLICY IF EXISTS "seller_messages_update" ON public.seller_messages;
CREATE POLICY "seller_messages_update" ON public.seller_messages
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND seller_id = (SELECT auth.uid()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND seller_id = (SELECT auth.uid()));

REVOKE ALL ON public.seller_messages FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.seller_messages TO authenticated;
GRANT ALL ON public.seller_messages TO service_role;

CREATE OR REPLACE FUNCTION private.seller_messages_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.seller_id AND p.organization_id = NEW.organization_id AND p.role = 'vendedor'
    ) THEN
      RAISE EXCEPTION 'Destinatário deve ser um vendedor desta organização';
    END IF;
    NEW.sender_id := COALESCE((SELECT auth.uid()), NEW.sender_id);
    NEW.created_at := now();
    NEW.read_at := NULL;
    RETURN NEW;
  END IF;

  IF (NEW.seller_id, NEW.sender_id, NEW.subject, NEW.body, NEW.created_at, NEW.organization_id)
     IS DISTINCT FROM (OLD.seller_id, OLD.sender_id, OLD.subject, OLD.body, OLD.created_at, OLD.organization_id) THEN
    RAISE EXCEPTION 'Mensagens não podem ser editadas';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seller_messages_guard ON public.seller_messages;
CREATE TRIGGER seller_messages_guard
  BEFORE INSERT OR UPDATE ON public.seller_messages
  FOR EACH ROW EXECUTE FUNCTION private.seller_messages_guard();

-- -----------------------------------------------------------------------------
-- 11. Auditoria geral nas tabelas sensíveis
-- -----------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['deal_installments', 'commissions', 'financial_entries', 'materials',
                           'lead_assignment_requests', 'seller_products']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS tag_audit ON public.%I', t);
    EXECUTE format('CREATE TRIGGER tag_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION private.tag_audit()', t);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 12. Arquivos privados (Storage)
--   tag-documents/{org}/deal/{deal_id}/…         contratos (intenção/definitivo)
--   tag-documents/{org}/installment/{id}/…       comprovantes de parcelas
--   tag-documents/{org}/finance/{uuid}/…         comprovantes de lançamentos
--   tag-materials/{org}/{material_id}/…          materiais de apoio
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('tag-documents', 'tag-documents', false, 10485760,
   ARRAY['application/pdf', 'image/jpeg', 'image/png', 'application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('tag-materials', 'tag-materials', false, 26214400,
   ARRAY['application/pdf', 'image/jpeg', 'image/png', 'application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-excel',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "tag_documents_select" ON storage.objects;
CREATE POLICY "tag_documents_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tag-documents'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND (
      ((storage.foldername(name))[2] = 'deal'
        AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id::text = (storage.foldername(name))[3]))
      OR ((storage.foldername(name))[2] = 'installment'
        AND EXISTS (SELECT 1 FROM public.deal_installments i WHERE i.id::text = (storage.foldername(name))[3]))
      OR ((storage.foldername(name))[2] = 'finance'
        AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria())))
    )
  );

DROP POLICY IF EXISTS "tag_documents_insert" ON storage.objects;
CREATE POLICY "tag_documents_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tag-documents'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND (
      ((storage.foldername(name))[2] = 'deal'
        AND EXISTS (
          SELECT 1 FROM public.deals d
          WHERE d.id::text = (storage.foldername(name))[3]
            AND ((SELECT private.is_gestor()) OR d.owner_id = (SELECT auth.uid()))
        ))
      OR ((storage.foldername(name))[2] = 'installment'
        AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
        AND EXISTS (SELECT 1 FROM public.deal_installments i WHERE i.id::text = (storage.foldername(name))[3]))
      OR ((storage.foldername(name))[2] = 'finance'
        AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria())))
    )
  );

DROP POLICY IF EXISTS "tag_documents_delete" ON storage.objects;
CREATE POLICY "tag_documents_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'tag-documents'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND (SELECT private.is_gestor())
  );

DROP POLICY IF EXISTS "tag_materials_select" ON storage.objects;
CREATE POLICY "tag_materials_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tag-materials'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND EXISTS (SELECT 1 FROM public.materials m WHERE m.id::text = (storage.foldername(name))[2])
  );

DROP POLICY IF EXISTS "tag_materials_write" ON storage.objects;
CREATE POLICY "tag_materials_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tag-materials'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND (SELECT private.is_gestor())
  );

DROP POLICY IF EXISTS "tag_materials_delete" ON storage.objects;
CREATE POLICY "tag_materials_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'tag-materials'
    AND (storage.foldername(name))[1] = (SELECT public.get_user_org_id())::text
    AND (SELECT private.is_gestor())
  );

-- Correção: anexos de negócios (bucket legado 'deal-files', caminho {deal_id}/…)
-- eram legíveis por qualquer usuário autenticado. Passam a seguir a
-- visibilidade da venda.
DROP POLICY IF EXISTS "deal_files_read" ON storage.objects;
CREATE POLICY "deal_files_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'deal-files'
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id::text = (storage.foldername(name))[1])
  );
DROP POLICY IF EXISTS "deal_files_upload" ON storage.objects;
CREATE POLICY "deal_files_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'deal-files'
    AND EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id::text = (storage.foldername(name))[1]
        AND ((SELECT private.is_gestor()) OR d.owner_id = (SELECT auth.uid()))
    )
  );
DROP POLICY IF EXISTS "deal_files_delete" ON storage.objects;
CREATE POLICY "deal_files_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'deal-files'
    AND EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id::text = (storage.foldername(name))[1]
        AND ((SELECT private.is_gestor()) OR d.owner_id = (SELECT auth.uid()))
    )
  );
