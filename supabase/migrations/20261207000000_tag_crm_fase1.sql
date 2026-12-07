-- =============================================================================
-- CRM TAG — Fase 1
--
-- Perfis (gestor = 'admin', 'secretaria', 'vendedor'), login somente para
-- usuários pré-cadastrados, limite de 10 vendedores ativos, produtos por
-- vendedor, uma venda por comprador, régua de 6 etapas, histórico de
-- auditoria da régua e motivo obrigatório na perda.
--
-- Regras comerciais pendentes (P1–P12 do documento de requisitos) NÃO são
-- presumidas aqui. Em particular: comissões (P5), metas (P6), financeiro (P12)
-- e regra de troca de vendedor (P1) ficam para a Fase 2. Nesta fase somente o
-- gestor pode alterar vendedor/produto de um lead, e toda alteração é auditada.
--
-- Idempotente: pode ser reaplicada sem efeitos colaterais.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Schema privado para helpers de autorização (não exposto na Data API)
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Perfis: papéis, ativação e proteção contra auto-promoção
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.profiles ALTER COLUMN role SET DEFAULT 'vendedor';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_check') THEN
    -- NOT VALID: não bloqueia a migração se existirem dados legados fora do padrão.
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('admin', 'secretaria', 'vendedor', 'user')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organization_invites_role_check') THEN
    ALTER TABLE public.organization_invites
      ADD CONSTRAINT organization_invites_role_check
      CHECK (role IN ('admin', 'secretaria', 'vendedor')) NOT VALID;
  END IF;
END $$;

-- Papel efetivo do usuário logado. Usuário inativo ou sem perfil => NULL
-- (todas as políticas por papel falham).
CREATE OR REPLACE FUNCTION private.current_role_name()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = (SELECT auth.uid())
    AND p.active
$$;

CREATE OR REPLACE FUNCTION private.is_gestor()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(private.current_role_name() = 'admin', false)
$$;

-- Contexto de backend (service role / migrations / triggers do Auth): sem auth.uid().
CREATE OR REPLACE FUNCTION private.is_backend()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NULL
$$;

REVOKE ALL ON FUNCTION private.current_role_name() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_gestor() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_backend() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.current_role_name() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_gestor() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_backend() TO authenticated, service_role;

-- get_user_org_id(): passa a negar acesso a usuários desativados.
-- (Perde o "fast path" do JWT, mas é avaliada uma vez por statement.)
CREATE OR REPLACE FUNCTION public.get_user_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.organization_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.active
$$;

-- Perfis visíveis somente dentro da própria organização (antes: USING true).
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR organization_id = (SELECT public.get_user_org_id()));

-- Usuário edita o próprio perfil; gestor edita perfis da organização.
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    OR (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  );

-- Bloqueia auto-promoção: role/organization_id/active só mudam pelo gestor ou backend.
CREATE OR REPLACE FUNCTION private.profiles_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF private.is_backend() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.active IS DISTINCT FROM OLD.active THEN
    IF NOT private.is_gestor() THEN
      RAISE EXCEPTION 'Somente o gestor pode alterar perfil, organização ou status de usuários'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Não é permitido mover usuários entre organizações' USING ERRCODE = '42501';
    END IF;
    IF NEW.id = (SELECT auth.uid()) AND (NEW.role <> 'admin' OR NOT NEW.active) THEN
      RAISE EXCEPTION 'O gestor não pode remover o próprio acesso de gestor' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard ON public.profiles;
CREATE TRIGGER profiles_guard
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.profiles_guard();

-- Limite de 10 vendedores ativos por organização.
CREATE OR REPLACE FUNCTION private.enforce_seller_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count INT;
BEGIN
  IF NEW.role = 'vendedor' AND NEW.active
     AND (TG_OP = 'INSERT' OR OLD.role IS DISTINCT FROM 'vendedor' OR NOT OLD.active) THEN
    PERFORM pg_advisory_xact_lock(hashtext('tag_seller_limit:' || NEW.organization_id::text));
    SELECT count(*) INTO v_count
    FROM public.profiles
    WHERE organization_id = NEW.organization_id
      AND role = 'vendedor'
      AND active
      AND id <> NEW.id;
    IF v_count >= 10 THEN
      RAISE EXCEPTION 'Limite de 10 vendedores ativos atingido' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_seller_limit ON public.profiles;
CREATE TRIGGER profiles_seller_limit
  BEFORE INSERT OR UPDATE OF role, active ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.enforce_seller_limit();

-- -----------------------------------------------------------------------------
-- 2. Login somente para usuários pré-cadastrados
--
-- Antes: qualquer signup (inclusive OAuth) caía na organização única e o papel
-- vinha de raw_user_meta_data (editável pelo próprio usuário).
-- Agora: organização/papel vêm de raw_app_meta_data (só o backend define) ou de
-- um convite pendente para o mesmo e-mail. Sem isso, o cadastro é recusado.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_role text;
  v_invite_id uuid;
BEGIN
  v_org_id := NULLIF(new.raw_app_meta_data->>'organization_id', '')::uuid;
  v_role := NULLIF(new.raw_app_meta_data->>'role', '');

  IF v_org_id IS NULL THEN
    SELECT i.id, i.organization_id, i.role
      INTO v_invite_id, v_org_id, v_role
    FROM public.organization_invites i
    WHERE i.email IS NOT NULL
      AND lower(i.email) = lower(new.email)
      AND i.used_at IS NULL
      AND (i.expires_at IS NULL OR i.expires_at > now())
    ORDER BY i.created_at DESC
    LIMIT 1;
  END IF;

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Acesso não autorizado: este e-mail não foi cadastrado pelo gestor'
      USING ERRCODE = '42501';
  END IF;

  IF v_role IS NULL OR v_role NOT IN ('admin', 'secretaria', 'vendedor') THEN
    v_role := 'vendedor';
  END IF;

  INSERT INTO public.profiles (id, email, name, avatar, role, organization_id)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    v_role,
    v_org_id
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (new.id)
  ON CONFLICT (user_id) DO NOTHING;

  IF v_invite_id IS NOT NULL THEN
    UPDATE public.organization_invites SET used_at = now() WHERE id = v_invite_id;
  END IF;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Convites (contêm token) visíveis somente ao gestor.
DROP POLICY IF EXISTS "organization_invites_select" ON public.organization_invites;
CREATE POLICY "organization_invites_select" ON public.organization_invites
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- -----------------------------------------------------------------------------
-- 3. Leads (contacts): campos do CRM TAG
-- -----------------------------------------------------------------------------
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS specialty TEXT;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS instagram TEXT;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS website TEXT;
-- P3 pendente: CRM/CFM e UF ficam opcionais até decisão.
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_number TEXT;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS crm_uf TEXT;

CREATE INDEX IF NOT EXISTS idx_contacts_org_owner ON public.contacts (organization_id, owner_id);
CREATE INDEX IF NOT EXISTS idx_contacts_org_specialty ON public.contacts (organization_id, specialty);

-- -----------------------------------------------------------------------------
-- 4. Produtos por vendedor
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seller_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (seller_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_seller_products_org ON public.seller_products (organization_id);
CREATE INDEX IF NOT EXISTS idx_seller_products_product ON public.seller_products (product_id);

ALTER TABLE public.seller_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "seller_products_select" ON public.seller_products;
CREATE POLICY "seller_products_select" ON public.seller_products
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR seller_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "seller_products_write" ON public.seller_products;
CREATE POLICY "seller_products_write" ON public.seller_products
  FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.seller_products TO authenticated;
GRANT ALL ON public.seller_products TO service_role;

-- Vendedor e produto precisam ser da mesma organização.
CREATE OR REPLACE FUNCTION private.seller_products_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.seller_id AND p.organization_id = NEW.organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.products pr
    WHERE pr.id = NEW.product_id AND pr.organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'Vendedor e produto devem pertencer à mesma organização';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seller_products_check ON public.seller_products;
CREATE TRIGGER seller_products_check
  BEFORE INSERT OR UPDATE ON public.seller_products
  FOR EACH ROW EXECUTE FUNCTION private.seller_products_check();

-- Produtos: gestor vê todos; vendedor vê apenas os liberados; secretária não vê
-- (não deve visualizar valores de venda). Escrita somente pelo gestor.
DROP POLICY IF EXISTS "products_org_isolate" ON public.products;
DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR EXISTS (
        SELECT 1 FROM public.seller_products sp
        WHERE sp.product_id = products.id AND sp.seller_id = (SELECT auth.uid())
      )
    )
  );
DROP POLICY IF EXISTS "products_write" ON public.products;
CREATE POLICY "products_write" ON public.products
  FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- -----------------------------------------------------------------------------
-- 5. Negócios (deals = venda de um lead): produto, regras e auditoria
-- -----------------------------------------------------------------------------
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public.products(id);
CREATE INDEX IF NOT EXISTS idx_deals_product_id ON public.deals (product_id);
CREATE INDEX IF NOT EXISTS idx_deals_org_owner ON public.deals (organization_id, owner_id);
CREATE INDEX IF NOT EXISTS idx_deals_contact_id ON public.deals (contact_id);

-- Uma venda por comprador: no máximo um negócio ativo (não excluído e não
-- perdido) por contato. Também impede duas vendas concluídas.
CREATE OR REPLACE FUNCTION private.deals_one_sale_per_buyer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.contact_id IS NULL OR NEW.deleted_at IS NOT NULL OR NEW.is_lost THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('tag_one_sale:' || NEW.contact_id::text));
  IF EXISTS (
    SELECT 1 FROM public.deals d
    WHERE d.contact_id = NEW.contact_id
      AND d.id <> NEW.id
      AND d.deleted_at IS NULL
      AND NOT d.is_lost
  ) THEN
    RAISE EXCEPTION 'Este comprador já possui uma venda ativa. Não é permitido registrar duas vendas para o mesmo comprador.'
      USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deals_one_sale_per_buyer ON public.deals;
CREATE TRIGGER deals_one_sale_per_buyer
  BEFORE INSERT OR UPDATE OF contact_id, is_lost, deleted_at ON public.deals
  FOR EACH ROW EXECUTE FUNCTION private.deals_one_sale_per_buyer();

-- Regras de negócio na escrita de deals:
--  * somente o gestor define/altera vendedor (owner_id) e produto (product_id);
--  * o vendedor precisa estar ativo e ter o produto liberado;
--  * perda exige motivo;
--  * mantém last_stage_change_date.
CREATE OR REPLACE FUNCTION private.deals_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_role TEXT;
  v_owner_active BOOLEAN;
BEGIN
  IF NOT private.is_backend() AND NOT private.is_gestor() THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Somente o gestor pode criar e direcionar leads' USING ERRCODE = '42501';
    END IF;
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
      RAISE EXCEPTION 'Somente o gestor pode alterar o vendedor ou o produto de um lead' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.owner_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.product_id IS DISTINCT FROM OLD.product_id) THEN
    SELECT p.role, p.active INTO v_owner_role, v_owner_active
    FROM public.profiles p
    WHERE p.id = NEW.owner_id AND p.organization_id = NEW.organization_id;

    IF v_owner_role IS NULL THEN
      RAISE EXCEPTION 'Vendedor não encontrado nesta organização';
    END IF;
    IF NOT v_owner_active THEN
      RAISE EXCEPTION 'Vendedor inativo não pode receber leads';
    END IF;
    IF v_owner_role = 'secretaria' THEN
      RAISE EXCEPTION 'Leads só podem ser direcionados a vendedores ou ao gestor';
    END IF;
    IF v_owner_role = 'vendedor' AND NEW.product_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.seller_products sp
      WHERE sp.seller_id = NEW.owner_id AND sp.product_id = NEW.product_id
    ) THEN
      RAISE EXCEPTION 'Este produto não está liberado para o vendedor escolhido';
    END IF;
  END IF;

  IF NEW.is_lost AND (TG_OP = 'INSERT' OR NOT OLD.is_lost)
     AND COALESCE(btrim(NEW.loss_reason), '') = '' THEN
    RAISE EXCEPTION 'Informe o motivo da perda do lead' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    NEW.last_stage_change_date := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deals_guard ON public.deals;
CREATE TRIGGER deals_guard
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION private.deals_guard();

-- Histórico de auditoria (somente inserção via trigger; ninguém edita/apaga).
CREATE TABLE IF NOT EXISTS public.deal_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK (event IN ('created', 'stage_changed', 'owner_changed', 'product_changed', 'lost', 'won', 'reopened', 'deleted')),
  from_value TEXT,
  to_value TEXT,
  from_label TEXT,
  to_label TEXT,
  reason TEXT,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deal_audit_log_deal ON public.deal_audit_log (deal_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_deal_audit_log_org ON public.deal_audit_log (organization_id, changed_at DESC);

ALTER TABLE public.deal_audit_log ENABLE ROW LEVEL SECURITY;

-- Herda a visibilidade de deals (RLS de deals se aplica dentro do EXISTS).
DROP POLICY IF EXISTS "deal_audit_log_select" ON public.deal_audit_log;
CREATE POLICY "deal_audit_log_select" ON public.deal_audit_log
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_audit_log.deal_id)
  );

REVOKE INSERT, UPDATE, DELETE ON public.deal_audit_log FROM authenticated, anon;
GRANT SELECT ON public.deal_audit_log TO authenticated;
GRANT ALL ON public.deal_audit_log TO service_role;

CREATE OR REPLACE FUNCTION private.deals_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_from TEXT;
  v_to TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_to FROM public.board_stages WHERE id = NEW.stage_id;
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, to_value, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'created', NEW.stage_id::text, v_to, v_uid);
    RETURN NEW;
  END IF;

  IF NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT name INTO v_from FROM public.board_stages WHERE id = OLD.stage_id;
    SELECT name INTO v_to FROM public.board_stages WHERE id = NEW.stage_id;
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_value, to_value, from_label, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'stage_changed', OLD.stage_id::text, NEW.stage_id::text, v_from, v_to, v_uid);
  END IF;

  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    SELECT name INTO v_from FROM public.profiles WHERE id = OLD.owner_id;
    SELECT name INTO v_to FROM public.profiles WHERE id = NEW.owner_id;
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_value, to_value, from_label, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'owner_changed', OLD.owner_id::text, NEW.owner_id::text, v_from, v_to, v_uid);
  END IF;

  IF NEW.product_id IS DISTINCT FROM OLD.product_id THEN
    SELECT name INTO v_from FROM public.products WHERE id = OLD.product_id;
    SELECT name INTO v_to FROM public.products WHERE id = NEW.product_id;
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, from_value, to_value, from_label, to_label, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'product_changed', OLD.product_id::text, NEW.product_id::text, v_from, v_to, v_uid);
  END IF;

  IF NEW.is_lost AND NOT OLD.is_lost THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, reason, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'lost', NEW.loss_reason, v_uid);
  ELSIF NEW.is_won AND NOT OLD.is_won THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'won', v_uid);
  ELSIF (OLD.is_lost OR OLD.is_won) AND NOT NEW.is_lost AND NOT NEW.is_won THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'reopened', v_uid);
  END IF;

  IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
    INSERT INTO public.deal_audit_log (organization_id, deal_id, event, changed_by)
    VALUES (NEW.organization_id, NEW.id, 'deleted', v_uid);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deals_audit ON public.deals;
CREATE TRIGGER deals_audit
  AFTER INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION private.deals_audit();

-- -----------------------------------------------------------------------------
-- 6. RLS por papel nas tabelas comerciais
-- -----------------------------------------------------------------------------

-- DEALS: gestor vê tudo; vendedor só os seus; secretária não vê (valores).
DROP POLICY IF EXISTS "deals_org_isolate" ON public.deals;
DROP POLICY IF EXISTS "deals_select" ON public.deals;
DROP POLICY IF EXISTS "deals_insert" ON public.deals;
DROP POLICY IF EXISTS "deals_update" ON public.deals;
DROP POLICY IF EXISTS "deals_delete" ON public.deals;

CREATE POLICY "deals_select" ON public.deals
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY "deals_insert" ON public.deals
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));
CREATE POLICY "deals_update" ON public.deals
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR owner_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR owner_id = (SELECT auth.uid()))
  );
CREATE POLICY "deals_delete" ON public.deals
  FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- DEAL_ITEMS / DEAL_ACTIVITIES: herdam a visibilidade de deals.
DROP POLICY IF EXISTS "deal_items_org_isolate" ON public.deal_items;
CREATE POLICY "deal_items_org_isolate" ON public.deal_items
  FOR ALL TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_items.deal_id)
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_items.deal_id)
  );

DROP POLICY IF EXISTS "deal_activities_org_select" ON public.deal_activities;
DROP POLICY IF EXISTS "Users can view own org deal activities" ON public.deal_activities;
DROP POLICY IF EXISTS "Org members view hitl_alerts" ON public.deal_activities;
CREATE POLICY "deal_activities_org_select" ON public.deal_activities
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_activities.deal_id)
  );
DROP POLICY IF EXISTS "deal_activities_org_insert" ON public.deal_activities;
DROP POLICY IF EXISTS "Users can insert own org deal activities" ON public.deal_activities;
CREATE POLICY "deal_activities_org_insert" ON public.deal_activities
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_activities.deal_id)
  );

-- CONTACTS (leads): gestor e secretária veem todos; vendedor vê os leads
-- direcionados a ele (owner do contato ou de um negócio do contato).
DROP POLICY IF EXISTS "contacts_org_isolate" ON public.contacts;
DROP POLICY IF EXISTS "contacts_select" ON public.contacts;
DROP POLICY IF EXISTS "contacts_insert" ON public.contacts;
DROP POLICY IF EXISTS "contacts_update" ON public.contacts;
DROP POLICY IF EXISTS "contacts_delete" ON public.contacts;

CREATE POLICY "contacts_select" ON public.contacts
  FOR SELECT TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.current_role_name()) IN ('admin', 'secretaria')
      OR owner_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.deals d
        WHERE d.contact_id = contacts.id AND d.owner_id = (SELECT auth.uid()) AND d.deleted_at IS NULL
      )
    )
  );
CREATE POLICY "contacts_insert" ON public.contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.current_role_name()) IN ('admin', 'secretaria')
  );
CREATE POLICY "contacts_update" ON public.contacts
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.current_role_name()) IN ('admin', 'secretaria')
      OR owner_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.deals d
        WHERE d.contact_id = contacts.id AND d.owner_id = (SELECT auth.uid()) AND d.deleted_at IS NULL
      )
    )
  )
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()));
CREATE POLICY "contacts_delete" ON public.contacts
  FOR DELETE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- Responsável pelo contato: só o gestor define. Cadastro pela secretária
-- nasce sem responsável (aguardando direcionamento).
CREATE OR REPLACE FUNCTION private.contacts_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF private.is_backend() OR private.is_gestor() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.owner_id := NULL;
  ELSIF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Somente o gestor pode direcionar leads' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS contacts_guard ON public.contacts;
CREATE TRIGGER contacts_guard
  BEFORE INSERT OR UPDATE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION private.contacts_guard();

-- ACTIVITIES: gestor vê tudo; demais veem as próprias ou de negócios visíveis.
DROP POLICY IF EXISTS "activities_org_isolate" ON public.activities;
CREATE POLICY "activities_org_isolate" ON public.activities
  FOR ALL TO authenticated
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR owner_id = (SELECT auth.uid())
      OR (deal_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = activities.deal_id))
    )
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (
      (SELECT private.is_gestor())
      OR owner_id = (SELECT auth.uid())
      OR (deal_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = activities.deal_id))
    )
  );

-- BOARDS / BOARD_STAGES (régua): todos da organização leem; só o gestor altera.
DROP POLICY IF EXISTS "boards_org_isolate" ON public.boards;
DROP POLICY IF EXISTS "boards_select" ON public.boards;
DROP POLICY IF EXISTS "boards_write" ON public.boards;
CREATE POLICY "boards_select" ON public.boards
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()));
CREATE POLICY "boards_write" ON public.boards
  FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

DROP POLICY IF EXISTS "board_stages_org_isolate" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_select" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_write" ON public.board_stages;
CREATE POLICY "board_stages_select" ON public.board_stages
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()));
CREATE POLICY "board_stages_write" ON public.board_stages
  FOR ALL TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- -----------------------------------------------------------------------------
-- 7. Régua TAG (6 etapas fixas) para cada organização
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.ensure_regua_tag(p_org UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_board UUID;
BEGIN
  SELECT id INTO v_board FROM public.boards
  WHERE organization_id = p_org AND key = 'regua-tag' AND deleted_at IS NULL;

  IF v_board IS NULL THEN
    INSERT INTO public.boards (key, name, description, type, is_default, position, organization_id)
    VALUES ('regua-tag', 'Régua Comercial', 'Régua de venda de cotas TAG Klinik — 6 etapas fixas', 'SALES',
            NOT EXISTS (SELECT 1 FROM public.boards WHERE organization_id = p_org AND is_default AND deleted_at IS NULL),
            0, p_org)
    RETURNING id INTO v_board;

    INSERT INTO public.board_stages (board_id, name, label, color, "order", organization_id)
    VALUES
      (v_board, 'Contato',    'Contato',    'bg-slate-500',   0, p_org),
      (v_board, 'Reunião',    'Reunião',    'bg-sky-500',     1, p_org),
      (v_board, 'Proposta',   'Proposta',   'bg-indigo-500',  2, p_org),
      (v_board, 'Fechamento', 'Fechamento', 'bg-amber-500',   3, p_org),
      (v_board, 'Pagamento',  'Pagamento',  'bg-emerald-500', 4, p_org),
      (v_board, 'Comissão',   'Comissão',   'bg-rose-400',    5, p_org);
  END IF;

  RETURN v_board;
END;
$$;

REVOKE ALL ON FUNCTION private.ensure_regua_tag(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.ensure_regua_tag(UUID) TO service_role;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.organizations WHERE deleted_at IS NULL LOOP
    PERFORM private.ensure_regua_tag(r.id);
  END LOOP;
END $$;

-- Novas organizações recebem a régua automaticamente.
CREATE OR REPLACE FUNCTION private.on_org_created_regua()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.ensure_regua_tag(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_org_created_regua ON public.organizations;
CREATE TRIGGER on_org_created_regua
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION private.on_org_created_regua();
