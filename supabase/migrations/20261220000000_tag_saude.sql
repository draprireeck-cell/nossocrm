-- =============================================================================
-- CRM Tag Saúde — adaptação do CRM TAG (cotas) para a venda do Tag Saúde
--
-- Aplicar SOMENTE no banco do CRM Tag Saúde (projeto Supabase separado).
-- Não aplicar no banco do CRM de cotas: muda as regras da régua para 8 etapas.
--
--  1. Régua de 8 etapas: Oferta → Explicação → Documentos → Contrato →
--     Pagamento → Cadastro Tenex → Onboarding → NPS 7 dias.
--  2. Ficha do cliente na venda: PF/empresa, nº de vidas, forma de pagamento,
--     cadastro no Tenex, onboarding e NPS (o plano é o produto da venda e o
--     valor mensal é deals.value).
--  3. Produtos com público e unidade de cobrança; planos iniciais do Tag Saúde
--     (linha empresarial: Empresa, Empresa VIP, Empresa MO e Empresa VIP MO).
--  4. Metas mensais por vendedor (definidas pelo consultor, visíveis ao vendedor).
--  5. Operacional (role 'secretaria'): atualiza vendas para as etapas
--     administrativas e confirma pagamentos; sem acesso ao Financeiro.
--  6. Alerta de lead parado: 2 dias por etapa (escalona ao consultor em 4).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Colunas novas
-- -----------------------------------------------------------------------------
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS customer_type TEXT;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS lives INTEGER;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS tenex_registered_on DATE;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS onboarding_sent_on DATE;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS nps_score INTEGER;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS nps_comment TEXT;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS nps_recorded_on DATE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deals_tag_saude_check') THEN
    ALTER TABLE public.deals ADD CONSTRAINT deals_tag_saude_check CHECK (
      (customer_type IS NULL OR customer_type IN ('pf', 'empresa'))
      AND (lives IS NULL OR lives BETWEEN 1 AND 100000)
      AND (payment_method IS NULL OR payment_method IN ('pix', 'boleto', 'cartao', 'debito_automatico'))
      AND (nps_score IS NULL OR nps_score BETWEEN 0 AND 10)
      AND (nps_comment IS NULL OR length(nps_comment) <= 2000)
    );
  END IF;
END $$;

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'ambos';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS price_unit TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_tag_saude_check') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_tag_saude_check CHECK (
      audience IN ('pf', 'empresa', 'ambos') AND (price_unit IS NULL OR length(price_unit) <= 80)
    );
  END IF;
END $$;

ALTER TABLE public.seller_details ADD COLUMN IF NOT EXISTS monthly_goal_sales INTEGER;
ALTER TABLE public.seller_details ADD COLUMN IF NOT EXISTS monthly_goal_value NUMERIC(14, 2);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'seller_details_goal_check') THEN
    ALTER TABLE public.seller_details ADD CONSTRAINT seller_details_goal_check CHECK (
      (monthly_goal_sales IS NULL OR monthly_goal_sales >= 0)
      AND (monthly_goal_value IS NULL OR monthly_goal_value >= 0)
    );
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Planos iniciais (o consultor edita em Configurações → Produtos)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.ensure_tag_saude_products(p_org UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.products WHERE organization_id = p_org) THEN
    RETURN;
  END IF;
  INSERT INTO public.products (name, description, price, audience, price_unit, active, organization_id)
  VALUES
    ('TAG Essencial Individual', E'Consultas médicas\nExames diagnósticos\nDescontos em especialidades', 79.00, 'pf', 'por mês', true, p_org),
    ('TAG Essencial Familiar', E'Consultas médicas\nExames diagnósticos\nDescontos em especialidades', 109.00, 'pf', 'por mês, até 4 dependentes', true, p_org),
    ('TAG VIP Individual', E'Todos os benefícios do Essencial\nTelemedicina 24h\nAssistências e reembolso', 89.00, 'pf', 'por mês', true, p_org),
    ('TAG VIP Dependente', E'Todos os benefícios do Essencial\nTelemedicina 24h\nAssistências e reembolso', 69.00, 'pf', 'por dependente, por mês (adicional ao VIP Individual)', true, p_org),
    ('TAG Empresa', E'Atendimento médico\nExames diagnósticos\nDescontos em especialidades', 59.00, 'empresa', 'por colaborador, por mês', true, p_org),
    ('TAG Empresa VIP', E'Todos os benefícios do TAG Empresa\nTelemedicina 24h\nAssistências e reembolso', 89.00, 'empresa', 'por colaborador, por mês (valor inicial)', true, p_org),
    ('TAG Empresa MO (Medicina Ocupacional)', E'Gestão da saúde ocupacional da empresa\nExames admissionais, periódicos e demissionais\nProgramas e documentações (NRs)', 0, 'empresa', 'sob orçamento', true, p_org),
    ('TAG Empresa VIP MO', E'TAG Empresa VIP com Medicina Ocupacional\nProduto eventual; valor a definir', 0, 'empresa', 'sob orçamento', true, p_org);
END;
$$;
REVOKE ALL ON FUNCTION private.ensure_tag_saude_products(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.ensure_tag_saude_products(UUID) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Régua de 8 etapas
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
    VALUES ('regua-tag', 'Régua Tag Saúde', 'Régua de venda do Tag Saúde — 8 etapas fixas', 'SALES',
            NOT EXISTS (SELECT 1 FROM public.boards WHERE organization_id = p_org AND is_default AND deleted_at IS NULL),
            0, p_org)
    RETURNING id INTO v_board;
  END IF;

  -- Banco novo (quadro sem etapas): cria as 8 etapas.
  IF NOT EXISTS (SELECT 1 FROM public.board_stages WHERE board_id = v_board) THEN
    INSERT INTO public.board_stages (board_id, name, label, color, "order", organization_id)
    VALUES
      (v_board, 'Oferta',         'Oferta',         'bg-slate-500',   0, p_org),
      (v_board, 'Explicação',     'Explicação',     'bg-sky-500',     1, p_org),
      (v_board, 'Documentos',     'Documentos',     'bg-indigo-500',  2, p_org),
      (v_board, 'Contrato',       'Contrato',       'bg-violet-500',  3, p_org),
      (v_board, 'Pagamento',      'Pagamento',      'bg-amber-500',   4, p_org),
      (v_board, 'Cadastro Tenex', 'Cadastro Tenex', 'bg-teal-500',    5, p_org),
      (v_board, 'Onboarding',     'Onboarding',     'bg-emerald-500', 6, p_org),
      (v_board, 'NPS 7 dias',     'NPS 7 dias',     'bg-fuchsia-500', 7, p_org);
  END IF;

  PERFORM private.ensure_tag_saude_products(p_org);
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

-- -----------------------------------------------------------------------------
-- 4. Regras de avanço na régua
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
  v_checks BOOLEAN;
BEGIN
  -- Troca de vendedor somente até a etapa Contrato (posição 3).
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id AND OLD.owner_id IS NOT NULL
     AND NOT private.is_backend()
     AND (OLD.is_won OR COALESCE(v_old_order, 0) > 3) THEN
    RAISE EXCEPTION 'Troca de vendedor permitida somente até a etapa Contrato' USING ERRCODE = 'check_violation';
  END IF;

  v_checks := NEW.stage_id IS DISTINCT FROM OLD.stage_id
    OR NEW.intent_signed_on IS DISTINCT FROM OLD.intent_signed_on
    OR NEW.intent_document_path IS DISTINCT FROM OLD.intent_document_path
    OR NEW.contract_signed_on IS DISTINCT FROM OLD.contract_signed_on
    OR NEW.contract_document_path IS DISTINCT FROM OLD.contract_document_path
    OR NEW.tenex_registered_on IS DISTINCT FROM OLD.tenex_registered_on
    OR NEW.onboarding_sent_on IS DISTINCT FROM OLD.onboarding_sent_on
    OR (NEW.is_won AND NOT OLD.is_won);

  IF v_checks AND v_new_order IS NOT NULL THEN
    IF v_new_order >= 3 AND (NEW.intent_signed_on IS NULL OR NEW.intent_document_path IS NULL) THEN
      RAISE EXCEPTION 'Para a etapa Contrato, registre os documentos do cliente (data e arquivo)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_new_order >= 4 AND (NEW.contract_signed_on IS NULL OR NEW.contract_document_path IS NULL) THEN
      RAISE EXCEPTION 'Para a etapa Pagamento, registre o contrato assinado (data e documento)'
        USING ERRCODE = 'check_violation';
    END IF;
    IF v_new_order >= 5 AND NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
      SELECT COALESCE(SUM(i.paid_amount) FILTER (WHERE i.paid_on IS NOT NULL), 0)
      INTO v_paid
      FROM public.deal_installments i WHERE i.deal_id = NEW.id;
      IF v_paid <= 0 THEN
        RAISE EXCEPTION 'Para a etapa Cadastro Tenex, confirme o primeiro pagamento' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF v_new_order >= 6 AND NEW.tenex_registered_on IS NULL THEN
      RAISE EXCEPTION 'Para a etapa Onboarding, registre o cadastro do beneficiário no Tenex' USING ERRCODE = 'check_violation';
    END IF;
    IF v_new_order >= 7 AND NEW.onboarding_sent_on IS NULL THEN
      RAISE EXCEPTION 'Para a etapa NPS, registre o envio do onboarding' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW.nps_score IS DISTINCT FROM OLD.nps_score AND NEW.nps_score IS NOT NULL AND NEW.nps_recorded_on IS NULL THEN
    NEW.nps_recorded_on := private.today_sp();
  END IF;

  -- Venda concluída exige contrato assinado.
  IF NEW.is_won AND NOT OLD.is_won AND v_new_order IS NOT NULL AND NEW.contract_signed_on IS NULL THEN
    RAISE EXCEPTION 'Para concluir a venda, registre o contrato assinado' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Operacional atualiza vendas (etapas administrativas); vendedor e
--    produto continuam só com o consultor (trigger deals_guard).
-- -----------------------------------------------------------------------------
ALTER POLICY "deals_update" ON public.deals
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()) OR owner_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()) OR owner_id = (SELECT auth.uid()))
  );

-- Financeiro (receitas e despesas): somente o consultor.
ALTER POLICY "financial_entries_select" ON public.financial_entries
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));
ALTER POLICY "financial_entries_insert" ON public.financial_entries
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

-- -----------------------------------------------------------------------------
-- 6. Alertas: 2 dias por etapa; lead parado vale até Onboarding (antes do NPS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.tag_alert_defaults()
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT '{
    "lead_direcionado":     {"enabled": true, "to": ["vendedor"]},
    "solicitacao_pendente": {"enabled": true, "remind_hours": 24, "to": ["gestor"]},
    "lead_parado":          {"enabled": true, "days": 2, "escalate_days": 4, "to": ["vendedor"], "escalate_to": ["gestor"]},
    "atividade_vencida":    {"enabled": true, "to": ["vendedor"]},
    "parcela_a_vencer":     {"enabled": true, "days": 3, "to": ["gestor", "secretaria"]},
    "parcela_vencida":      {"enabled": true, "to": ["gestor", "secretaria"]},
    "comissao_gerada":      {"enabled": true, "to": ["vendedor", "gestor"]},
    "resumo_diario":        {"enabled": true, "to": ["gestor"]}
  }'::jsonb
$$;

CREATE OR REPLACE FUNCTION private.tag_run_alerts(p_org UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org RECORD;
  v_rules JSONB;
  v_rule JSONB;
  v_email BOOLEAN;
  v_hour SMALLINT;
  v_today DATE := private.today_sp();
  v_now_sp TIMESTAMP := now() AT TIME ZONE 'America/Sao_Paulo';
  v_daily BOOLEAN;
  v_total INTEGER := 0;
  r RECORD;
  v_n INTEGER;
  v_sum NUMERIC;
  v_msg TEXT;
BEGIN
  FOR v_org IN
    SELECT DISTINCT b.organization_id AS id, b.id AS board_id
    FROM public.boards b
    WHERE b.key = 'regua-tag' AND b.deleted_at IS NULL
      AND (p_org IS NULL OR b.organization_id = p_org)
  LOOP
    SELECT s.rules, s.email_enabled AND s.sender_email IS NOT NULL, s.daily_hour
      INTO v_rules, v_email, v_hour
    FROM public.tag_alert_settings s WHERE s.organization_id = v_org.id;
    v_rules := COALESCE(v_rules, '{}'::jsonb);
    v_email := COALESCE(v_email, false);
    v_hour := COALESCE(v_hour, 7);
    -- Alertas diários: uma vez por dia útil, a partir do horário configurado.
    v_daily := extract(isodow FROM v_now_sp) < 6 AND extract(hour FROM v_now_sp) >= v_hour;

    -- 1. Lead direcionado (últimas 48h, na hora)
    v_rule := private.tag_alert_rule(v_rules, 'lead_direcionado');
    IF (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT DISTINCT d.id AS deal_id, d.title, d.owner_id
        FROM public.deal_audit_log a
        JOIN public.deals d ON d.id = a.deal_id
        WHERE a.organization_id = v_org.id
          AND d.board_id = v_org.board_id
          AND d.deleted_at IS NULL
          AND d.owner_id IS NOT NULL
          AND a.changed_at > now() - interval '48 hours'
          AND (a.event = 'owner_changed' OR (a.event = 'created'))
          AND (a.event <> 'owner_changed' OR a.to_value = d.owner_id::text)
      LOOP
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', r.owner_id, 'lead_direcionado',
          'lead_direcionado:' || r.deal_id || ':' || r.owner_id,
          'Novo lead direcionado',
          'O lead ' || r.title || ' foi direcionado para você.',
          '/painel', 'medium', v_email);
      END LOOP;
    END IF;

    -- 2. Solicitação de direcionamento pendente (na hora + lembrete)
    v_rule := private.tag_alert_rule(v_rules, 'solicitacao_pendente');
    IF (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT q.id, q.requested_at, c.name AS contact_name, p.name AS seller_name
        FROM public.lead_assignment_requests q
        JOIN public.contacts c ON c.id = q.contact_id
        LEFT JOIN public.profiles p ON p.id = q.suggested_owner_id
        WHERE q.organization_id = v_org.id AND q.status = 'pendente'
      LOOP
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', NULL, 'solicitacao_pendente',
          'solicitacao:' || r.id,
          'Direcionamento aguardando aprovação',
          'O operacional sugeriu ' || COALESCE(r.seller_name, 'um vendedor') || ' para o lead ' || r.contact_name || '.',
          '/contacts', 'medium', v_email);
        IF r.requested_at < now() - make_interval(hours => COALESCE((v_rule ->> 'remind_hours')::int, 24)) THEN
          v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', NULL, 'solicitacao_pendente',
            'solicitacao_lembrete:' || r.id,
            'Lembrete: direcionamento pendente',
            'A sugestão para o lead ' || r.contact_name || ' ainda aguarda sua decisão.',
            '/contacts', 'high', v_email);
        END IF;
      END LOOP;
    END IF;

    -- 3. Lead parado na mesma etapa (exceto NPS)
    v_rule := private.tag_alert_rule(v_rules, 'lead_parado');
    IF (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT d.id, d.title, d.owner_id, d.stage_id, bs.name AS stage_name, x.since,
               (v_today - (x.since AT TIME ZONE 'America/Sao_Paulo')::date) AS days
        FROM public.deals d
        JOIN public.board_stages bs ON bs.id = d.stage_id
        CROSS JOIN LATERAL (
          SELECT COALESCE(
            (SELECT max(a.changed_at) FROM public.deal_audit_log a
              WHERE a.deal_id = d.id AND a.event IN ('stage_changed', 'reopened')),
            d.created_at) AS since
        ) x
        WHERE d.organization_id = v_org.id
          AND d.board_id = v_org.board_id
          AND d.deleted_at IS NULL AND NOT d.is_won AND NOT d.is_lost
          AND bs."order" < 7
      LOOP
        IF r.days >= COALESCE((v_rule ->> 'days')::int, 3) THEN
          v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', r.owner_id, 'lead_parado',
            'lead_parado:' || r.id || ':' || r.stage_id || ':' || extract(epoch FROM r.since)::bigint,
            'Lead parado há ' || r.days || ' dias',
            r.title || ' está na etapa ' || r.stage_name || ' sem avanço desde ' || to_char(r.since AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') || '.',
            '/boards', 'medium', v_email);
        END IF;
        IF r.days >= COALESCE((v_rule ->> 'escalate_days')::int, 7) THEN
          v_total := v_total + private.tag_notify(v_org.id, v_rule, 'escalate_to', r.owner_id, 'lead_parado',
            'lead_parado_escalado:' || r.id || ':' || r.stage_id || ':' || extract(epoch FROM r.since)::bigint,
            'Lead parado há ' || r.days || ' dias (escalonado)',
            r.title || ' está na etapa ' || r.stage_name || ' sem avanço desde ' || to_char(r.since AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') || '.',
            '/boards', 'high', v_email);
        END IF;
      END LOOP;
    END IF;

    -- 4. Atividades vencidas (diário, agrupado por responsável)
    v_rule := private.tag_alert_rule(v_rules, 'atividade_vencida');
    IF v_daily AND (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT a.owner_id, count(*) AS n
        FROM public.activities a
        WHERE a.organization_id = v_org.id
          AND a.deleted_at IS NULL AND NOT COALESCE(a.completed, false)
          AND a.owner_id IS NOT NULL
          AND (a.date AT TIME ZONE 'America/Sao_Paulo')::date < v_today
        GROUP BY a.owner_id
      LOOP
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', r.owner_id, 'atividade_vencida',
          'atividade_vencida:' || r.owner_id || ':' || v_today,
          CASE WHEN r.n = 1 THEN '1 atividade vencida' ELSE r.n || ' atividades vencidas' END,
          'Você tem ' || r.n || CASE WHEN r.n = 1 THEN ' atividade vencida' ELSE ' atividades vencidas' END || ' na régua.',
          '/activities', 'medium', v_email);
      END LOOP;
    END IF;

    -- 5. Parcela a vencer (uma vez por parcela)
    v_rule := private.tag_alert_rule(v_rules, 'parcela_a_vencer');
    IF (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT i.id, i.number, i.amount, i.due_date, d.title, d.owner_id
        FROM public.deal_installments i
        JOIN public.deals d ON d.id = i.deal_id
        WHERE i.organization_id = v_org.id AND i.paid_on IS NULL
          AND i.due_date BETWEEN v_today AND v_today + COALESCE((v_rule ->> 'days')::int, 3)
      LOOP
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', r.owner_id, 'parcela_a_vencer',
          'parcela_a_vencer:' || r.id || ':' || r.due_date,
          'Parcela vence em ' || to_char(r.due_date, 'DD/MM/YYYY'),
          'Parcela ' || r.number || ' de ' || r.title || ' (' || private.tag_brl(r.amount) || ') vence em ' || to_char(r.due_date, 'DD/MM/YYYY') || '.',
          '/financeiro', 'medium', v_email);
      END LOOP;
    END IF;

    -- 6. Parcelas vencidas (diário, agrupado)
    v_rule := private.tag_alert_rule(v_rules, 'parcela_vencida');
    IF v_daily AND (v_rule ->> 'enabled')::boolean THEN
      SELECT count(*), sum(i.amount) INTO v_n, v_sum
      FROM public.deal_installments i
      WHERE i.organization_id = v_org.id AND i.paid_on IS NULL AND i.due_date < v_today;
      IF v_n > 0 THEN
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', NULL, 'parcela_vencida',
          'parcela_vencida:' || v_today,
          CASE WHEN v_n = 1 THEN '1 parcela vencida' ELSE v_n || ' parcelas vencidas' END,
          v_n || CASE WHEN v_n = 1 THEN ' parcela vencida sem pagamento, ' ELSE ' parcelas vencidas sem pagamento, ' END
            || 'somando ' || private.tag_brl(v_sum) || '.',
          '/financeiro', 'high', v_email);
      END IF;
    END IF;

    -- 7. Comissão gerada (últimas 48h, na hora)
    v_rule := private.tag_alert_rule(v_rules, 'comissao_gerada');
    IF (v_rule ->> 'enabled')::boolean THEN
      FOR r IN
        SELECT c.id, c.amount, c.seller_id, d.title, p.name AS seller_name
        FROM public.commissions c
        JOIN public.deals d ON d.id = c.deal_id
        LEFT JOIN public.profiles p ON p.id = c.seller_id
        WHERE c.organization_id = v_org.id AND c.generated_at > now() - interval '48 hours'
      LOOP
        v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', r.seller_id, 'comissao_gerada',
          'comissao_gerada:' || r.id,
          'Comissão gerada: ' || private.tag_brl(r.amount),
          'Comissão de ' || COALESCE(r.seller_name, 'vendedor') || ' sobre parcela recebida de ' || r.title || '.',
          '/painel', 'low', v_email);
      END LOOP;
    END IF;

    -- 8. Resumo do dia (gestor)
    v_rule := private.tag_alert_rule(v_rules, 'resumo_diario');
    IF v_daily AND (v_rule ->> 'enabled')::boolean THEN
      SELECT
        'Solicitações pendentes: ' || (SELECT count(*) FROM public.lead_assignment_requests q
            WHERE q.organization_id = v_org.id AND q.status = 'pendente')
        || ' · Atividades vencidas: ' || (SELECT count(*) FROM public.activities a
            WHERE a.organization_id = v_org.id AND a.deleted_at IS NULL AND NOT COALESCE(a.completed, false)
              AND (a.date AT TIME ZONE 'America/Sao_Paulo')::date < v_today)
        || ' · Parcelas vencidas: ' || (SELECT count(*) FROM public.deal_installments i
            WHERE i.organization_id = v_org.id AND i.paid_on IS NULL AND i.due_date < v_today)
        || ' · Recebido ontem: ' || private.tag_brl((SELECT sum(COALESCE(i.paid_amount, i.amount)) FROM public.deal_installments i
            WHERE i.organization_id = v_org.id AND i.paid_on = v_today - 1))
        || ' · Comissões pendentes: ' || private.tag_brl((SELECT sum(c.amount) FROM public.commissions c
            WHERE c.organization_id = v_org.id AND c.status = 'pendente'))
      INTO v_msg;
      v_total := v_total + private.tag_notify(v_org.id, v_rule, 'to', NULL, 'resumo_diario',
        'resumo_diario:' || v_today,
        'Resumo do dia ' || to_char(v_today, 'DD/MM/YYYY'),
        v_msg, '/dashboard', 'low', v_email);
    END IF;
  END LOOP;

  RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION private.tag_run_alerts(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.tag_run_alerts(UUID) TO service_role;
