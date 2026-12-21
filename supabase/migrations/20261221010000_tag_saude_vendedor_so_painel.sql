-- Tag Saúde (20/12/2026): o vendedor não lança no CRM. Quem lança é o
-- operacional (Fran) ou o consultor. O vendedor só usa o próprio painel,
-- onde registra como está a conversa com cada cliente.
-- Idempotente (ALTER POLICY / IF NOT EXISTS).

-- Vendas: só consultor e operacional alteram.
ALTER POLICY "deals_update" ON public.deals
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  )
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND ((SELECT private.is_gestor()) OR (SELECT private.is_secretaria()))
  );

-- Leads: só consultor e operacional alteram a ficha.
ALTER POLICY "contacts_update" ON public.contacts
  USING (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.current_role_name()) IN ('admin', 'secretaria')
  )
  WITH CHECK (organization_id = (SELECT public.get_user_org_id()));

-- Atividades das vendas: lançadas por consultor e operacional.
ALTER POLICY "deal_activities_org_insert" ON public.deal_activities
  WITH CHECK (
    organization_id = (SELECT public.get_user_org_id())
    AND (SELECT private.current_role_name()) IN ('admin', 'secretaria')
    AND EXISTS (SELECT 1 FROM public.deals d WHERE d.id = deal_activities.deal_id)
  );

-- Conversa com o cliente: registro do vendedor no próprio painel.
CREATE TABLE IF NOT EXISTS public.tag_lead_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  author_id uuid NOT NULL REFERENCES public.profiles(id) DEFAULT auth.uid(),
  status text NOT NULL CHECK (status IN ('sem_resposta', 'conversando', 'interessado', 'pediu_proposta', 'nao_quer', 'numero_errado')),
  note text NULL CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tag_lead_conversations_contact ON public.tag_lead_conversations(contact_id, created_at DESC);

ALTER TABLE public.tag_lead_conversations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tag_lead_conversations' AND policyname = 'tag_lc_select') THEN
    -- Consultor e operacional veem todas; o vendedor vê as dos leads que enxerga.
    CREATE POLICY tag_lc_select ON public.tag_lead_conversations FOR SELECT TO authenticated
      USING (
        organization_id = (SELECT public.get_user_org_id())
        AND (
          (SELECT private.current_role_name()) IN ('admin', 'secretaria')
          OR EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = tag_lead_conversations.contact_id)
        )
      );
    -- Qualquer perfil registra, em nome próprio, para um lead que enxerga.
    CREATE POLICY tag_lc_insert ON public.tag_lead_conversations FOR INSERT TO authenticated
      WITH CHECK (
        organization_id = (SELECT public.get_user_org_id())
        AND author_id = (SELECT auth.uid())
        AND EXISTS (SELECT 1 FROM public.contacts c WHERE c.id = tag_lead_conversations.contact_id)
      );
  END IF;
END $$;

GRANT SELECT, INSERT ON public.tag_lead_conversations TO authenticated;
