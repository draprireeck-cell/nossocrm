-- Tag Saúde: distribuição diária de leads da planilha de pacientes.
-- Cada pessoa ativa da fila recebe a cota do dia (padrão 20) de leads que
-- ainda não foram de ninguém. Um lead nunca vai para duas pessoas.
-- Idempotente.

create table if not exists public.tag_lead_queue_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  member_name text not null,
  profile_id uuid null references public.profiles(id),
  daily_quota int not null default 20 check (daily_quota between 0 and 200),
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, member_name)
);

create table if not exists public.tag_lead_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  contact_id uuid not null references public.contacts(id),
  member_id uuid not null references public.tag_lead_queue_members(id),
  assigned_on date not null,
  created_at timestamptz not null default now(),
  unique (contact_id)
);
create index if not exists tag_lead_assignments_member_day on public.tag_lead_assignments(member_id, assigned_on);

create table if not exists public.tag_lead_convenio_rules (
  organization_id uuid not null references public.organizations(id),
  pattern text not null,
  rule text not null check (rule in ('last','never')),
  primary key (organization_id, pattern)
);

create table if not exists public.tag_lead_holds (
  contact_id uuid primary key references public.contacts(id),
  organization_id uuid not null references public.organizations(id),
  reason text not null,
  created_at timestamptz not null default now()
);

alter table public.tag_lead_queue_members enable row level security;
alter table public.tag_lead_assignments enable row level security;
alter table public.tag_lead_convenio_rules enable row level security;
alter table public.tag_lead_holds enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'tag_lead_queue_members' and policyname = 'tag_lqm_select') then
    create policy tag_lqm_select on public.tag_lead_queue_members for select to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())));
    create policy tag_lqm_manage on public.tag_lead_queue_members for all to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor())
      with check (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor());
    create policy tag_la_select on public.tag_lead_assignments for select to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid()))
        and (private.is_gestor() or private.is_secretaria()
             or member_id in (select m.id from public.tag_lead_queue_members m where m.profile_id = (select auth.uid()))));
    create policy tag_lcr_select on public.tag_lead_convenio_rules for select to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())));
    create policy tag_lcr_manage on public.tag_lead_convenio_rules for all to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor())
      with check (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor());
    create policy tag_lh_select on public.tag_lead_holds for select to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and (private.is_gestor() or private.is_secretaria()));
    create policy tag_lh_manage on public.tag_lead_holds for all to authenticated
      using (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor())
      with check (organization_id = (select organization_id from public.profiles where id = (select auth.uid())) and private.is_gestor());
  end if;
end $$;

create or replace function public.tag_assign_daily_leads(p_org uuid, p_day date default (now() at time zone 'America/Sao_Paulo')::date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
  v_missing int;
  v_total int := 0;
  v_n int;
begin
  if auth.uid() is not null and not private.is_gestor() then
    raise exception 'Somente o consultor distribui leads.';
  end if;
  perform pg_advisory_xact_lock(hashtext('tag_assign_daily_leads:' || p_org::text));

  for m in
    select * from tag_lead_queue_members
    where organization_id = p_org and active and daily_quota > 0
    order by position, member_name
  loop
    select m.daily_quota - count(*) into v_missing
      from tag_lead_assignments a where a.member_id = m.id and a.assigned_on = p_day;
    continue when v_missing <= 0;

    with pick as (
      select c.id
      from contacts c
      where c.organization_id = p_org
        and c.deleted_at is null
        and c.stage = 'LEAD'
        and c.owner_id is null
        and c.source = 'Planilha de pacientes (dez/2026)'
        and not exists (select 1 from tag_lead_assignments a where a.contact_id = c.id)
        and not exists (select 1 from tag_lead_holds h where h.contact_id = c.id)
        and not exists (select 1 from tag_lead_convenio_rules r
                        where r.organization_id = p_org and r.rule = 'never'
                          and coalesce(c.specialty,'') ilike r.pattern)
      order by
        (exists (select 1 from tag_lead_convenio_rules r
                 where r.organization_id = p_org and r.rule = 'last'
                   and coalesce(c.specialty,'') ilike r.pattern)),
        md5(c.id::text)
      limit v_missing
      for update of c skip locked
    ), ins as (
      insert into tag_lead_assignments (organization_id, contact_id, member_id, assigned_on)
      select p_org, pick.id, m.id, p_day from pick
      on conflict (contact_id) do nothing
      returning contact_id
    )
    select count(*) into v_n from ins;

    if m.profile_id is not null then
      update contacts set owner_id = m.profile_id
      where id in (select contact_id from tag_lead_assignments where member_id = m.id and assigned_on = p_day)
        and owner_id is null;
    end if;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;

revoke all on function public.tag_assign_daily_leads(uuid, date) from public, anon;
grant execute on function public.tag_assign_daily_leads(uuid, date) to authenticated;

-- Agendamento (dias úteis, 7h de Brasília) é criado por organização, na publicação:
-- select cron.schedule('tag-saude-leads-diarios', '0 10 * * 1-5',
--   $$select public.tag_assign_daily_leads('<organization_id>')$$);
