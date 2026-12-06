'use client';
/**
 * Dashboard (TAG): painel em blocos, fundo escuro, ciano e âmbar.
 *
 * Os dados vêm já filtrados pelo RLS. O gestor vê a equipe inteira; o vendedor
 * vê só a própria carteira; a secretária vê leads e agenda, sem valores.
 * As cores dos gráficos ficam em app/globals.css (--ck-*), validadas para
 * daltonismo em claro e escuro.
 */
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity as ActivityIcon,
  AlertTriangle,
  BarChart3,
  CalendarDays,
  Filter,
  Flag,
  PieChart,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { appRole } from '@/lib/auth/roles';
import { useDeals } from '@/lib/query/hooks/useDealsQuery';
import { useActivities } from '@/lib/query/hooks/useActivitiesQuery';
import { useContacts } from '@/lib/query/hooks/useContactsQuery';
import { useBoards } from '@/lib/query/hooks/useBoardsQuery';
import { useOrgMembersQuery, usePendingLeadTransfersQuery } from '@/lib/query/hooks';
import { cn } from '@/lib/utils';
import { computeCockpit, money, moneyShort } from './computeCockpit';

const card =
  'rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-gradient-to-b dark:from-[var(--ck-panel2)] dark:to-[var(--ck-panel)] p-5 shadow-sm dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.03)]';

function CardHead({ icon: Icon, title, sub }: { icon: LucideIcon; title: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      <span className="grid place-items-center w-9 h-9 rounded-xl bg-[var(--ck-accent-bg)] text-[var(--ck-accent)] shrink-0">
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">{title}</h2>
        {sub && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  tone,
  href,
  children,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: 'accent' | 'amber' | 'late';
  href: string;
  children?: React.ReactNode;
}) {
  const color =
    tone === 'accent' ? 'text-[var(--ck-accent)]' : tone === 'amber' ? 'text-[var(--ck-amber)]' : tone === 'late' ? 'text-[var(--ck-late-text)]' : 'text-slate-900 dark:text-white';
  return (
    <Link
      href={href}
      className={cn(card, 'relative flex flex-col gap-0.5 min-h-[116px] p-4 hover:border-[var(--ck-accent)] transition-colors')}
    >
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</span>
      <span className={cn('mt-auto text-3xl font-extrabold font-display tracking-tight [text-shadow:0_0_18px_var(--ck-glow)]', color)}>
        {value}
      </span>
      <span className="text-xs text-slate-500 dark:text-slate-400">{sub}</span>
      {children}
    </Link>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${i * 14 + 1},${(24 - (v / max) * 22).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 72 26" className="absolute right-4 top-4 w-[72px] h-[26px] hidden sm:block" aria-hidden="true">
      <polyline points={pts} fill="none" stroke="var(--ck-done)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={71} cy={24 - (values[values.length - 1] / max) * 22} r={2.5} fill="var(--ck-accent)" />
    </svg>
  );
}

const RAMP = ['var(--ck-f1)', 'var(--ck-f2)', 'var(--ck-f3)', 'var(--ck-f4)'];
const RAMP_TEXT = ['var(--ck-ft1)', 'var(--ck-ft2)', 'var(--ck-ft3)', 'var(--ck-ft4)'];

export const GestorCockpit: React.FC = () => {
  const { profile } = useAuth();
  const role = appRole(profile?.role);
  const isGestor = role === 'gestor';
  const showMoney = role !== 'secretaria';

  const { data: deals = [], isLoading: dealsLoading } = useDeals();
  const { data: activities = [] } = useActivities();
  const { data: contacts = [] } = useContacts();
  const { data: boards = [] } = useBoards();
  const { data: members = [] } = useOrgMembersQuery();
  const { data: pending = [] } = usePendingLeadTransfersQuery();
  const [boardId, setBoardId] = useState('');

  const board = boards.find(b => b.id === boardId) || boards.find(b => b.isDefault) || boards[0];
  const boardDeals = useMemo(() => (board ? deals.filter(d => d.boardId === board.id) : deals), [deals, board]);

  const data = useMemo(
    () =>
      computeCockpit({
        deals: boardDeals,
        activities,
        contacts,
        members,
        stages: (board?.stages || []).map(s => ({ id: s.id, label: s.label })),
        pendingTransfers: pending.length,
      }),
    [boardDeals, activities, contacts, members, board, pending.length],
  );
  const { kpis } = data;
  const nameOf = (id?: string) => members.find(m => m.id === id)?.name ?? '—';

  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const summary = [
    showMoney ? `${kpis.openCount} ${kpis.openCount === 1 ? 'negócio' : 'negócios'} em aberto somando ${moneyShort(kpis.openValue)}` : null,
    kpis.overdue ? `${kpis.overdue} ${kpis.overdue === 1 ? 'atividade atrasada' : 'atividades atrasadas'}` : null,
    isGestor && kpis.waitingLeads ? `${kpis.waitingLeads} ${kpis.waitingLeads === 1 ? 'lead aguardando vendedor' : 'leads aguardando vendedor'}` : null,
  ].filter(Boolean).join(' · ');

  const wonVals = data.wonByMonth.map(m => m.value);
  const wonMax = Math.max(1, ...wonVals);
  const attnMax = Math.max(1, ...data.attention.map(a => a.count));
  const sellerMax = Math.max(1, ...data.sellers.map(s => s.value));
  const weekMax = Math.max(1, ...data.week.map(d => d.done + d.pending + d.late));
  const C = 2 * Math.PI * 46;
  const convClosed = data.conversion.won + data.conversion.lost;

  return (
    <div className="space-y-4 pb-8">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ck-accent)]">{today}</p>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white font-display tracking-tight mt-1">
            {isGestor ? 'Dashboard da equipe' : 'Dashboard'}
          </h1>
          {summary && <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{summary}.</p>}
        </div>
        <div className="flex items-center gap-3">
          {boards.length > 1 && (
            <select
              value={board?.id ?? ''}
              onChange={e => setBoardId(e.target.value)}
              aria-label="Selecionar funil"
              className="px-3 py-2 bg-white dark:bg-[var(--ck-panel)] border border-slate-200 dark:border-white/10 rounded-lg text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              {boards.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10 rounded-full px-3 py-1.5">
            <i className="w-2 h-2 rounded-full bg-[var(--ck-done)] shadow-[0_0_10px_var(--ck-done)]" aria-hidden="true" />
            {dealsLoading ? 'Carregando…' : 'Atualizado em tempo real'}
          </span>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {showMoney && (
          <>
            <Kpi label="Em aberto" value={moneyShort(kpis.openValue)} sub={`${kpis.openCount} negócios`} tone="accent" href="/boards" />
            <Kpi label="Previsão ponderada" value={moneyShort(kpis.forecast)} sub={`${Math.round(kpis.forecastShare * 100)}% do valor em aberto`} href="/boards" />
            <Kpi
              label="Ganho no mês"
              value={moneyShort(kpis.wonMonth)}
              sub={kpis.wonDelta == null ? 'Sem base no mês anterior' : `${kpis.wonDelta >= 0 ? '▲' : '▼'} ${Math.abs(kpis.wonDelta)}% vs. mês anterior`}
              tone="accent"
              href="/boards?status=won&view=list"
            >
              <Sparkline values={wonVals} />
            </Kpi>
            <Kpi
              label="Conversão 90 dias"
              value={kpis.conversionRate == null ? '—' : `${kpis.conversionRate}%`}
              sub={kpis.closed90 ? `${kpis.won90} de ${kpis.closed90} encerrados` : 'Nenhum encerrado'}
              href="/reports"
            />
          </>
        )}
        {role !== 'vendedor' && (
          <Kpi
            label="Leads sem vendedor"
            value={String(kpis.waitingLeads)}
            sub={kpis.pendingTransfers ? `${kpis.pendingTransfers} ${kpis.pendingTransfers === 1 ? 'solicitação pendente' : 'solicitações pendentes'}` : 'Nenhuma solicitação pendente'}
            tone={kpis.waitingLeads || kpis.pendingTransfers ? 'amber' : undefined}
            href="/contacts"
          />
        )}
        <Kpi
          label="Atividades atrasadas"
          value={String(kpis.overdue)}
          sub={showMoney ? (kpis.atRisk ? `${kpis.atRisk} negócios pedem atenção` : 'Nenhum negócio em risco') : 'Da agenda da equipe'}
          tone={kpis.overdue ? 'late' : undefined}
          href="/activities"
        />
      </div>

      <div className="grid grid-cols-12 gap-4">
        {showMoney && (
          <>
            {/* Funil */}
            <section className={cn(card, 'col-span-12 xl:col-span-8')}>
              <CardHead icon={Filter} title="Funil" sub="Quantidade e valor em cada etapa, do que está aberto hoje" />
              {data.funnel.length ? (
                <ul className="space-y-2">
                  {data.funnel.map((f, i) => {
                    const ri = Math.min(Math.floor((i / Math.max(1, data.funnel.length - 1)) * 3), 3);
                    return (
                      <li key={f.id} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 items-center">
                        <div className="flex justify-center">
                          <span
                            className="h-9 rounded-md grid place-items-center text-xs font-semibold"
                            style={{ width: `${100 - i * (50 / Math.max(1, data.funnel.length))}%`, background: RAMP[ri], color: RAMP_TEXT[ri] }}
                            title={`${f.label}: ${f.count} negócios · ${money(f.value)}`}
                          >
                            {f.count} {f.count === 1 ? 'negócio' : 'negócios'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {f.label} · {moneyShort(f.value)}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="flex-1 h-1.5 rounded-full bg-[var(--ck-track)] overflow-hidden">
                              <i className="block h-full rounded-full bg-[var(--ck-done)]" style={{ width: `${f.share * 100}%` }} />
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 w-10 text-right">{Math.round(f.share * 100)}%</span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">Este funil ainda não tem etapas.</p>
              )}
            </section>

            {/* Conversão */}
            <section className={cn(card, 'col-span-12 md:col-span-6 xl:col-span-4')}>
              <CardHead icon={PieChart} title="Conversão" sub="Negócios encerrados nos últimos 90 dias" />
              {convClosed ? (
                <div className="flex flex-col items-center gap-4">
                  <svg viewBox="0 0 120 120" className="w-36 h-36" role="img" aria-label={`Taxa de conversão ${kpis.conversionRate}%`}>
                    <circle cx={60} cy={60} r={46} fill="none" stroke="var(--ck-lost)" strokeWidth={12} />
                    {data.conversion.won > 0 && (
                      <circle
                        cx={60}
                        cy={60}
                        r={46}
                        fill="none"
                        stroke="var(--ck-won)"
                        strokeWidth={12}
                        strokeLinecap="round"
                        strokeDasharray={`${((C * data.conversion.won) / convClosed).toFixed(1)} ${C.toFixed(1)}`}
                        transform="rotate(-90 60 60)"
                      />
                    )}
                    <text x={60} y={60} textAnchor="middle" className="fill-slate-900 dark:fill-white font-display" fontSize={22} fontWeight={800}>
                      {kpis.conversionRate}%
                    </text>
                    <text x={60} y={77} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400" fontSize={10}>
                      ganhos
                    </text>
                  </svg>
                  <ul className="w-full text-sm space-y-1">
                    <li className="flex items-center gap-2">
                      <i className="w-2.5 h-2.5 rounded-sm bg-[var(--ck-won)]" aria-hidden="true" />
                      Ganhos <b className="ml-auto">{data.conversion.won}</b>
                      <span className="text-slate-500 w-20 text-right">{moneyShort(data.conversion.wonValue)}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <i className="w-2.5 h-2.5 rounded-sm bg-[var(--ck-lost)]" aria-hidden="true" />
                      Perdidos <b className="ml-auto">{data.conversion.lost}</b>
                      <span className="text-slate-500 w-20 text-right">{moneyShort(data.conversion.lostValue)}</span>
                    </li>
                  </ul>
                  {data.conversion.topLossReasons.length > 0 && (
                    <div className="w-full">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Principais motivos de perda</p>
                      {data.conversion.topLossReasons.map(([r, n]) => (
                        <div key={r} className="flex items-center gap-2 text-sm py-0.5">
                          <span className="flex-1 truncate">{r}</span>
                          <span className="w-16 h-1.5 rounded-full bg-[var(--ck-track)] overflow-hidden">
                            <i className="block h-full bg-[var(--ck-done)]" style={{ width: `${(n / data.conversion.topLossReasons[0][1]) * 100}%` }} />
                          </span>
                          <b className="w-5 text-right">{n}</b>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Nenhum negócio ganho ou perdido nos últimos 90 dias.</p>
              )}
            </section>

            {/* Ganhos por mês */}
            <section className={cn(card, isGestor ? 'col-span-12 md:col-span-6' : 'col-span-12 md:col-span-6 xl:col-span-6')}>
              <CardHead icon={BarChart3} title="Vendas ganhas" sub="Valor fechado por mês, últimos 6 meses" />
              <div className="flex items-end gap-3 h-40" role="img" aria-label="Vendas ganhas por mês">
                {data.wonByMonth.map((m, i) => (
                  <div key={m.key} className="flex-1 flex flex-col items-center gap-1 h-full" title={`${m.label}: ${money(m.value)}`}>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 h-4">{i === 5 || m.value === wonMax ? moneyShort(m.value) : ''}</span>
                    <span className="flex-1 w-full flex items-end">
                      <i
                        className="block w-full rounded-t-md"
                        style={{ height: `${m.value ? Math.max((m.value / wonMax) * 100, 3) : 0}%`, background: i === 5 ? 'var(--ck-f4)' : 'var(--ck-f2)' }}
                      />
                    </span>
                    <span className={cn('text-xs', i === 5 ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-500')}>{m.label}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Por vendedor (gestor) */}
            {isGestor && (
              <section className={cn(card, 'col-span-12 md:col-span-6')}>
                <CardHead icon={Users} title="Carteira por vendedor" sub="Valor em aberto e atividades atrasadas de cada pessoa" />
                {data.sellers.length ? (
                  <ul className="space-y-2.5">
                    {data.sellers.map(s => (
                      <li key={s.id} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto_auto] items-center gap-3 text-sm" title={`${s.name}: ${s.count} negócios · ${money(s.value)}`}>
                        <span className="truncate">{s.name}</span>
                        <span className="h-2 rounded-full bg-[var(--ck-track)] overflow-hidden">
                          <i className="block h-full rounded-full bg-[var(--ck-done)]" style={{ width: `${Math.max((s.value / sellerMax) * 100, 2)}%` }} />
                        </span>
                        <b className="whitespace-nowrap">{moneyShort(s.value)}</b>
                        <span className={cn('text-xs whitespace-nowrap', s.overdue ? 'text-[var(--ck-late-text)]' : 'text-slate-500')}>
                          {s.overdue ? `${s.overdue} atrasada${s.overdue > 1 ? 's' : ''}` : 'em dia'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Nenhum vendedor com negócios em aberto.</p>
                )}
              </section>
            )}
          </>
        )}

        {/* Leads e distribuição (gestor e secretária) */}
        {role !== 'vendedor' && (
          <section className={cn(card, 'col-span-12 md:col-span-6 xl:col-span-4')}>
            <CardHead icon={Users} title="Leads e distribuição" sub={isGestor ? 'Entrada de leads e o que depende da gestão' : 'Entrada de leads e seus pedidos'} />
            <ul className="space-y-2">
              {[
                { label: 'Leads novos', sub: 'Cadastrados nos últimos 30 dias', n: data.leads.new30, tone: 'accent' },
                { label: 'Aguardando vendedor', sub: 'Precisam ser encaminhados', n: data.leads.waiting, tone: 'amber' },
                { label: isGestor ? 'Solicitações da secretária' : 'Seus pedidos pendentes', sub: 'Aguardando aprovação do gestor', n: data.leads.pendingTransfers, tone: 'amber' },
                { label: 'CRM a conferir', sub: 'Médicos com CRM ainda não conferido', n: data.leads.crmToVerify, tone: 'amber' },
              ].map(x => (
                <li key={x.label}>
                  <Link
                    href="/contacts"
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.06] hover:border-[var(--ck-accent)] transition-colors"
                  >
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">{x.label}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{x.sub}</span>
                    </span>
                    <b
                      className={cn(
                        'text-2xl font-display',
                        x.tone === 'accent' ? 'text-[var(--ck-accent)]' : x.n ? 'text-[var(--ck-amber)]' : 'text-slate-900 dark:text-white',
                      )}
                    >
                      {x.n}
                    </b>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Atenção */}
        {showMoney && (
          <section className={cn(card, 'col-span-12 md:col-span-6 xl:col-span-4')}>
            <CardHead icon={AlertTriangle} title="Por que pedem atenção" sub="Um negócio pode ter mais de um motivo" />
            <ul className="space-y-2.5">
              {data.attention.map(a => (
                <li key={a.kind} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-3 text-sm" title={`${a.label}: ${a.count} · ${money(a.value)}`}>
                  <span>{a.label}</span>
                  <span className="h-2 rounded-full bg-[var(--ck-track)] overflow-hidden">
                    <i
                      className="block h-full rounded-full"
                      style={{ width: `${(a.count / attnMax) * 100}%`, background: a.kind === 'overdue' ? 'var(--ck-late)' : 'var(--ck-done)' }}
                    />
                  </span>
                  <b className="w-6 text-right">{a.count}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Semana */}
        <section className={cn(card, 'col-span-12 md:col-span-6 xl:col-span-4')}>
          <CardHead icon={CalendarDays} title="Semana de atividades" sub="Segunda a domingo, por status" />
          <ul className="flex gap-4 text-xs text-slate-600 dark:text-slate-300 mb-3">
            {[
              ['var(--ck-done)', 'Concluídas'],
              ['var(--ck-pend)', 'Pendentes'],
              ['var(--ck-late)', 'Atrasadas'],
            ].map(([c, l]) => (
              <li key={l} className="flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} aria-hidden="true" />
                {l}
              </li>
            ))}
          </ul>
          <div className="flex items-end gap-2 h-36" role="img" aria-label="Atividades da semana por status">
            {data.week.map(d => {
              const t = d.done + d.pending + d.late;
              return (
                <div
                  key={d.date.toISOString()}
                  className="flex-1 flex flex-col items-center gap-1 h-full"
                  title={`${d.date.toLocaleDateString('pt-BR', { weekday: 'long' })}: ${d.done} concluídas, ${d.pending} pendentes, ${d.late} atrasadas`}
                >
                  <span className="text-[11px] text-slate-500 h-4">{t || ''}</span>
                  <span className="flex-1 w-full flex flex-col justify-end">
                    <span className="flex flex-col gap-[2px] w-full" style={{ height: `${(t / weekMax) * 100}%` }}>
                      {d.late > 0 && <i className="block rounded-sm" style={{ flex: d.late, background: 'var(--ck-late)' }} />}
                      {d.pending > 0 && <i className="block rounded-sm" style={{ flex: d.pending, background: 'var(--ck-pend)' }} />}
                      {d.done > 0 && <i className="block rounded-sm" style={{ flex: d.done, background: 'var(--ck-done)' }} />}
                    </span>
                  </span>
                  <span className={cn('text-xs', d.isToday ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-500')}>
                    {d.isToday ? 'Hoje' : d.date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Agir agora */}
        <section className={cn(card, 'col-span-12', role === 'vendedor' ? 'xl:col-span-8' : 'xl:col-span-12')}>
          <CardHead icon={Flag} title="Agir agora" sub={isGestor ? 'Atrasos e negócios em risco da equipe' : 'Atrasos e negócios em risco'} />
          {data.actNow.length ? (
            <ul className="grid md:grid-cols-2 gap-x-6">
              {data.actNow.map(x => (
                <li key={`${x.kind}-${x.id}`} className="flex items-start gap-3 py-2.5 border-b border-slate-100 dark:border-white/[0.06]">
                  <span
                    className={cn(
                      'text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap',
                      x.kind === 'overdue' ? 'bg-[var(--ck-late-bg)] text-[var(--ck-late-text)]' : 'bg-[var(--ck-accent-bg)] text-[var(--ck-accent)]',
                    )}
                  >
                    {x.kind === 'overdue' ? 'Atrasada' : 'Atenção'}
                  </span>
                  <div className="min-w-0">
                    {x.dealId && showMoney ? (
                      <Link href={`/boards?deal=${x.dealId}`} className="text-sm font-medium text-slate-900 dark:text-white hover:underline">
                        {x.title}
                      </Link>
                    ) : (
                      <span className="text-sm font-medium text-slate-900 dark:text-white">{x.title}</span>
                    )}
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {[x.sub, x.date ? new Date(x.date).toLocaleDateString('pt-BR') : null, isGestor ? nameOf(x.ownerId) : null].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 flex items-center gap-2">
              <ActivityIcon size={16} aria-hidden="true" /> Nada urgente agora.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
