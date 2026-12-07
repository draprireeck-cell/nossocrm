-- =============================================================================
-- CRM TAG — Alertas automáticos (P11)
--
-- • tag_alert_settings: configuração por organização (somente gestor).
--   E-mail remetente fica em branco até o gestor preencher em Configurações.
-- • tag_notifications: alertas gerados por destinatário (sino + e-mail).
-- • private.tag_run_alerts(): motor idempotente (chave de deduplicação),
--   agendado a cada 15 min via pg_cron quando disponível.
--
-- Eventos: lead_direcionado, solicitacao_pendente, lead_parado,
-- atividade_vencida, parcela_a_vencer, parcela_vencida, comissao_gerada,
-- resumo_diario. Horários no fuso de São Paulo.
--
-- Idempotente: pode ser reaplicada sem efeitos colaterais.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Configuração
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tag_alert_settings (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT false,
  sender_email TEXT CHECK (sender_email IS NULL OR sender_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  sender_name TEXT NOT NULL DEFAULT 'CRM TAG Klinik' CHECK (char_length(sender_name) BETWEEN 1 AND 80),
  daily_hour SMALLINT NOT NULL DEFAULT 7 CHECK (daily_hour BETWEEN 0 AND 23),
  rules JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(rules) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.tag_alert_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tag_alert_settings_select" ON public.tag_alert_settings;
CREATE POLICY "tag_alert_settings_select" ON public.tag_alert_settings
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

DROP POLICY IF EXISTS "tag_alert_settings_insert" ON public.tag_alert_settings;
CREATE POLICY "tag_alert_settings_insert" ON public.tag_alert_settings
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

DROP POLICY IF EXISTS "tag_alert_settings_update" ON public.tag_alert_settings;
CREATE POLICY "tag_alert_settings_update" ON public.tag_alert_settings
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND (SELECT private.is_gestor()));

REVOKE ALL ON public.tag_alert_settings FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.tag_alert_settings TO authenticated;

CREATE OR REPLACE FUNCTION private.tag_alert_settings_stamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  NEW.sender_email := NULLIF(btrim(lower(NEW.sender_email)), '');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tag_alert_settings_stamp ON public.tag_alert_settings;
CREATE TRIGGER tag_alert_settings_stamp
  BEFORE INSERT OR UPDATE ON public.tag_alert_settings
  FOR EACH ROW EXECUTE FUNCTION private.tag_alert_settings_stamp();

DROP TRIGGER IF EXISTS tag_alert_settings_audit ON public.tag_alert_settings;
CREATE TRIGGER tag_alert_settings_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.tag_alert_settings
  FOR EACH ROW EXECUTE FUNCTION private.tag_audit();

-- Regras padrão (as gravadas pelo gestor sobrepõem chave a chave).
-- "to": perfis destinatários. "vendedor" = vendedor responsável pelo lead.
CREATE OR REPLACE FUNCTION private.tag_alert_defaults()
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT '{
    "lead_direcionado":     {"enabled": true, "to": ["vendedor"]},
    "solicitacao_pendente": {"enabled": true, "remind_hours": 24, "to": ["gestor"]},
    "lead_parado":          {"enabled": true, "days": 3, "escalate_days": 7, "to": ["vendedor"], "escalate_to": ["gestor"]},
    "atividade_vencida":    {"enabled": true, "to": ["vendedor"]},
    "parcela_a_vencer":     {"enabled": true, "days": 3, "to": ["gestor", "secretaria"]},
    "parcela_vencida":      {"enabled": true, "to": ["gestor", "secretaria"]},
    "comissao_gerada":      {"enabled": true, "to": ["vendedor", "gestor"]},
    "resumo_diario":        {"enabled": true, "to": ["gestor"]}
  }'::jsonb
$$;

-- -----------------------------------------------------------------------------
-- 2. Alertas gerados
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tag_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  alert_key TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('high', 'medium', 'low')),
  email_status TEXT NOT NULL DEFAULT 'nao_enviar'
    CHECK (email_status IN ('nao_enviar', 'pendente', 'enviado', 'erro')),
  email_attempts SMALLINT NOT NULL DEFAULT 0,
  email_error TEXT,
  emailed_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, recipient_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_tag_notifications_recipient
  ON public.tag_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tag_notifications_email_pending
  ON public.tag_notifications (organization_id, created_at) WHERE email_status = 'pendente';

ALTER TABLE public.tag_notifications ENABLE ROW LEVEL SECURITY;

-- Cada usuário vê somente os próprios alertas.
DROP POLICY IF EXISTS "tag_notifications_select" ON public.tag_notifications;
CREATE POLICY "tag_notifications_select" ON public.tag_notifications
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND recipient_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "tag_notifications_update" ON public.tag_notifications;
CREATE POLICY "tag_notifications_update" ON public.tag_notifications
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT public.get_user_org_id()) AND recipient_id = (SELECT auth.uid()))
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()) AND recipient_id = (SELECT auth.uid()));

REVOKE ALL ON public.tag_notifications FROM anon, authenticated;
GRANT SELECT ON public.tag_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.tag_notifications TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Motor
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.tag_alert_rule(p_rules JSONB, p_key TEXT)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(private.tag_alert_defaults() -> p_key, '{}'::jsonb)
         || CASE WHEN jsonb_typeof(p_rules -> p_key) = 'object' THEN p_rules -> p_key ELSE '{}'::jsonb END
$$;

-- Destinatários ativos por perfil; "vendedor" resolve para o responsável.
CREATE OR REPLACE FUNCTION private.tag_alert_recipients(p_org UUID, p_roles JSONB, p_owner UUID)
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT DISTINCT p.id
  FROM public.profiles p
  WHERE p.organization_id = p_org
    AND p.active
    AND (
      (p_roles ? 'gestor' AND p.role = 'admin')
      OR (p_roles ? 'secretaria' AND p.role = 'secretaria')
      OR (p_roles ? 'vendedor' AND p.id = p_owner)
    )
$$;

CREATE OR REPLACE FUNCTION private.tag_notify(
  p_org UUID,
  p_rule JSONB,
  p_roles_key TEXT,
  p_owner UUID,
  p_key TEXT,
  p_dedupe TEXT,
  p_title TEXT,
  p_message TEXT,
  p_link TEXT,
  p_severity TEXT,
  p_email BOOLEAN
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO public.tag_notifications
    (organization_id, recipient_id, alert_key, dedupe_key, title, message, link, severity, email_status)
  SELECT p_org, r, p_key, p_dedupe, p_title, p_message, p_link, p_severity,
         CASE WHEN p_email AND pr.email IS NOT NULL THEN 'pendente' ELSE 'nao_enviar' END
  FROM private.tag_alert_recipients(p_org, COALESCE(p_rule -> p_roles_key, '[]'::jsonb), p_owner) AS r
  JOIN public.profiles pr ON pr.id = r
  ON CONFLICT (organization_id, recipient_id, dedupe_key) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION private.tag_brl(p_value NUMERIC)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT 'R$ ' || translate(to_char(COALESCE(p_value, 0), 'FM999G999G999G990D00'), ',.', '.,')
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
          'A secretária sugeriu ' || COALESCE(r.seller_name, 'um vendedor') || ' para o lead ' || r.contact_name || '.',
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

    -- 3. Lead parado na mesma etapa (exceto Comissão)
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
          AND bs."order" < 5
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
REVOKE ALL ON FUNCTION private.tag_notify(UUID, JSONB, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.tag_alert_recipients(UUID, JSONB, UUID) FROM PUBLIC, anon, authenticated;

-- Wrapper público para o despachante de e-mails (service role) e para o gestor
-- disparar uma verificação manual em Configurações → Alertas.
CREATE OR REPLACE FUNCTION public.tag_run_alerts_now()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN private.tag_run_alerts(NULL);
  END IF;
  IF NOT COALESCE(private.is_gestor(), false) THEN
    RAISE EXCEPTION 'Somente o gestor pode executar os alertas' USING ERRCODE = '42501';
  END IF;
  RETURN private.tag_run_alerts(public.get_user_org_id());
END;
$$;

REVOKE ALL ON FUNCTION public.tag_run_alerts_now() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tag_run_alerts_now() TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Agendamento (pg_cron, quando disponível): a cada 15 minutos.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('tag-alerts', '*/15 * * * *', 'SELECT private.tag_run_alerts(NULL)');
  ELSE
    RAISE NOTICE 'pg_cron indisponível: agende private.tag_run_alerts() externamente';
  END IF;
END;
$$;
