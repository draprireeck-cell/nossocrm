/**
 * Painel do gestor (dashboard) — cálculos puros, sem React.
 *
 * Recebe os dados já filtrados pelo RLS (o gestor vê a organização inteira;
 * o vendedor, a própria carteira) e devolve tudo o que o painel desenha.
 */
import type { Activity, Contact, Deal } from '@/types';

export interface CockpitMember {
  id: string;
  name: string;
  role?: string | null;
}

export interface CockpitStage {
  id: string;
  label: string;
}

export interface CockpitInput {
  deals: Deal[];
  activities: Activity[];
  contacts: Contact[];
  members: CockpitMember[];
  stages: CockpitStage[];
  pendingTransfers: number;
  now?: Date;
  /** Dias sem mudar de etapa para considerar o negócio parado. */
  stagnantDays?: number;
}

const DAY = 86_400_000;
const TASK_TYPES = new Set<Activity['type']>(['CALL', 'MEETING', 'EMAIL', 'TASK']);

const isOpen = (d: Deal) => !d.isWon && !d.isLost;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const closedDate = (d: Deal) => new Date(d.closedAt || d.updatedAt);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function isOverdueActivity(a: Activity, now: Date): boolean {
  return !a.completed && TASK_TYPES.has(a.type) && new Date(a.date).getTime() < now.getTime();
}

export type AttentionKind = 'overdue' | 'stagnant' | 'noNext';

export const ATTENTION_LABEL: Record<AttentionKind, string> = {
  overdue: 'Atividade atrasada',
  stagnant: 'Parado na mesma etapa',
  noNext: 'Sem próxima atividade',
};

export function computeCockpit(input: CockpitInput) {
  const now = input.now ?? new Date();
  const stagnantDays = input.stagnantDays ?? 14;
  const { deals, activities, contacts, members, stages } = input;

  // ---- Em aberto e previsão
  const open = deals.filter(isOpen);
  const openValue = sum(open.map(d => d.value || 0));
  const forecast = sum(open.map(d => (d.value || 0) * Math.min(Math.max(d.probability || 0, 0), 100) / 100));

  // ---- Funil por etapa (snapshot do que está aberto hoje)
  const funnel = stages.map(s => {
    const ds = open.filter(d => d.status === s.id);
    const value = sum(ds.map(d => d.value || 0));
    return { id: s.id, label: s.label, count: ds.length, value, share: openValue ? value / openValue : 0 };
  });

  // ---- Ganhos por mês (6 meses)
  const months = Array.from({ length: 6 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 5 + i, 1));
  const won = deals.filter(d => d.isWon);
  const wonByMonth = months.map(m => {
    const key = monthKey(m);
    return {
      key,
      label: m.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
      value: sum(won.filter(d => monthKey(closedDate(d)) === key).map(d => d.value || 0)),
    };
  });
  const wonMonth = wonByMonth[5].value;
  const wonPrevMonth = wonByMonth[4].value;
  const wonDelta = wonPrevMonth ? Math.round(((wonMonth - wonPrevMonth) / wonPrevMonth) * 100) : null;

  // ---- Conversão 90 dias
  const closed90 = deals.filter(d => (d.isWon || d.isLost) && now.getTime() - closedDate(d).getTime() <= 90 * DAY);
  const won90 = closed90.filter(d => d.isWon);
  const lost90 = closed90.filter(d => d.isLost);
  const reasons = new Map<string, number>();
  for (const d of lost90) {
    const r = (d.lossReason || 'Sem motivo').split(':')[0].trim() || 'Sem motivo';
    reasons.set(r, (reasons.get(r) ?? 0) + 1);
  }
  const conversion = {
    rate: closed90.length ? Math.round((won90.length / closed90.length) * 100) : null,
    won: won90.length,
    lost: lost90.length,
    wonValue: sum(won90.map(d => d.value || 0)),
    lostValue: sum(lost90.map(d => d.value || 0)),
    topLossReasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
  };

  // ---- Atividades
  const overdue = activities.filter(a => isOverdueActivity(a, now)).sort((a, b) => a.date.localeCompare(b.date));
  const overdueDealIds = new Set(overdue.map(a => a.dealId).filter(Boolean));
  const futureDealIds = new Set(
    activities.filter(a => !a.completed && TASK_TYPES.has(a.type) && new Date(a.date) >= now).map(a => a.dealId).filter(Boolean),
  );

  // ---- Atenção por motivo
  const reasonsOf = (d: Deal): AttentionKind[] => {
    const r: AttentionKind[] = [];
    if (overdueDealIds.has(d.id) || d.nextActivity?.isOverdue) r.push('overdue');
    const since = d.lastStageChangeDate || d.updatedAt || d.createdAt;
    if (since && now.getTime() - new Date(since).getTime() >= stagnantDays * DAY) r.push('stagnant');
    if (!futureDealIds.has(d.id) && !d.nextActivity) r.push('noNext');
    return r;
  };
  const risky = open.map(d => ({ deal: d, reasons: reasonsOf(d) })).filter(x => x.reasons.length);
  const attention = (Object.keys(ATTENTION_LABEL) as AttentionKind[]).map(k => {
    const ds = risky.filter(x => x.reasons.includes(k));
    return { kind: k, label: ATTENTION_LABEL[k], count: ds.length, value: sum(ds.map(x => x.deal.value || 0)) };
  });

  // ---- Semana (segunda a domingo)
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(monday);
    start.setDate(monday.getDate() + i);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const acts = activities.filter(a => {
      const t = new Date(a.date);
      return TASK_TYPES.has(a.type) && t >= start && t < end;
    });
    return {
      date: start,
      isToday: start.toDateString() === now.toDateString(),
      done: acts.filter(a => a.completed).length,
      late: acts.filter(a => isOverdueActivity(a, now)).length,
      pending: acts.filter(a => !a.completed && !isOverdueActivity(a, now)).length,
    };
  });

  // ---- Carteira por vendedor
  const sellers = members
    .filter(m => m.role !== 'secretaria')
    .map(m => {
      const ds = open.filter(d => d.ownerId === m.id);
      return {
        id: m.id,
        name: m.name,
        count: ds.length,
        value: sum(ds.map(d => d.value || 0)),
        overdue: overdue.filter(a => a.ownerId === m.id).length,
      };
    })
    .filter(s => s.count > 0 || s.overdue > 0)
    .sort((a, b) => b.value - a.value);

  // ---- Leads e distribuição
  const leads = {
    new30: contacts.filter(c => c.createdAt && now.getTime() - new Date(c.createdAt).getTime() <= 30 * DAY).length,
    waiting: contacts.filter(c => !c.ownerId).length,
    pendingTransfers: input.pendingTransfers,
    crmToVerify: contacts.filter(c => c.professionKind === 'medico' && c.crmNumber && !c.crmValidatedAt).length,
  };

  // ---- Agir agora: atrasos primeiro, depois negócios em risco de maior valor
  const actNow = [
    ...overdue.slice(0, 4).map(a => ({ kind: 'overdue' as const, id: a.id, title: a.title, sub: a.dealTitle, ownerId: a.ownerId, date: a.date, dealId: a.dealId })),
    ...risky
      .filter(x => !x.reasons.includes('overdue'))
      .sort((a, b) => (b.deal.value || 0) - (a.deal.value || 0))
      .slice(0, 3)
      .map(x => ({ kind: 'risk' as const, id: x.deal.id, title: x.deal.title, sub: ATTENTION_LABEL[x.reasons[0]], ownerId: x.deal.ownerId, date: undefined, dealId: x.deal.id })),
  ].slice(0, 6);

  return {
    kpis: {
      openValue,
      openCount: open.length,
      forecast,
      forecastShare: openValue ? forecast / openValue : 0,
      wonMonth,
      wonDelta,
      conversionRate: conversion.rate,
      closed90: closed90.length,
      won90: won90.length,
      waitingLeads: leads.waiting,
      pendingTransfers: leads.pendingTransfers,
      overdue: overdue.length,
      atRisk: risky.length,
    },
    funnel,
    wonByMonth,
    conversion,
    attention,
    week,
    sellers,
    leads,
    actNow,
  };
}

export type CockpitData = ReturnType<typeof computeCockpit>;

const BRL_SHORT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const moneyShort = (v: number) => (Math.abs(v) < 1000 ? BRL.format(v) : BRL_SHORT.format(v));
export const money = (v: number) => BRL.format(v);
