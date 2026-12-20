/**
 * CRM Tag Saúde — cálculo do dashboard do gestor (função pura, testável).
 *
 * Definições usadas:
 *  - Venda concluída: contrato definitivo assinado (ou venda marcada como ganha).
 *  - Valor vendido: soma das vendas concluídas (data do contrato definitivo).
 *  - Valor recebido: soma das parcelas pagas (data do pagamento).
 *  - Comissões geradas = pendentes + pagas (data de apuração).
 *  - Lead parado: venda em andamento sem mudança de etapa há mais de N dias.
 *
 * Metas mensais por vendedor ficam em seller_details. Alertas em lib/tag/alerts.ts.
 */
import { dateKeySP } from './format';
import { STAGE } from './regua';

export type LeadSituation = 'aguardando' | 'atendimento' | 'negociacao' | 'concluida' | 'perdida';

export const SITUATION_LABELS: Record<LeadSituation, string> = {
  aguardando: 'Aguardando direcionamento',
  atendimento: 'Em atendimento',
  negociacao: 'Em negociação',
  concluida: 'Venda concluída',
  perdida: 'Perdida',
};

export interface DashContact {
  id: string;
  name: string;
  createdAt: string;
  specialty: string | null;
  source: string | null;
}

export interface DashDeal {
  id: string;
  contactId: string | null;
  ownerId: string | null;
  productId: string | null;
  value: number;
  stageOrder: number | null;
  isWon: boolean;
  isLost: boolean;
  createdAt: string;
  lastStageChangeAt: string | null;
  contractSignedOn: string | null;
}

export interface DashInstallment {
  dealId: string;
  amount: number;
  paidAmount: number | null;
  paidOn: string | null;
}

export interface DashCommission {
  dealId: string;
  sellerId: string;
  amount: number;
  status: 'pendente' | 'paga';
  generatedAt: string;
}

export interface DashActivity {
  dealId: string | null;
  ownerId: string | null;
  date: string;
  completed: boolean;
}

export interface DashPerson {
  id: string;
  name: string;
}

export interface DashboardInput {
  contacts: DashContact[];
  deals: DashDeal[];
  installments: DashInstallment[];
  commissions: DashCommission[];
  activities: DashActivity[];
  sellers: DashPerson[];
  products: DashPerson[];
  pendingRequests: number;
}

export interface DashboardFilters {
  from?: string | null; // YYYY-MM-DD (inclusive)
  to?: string | null; // YYYY-MM-DD (inclusive)
  sellerId?: string | null;
  productId?: string | null;
  specialty?: string | null;
  source?: string | null;
  situation?: LeadSituation | null;
  staleDays: number;
  now: Date;
}

export interface BreakdownRow {
  key: string;
  label: string;
  leads: number;
  sales: number;
  conversion: number | null;
  soldValue: number;
}

export interface SellerRow {
  sellerId: string;
  name: string;
  leads: number;
  inProgress: number;
  sales: number;
  lost: number;
  soldValue: number;
  receivedValue: number;
  commissionPending: number;
  commissionPaid: number;
  overdueActivities: number;
  staleLeads: number;
}

export interface StaleLead {
  dealId: string;
  contactName: string;
  sellerName: string;
  stageOrder: number | null;
  days: number;
}

export interface DashboardResult {
  funnel: {
    registered: number;
    newInPeriod: number;
    awaitingAssignment: number;
    noContact: number;
    inService: number;
    negotiating: number;
    proposals: number;
    sales: number;
    lost: number;
  };
  conversion: number | null;
  values: { sold: number; received: number; receivable: number };
  commissions: { generated: number; pending: number; paid: number };
  pendencies: { overdueActivities: number; staleLeads: number; pendingRequests: number };
  bySeller: SellerRow[];
  byProduct: BreakdownRow[];
  bySpecialty: BreakdownRow[];
  staleList: StaleLead[];
  options: { specialties: string[]; sources: string[] };
}

const DAY_MS = 86_400_000;

function inRange(dateKey: string | null, from?: string | null, to?: string | null): boolean {
  if (!from && !to) return true;
  if (!dateKey) return false;
  if (from && dateKey < from) return false;
  if (to && dateKey > to) return false;
  return true;
}

export function isSale(d: Pick<DashDeal, 'contractSignedOn' | 'isWon' | 'isLost'>): boolean {
  return !d.isLost && (Boolean(d.contractSignedOn) || d.isWon);
}

export function dealSituation(d: DashDeal | undefined): LeadSituation {
  if (!d) return 'aguardando';
  if (d.isLost) return 'perdida';
  if (isSale(d)) return 'concluida';
  if ((d.stageOrder ?? 0) >= STAGE.DOCUMENTOS) return 'negociacao';
  return 'atendimento';
}

/** Venda "atual" do lead: a ativa; se não houver, a perdida mais recente. */
function currentDealByContact(deals: DashDeal[]): Map<string, DashDeal> {
  const map = new Map<string, DashDeal>();
  for (const d of deals) {
    if (!d.contactId) continue;
    const prev = map.get(d.contactId);
    if (!prev) {
      map.set(d.contactId, d);
      continue;
    }
    const prevActive = !prev.isLost;
    const curActive = !d.isLost;
    if (curActive && !prevActive) map.set(d.contactId, d);
    else if (curActive === prevActive && d.createdAt > prev.createdAt) map.set(d.contactId, d);
  }
  return map;
}

function breakdown(
  deals: DashDeal[],
  keyOf: (d: DashDeal) => string | null,
  labelOf: (key: string) => string
): BreakdownRow[] {
  const rows = new Map<string, BreakdownRow>();
  for (const d of deals) {
    const key = keyOf(d) ?? '—';
    const row = rows.get(key) ?? { key, label: key === '—' ? 'Não informado' : labelOf(key), leads: 0, sales: 0, conversion: null, soldValue: 0 };
    row.leads += 1;
    if (isSale(d)) {
      row.sales += 1;
      row.soldValue += d.value;
    }
    rows.set(key, row);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, conversion: r.leads ? r.sales / r.leads : null }))
    .sort((a, b) => b.soldValue - a.soldValue || b.leads - a.leads);
}

export function computeTagDashboard(input: DashboardInput, f: DashboardFilters): DashboardResult {
  const contactById = new Map(input.contacts.map((c) => [c.id, c]));
  const sellerName = new Map(input.sellers.map((s) => [s.id, s.name]));
  const productName = new Map(input.products.map((p) => [p.id, p.name]));
  const nowMs = f.now.getTime();

  // ---- Filtros de lead/venda -------------------------------------------------
  const dealMatches = (d: DashDeal) => {
    if (f.sellerId && d.ownerId !== f.sellerId) return false;
    if (f.productId && d.productId !== f.productId) return false;
    const c = d.contactId ? contactById.get(d.contactId) : undefined;
    if (f.specialty && (c?.specialty ?? null) !== f.specialty) return false;
    if (f.source && (c?.source ?? null) !== f.source) return false;
    if (f.situation && dealSituation(d) !== f.situation) return false;
    return true;
  };

  const currentByContact = currentDealByContact(input.deals);

  const contactMatches = (c: DashContact) => {
    if (f.specialty && c.specialty !== f.specialty) return false;
    if (f.source && c.source !== f.source) return false;
    const d = currentByContact.get(c.id);
    if ((f.sellerId || f.productId) && (!d || !dealMatches(d))) return false;
    if (f.situation && dealSituation(d) !== f.situation) return false;
    return true;
  };

  const contacts = input.contacts.filter(contactMatches);
  const deals = input.deals.filter(dealMatches);
  const dealIds = new Set(deals.map((d) => d.id));

  // Coorte do período: vendas criadas no período (ou todas sem período).
  const cohort = deals.filter((d) => inRange(dateKeySP(d.createdAt), f.from, f.to));

  // ---- Funil -----------------------------------------------------------------
  const activities = input.activities.filter((a) => a.dealId && dealIds.has(a.dealId));
  const touchedDeals = new Set(activities.filter((a) => a.completed).map((a) => a.dealId as string));

  const current = contacts.map((c) => currentByContact.get(c.id));
  const funnel = {
    registered: contacts.length,
    newInPeriod: contacts.filter((c) => inRange(dateKeySP(c.createdAt), f.from, f.to)).length,
    awaitingAssignment: current.filter((d) => !d).length,
    noContact: current.filter(
      (d) => d && !d.isLost && !isSale(d) && (d.stageOrder ?? 0) === STAGE.OFERTA && !touchedDeals.has(d.id)
    ).length,
    inService: current.filter((d) => dealSituation(d) === 'atendimento').length,
    negotiating: current.filter((d) => dealSituation(d) === 'negociacao').length,
    proposals: cohort.filter((d) => !d.isLost && (d.stageOrder ?? 0) >= STAGE.DOCUMENTOS).length,
    sales: deals.filter((d) => isSale(d) && inRange(d.contractSignedOn ?? dateKeySP(d.createdAt), f.from, f.to)).length,
    lost: cohort.filter((d) => d.isLost).length,
  };

  const cohortSales = cohort.filter(isSale).length;
  const conversion = cohort.length ? cohortSales / cohort.length : null;

  // ---- Valores ---------------------------------------------------------------
  const sold = deals
    .filter((d) => isSale(d) && inRange(d.contractSignedOn ?? dateKeySP(d.createdAt), f.from, f.to))
    .reduce((s, d) => s + d.value, 0);
  const installments = input.installments.filter((i) => dealIds.has(i.dealId));
  const received = installments
    .filter((i) => i.paidOn && inRange(i.paidOn, f.from, f.to))
    .reduce((s, i) => s + Number(i.paidAmount ?? i.amount), 0);
  const saleIds = new Set(deals.filter(isSale).map((d) => d.id));
  const paidByDeal = new Map<string, number>();
  for (const i of installments) {
    if (i.paidOn) paidByDeal.set(i.dealId, (paidByDeal.get(i.dealId) ?? 0) + Number(i.paidAmount ?? i.amount));
  }
  const receivable = deals
    .filter((d) => saleIds.has(d.id))
    .reduce((s, d) => s + Math.max(0, d.value - (paidByDeal.get(d.id) ?? 0)), 0);

  // ---- Comissões -------------------------------------------------------------
  const commissions = input.commissions.filter(
    (c) => dealIds.has(c.dealId) && inRange(dateKeySP(c.generatedAt), f.from, f.to)
  );
  const pending = commissions.filter((c) => c.status === 'pendente').reduce((s, c) => s + c.amount, 0);
  const paid = commissions.filter((c) => c.status === 'paga').reduce((s, c) => s + c.amount, 0);

  // ---- Pendências --------------------------------------------------------------
  const overdue = activities.filter((a) => !a.completed && new Date(a.date).getTime() < nowMs);
  const staleCutoff = nowMs - f.staleDays * DAY_MS;
  const staleDeals = deals.filter((d) => {
    if (d.isLost || (d.stageOrder ?? 0) >= STAGE.NPS) return false;
    const ref = new Date(d.lastStageChangeAt ?? d.createdAt).getTime();
    return ref < staleCutoff;
  });
  const staleList: StaleLead[] = staleDeals
    .map((d) => ({
      dealId: d.id,
      contactName: (d.contactId && contactById.get(d.contactId)?.name) || '—',
      sellerName: (d.ownerId && sellerName.get(d.ownerId)) || '—',
      stageOrder: d.stageOrder,
      days: Math.floor((nowMs - new Date(d.lastStageChangeAt ?? d.createdAt).getTime()) / DAY_MS),
    }))
    .sort((a, b) => b.days - a.days);

  // ---- Por vendedor ------------------------------------------------------------
  const bySeller: SellerRow[] = input.sellers
    .filter((s) => !f.sellerId || s.id === f.sellerId)
    .map((s) => {
      const own = deals.filter((d) => d.ownerId === s.id);
      const ownIds = new Set(own.map((d) => d.id));
      const ownCohort = own.filter((d) => inRange(dateKeySP(d.createdAt), f.from, f.to));
      return {
        sellerId: s.id,
        name: s.name,
        leads: ownCohort.length,
        inProgress: own.filter((d) => !d.isLost && !isSale(d)).length,
        sales: own.filter((d) => isSale(d) && inRange(d.contractSignedOn ?? dateKeySP(d.createdAt), f.from, f.to)).length,
        lost: ownCohort.filter((d) => d.isLost).length,
        soldValue: own
          .filter((d) => isSale(d) && inRange(d.contractSignedOn ?? dateKeySP(d.createdAt), f.from, f.to))
          .reduce((sum, d) => sum + d.value, 0),
        receivedValue: installments
          .filter((i) => ownIds.has(i.dealId) && i.paidOn && inRange(i.paidOn, f.from, f.to))
          .reduce((sum, i) => sum + Number(i.paidAmount ?? i.amount), 0),
        commissionPending: commissions
          .filter((c) => c.sellerId === s.id && c.status === 'pendente')
          .reduce((sum, c) => sum + c.amount, 0),
        commissionPaid: commissions
          .filter((c) => c.sellerId === s.id && c.status === 'paga')
          .reduce((sum, c) => sum + c.amount, 0),
        overdueActivities: overdue.filter((a) => a.dealId && ownIds.has(a.dealId)).length,
        staleLeads: staleDeals.filter((d) => d.ownerId === s.id).length,
      };
    });

  const specialties = [...new Set(input.contacts.map((c) => c.specialty).filter(Boolean) as string[])].sort();
  const sources = [...new Set(input.contacts.map((c) => c.source).filter(Boolean) as string[])].sort();

  return {
    funnel,
    conversion,
    values: { sold, received, receivable },
    commissions: { generated: pending + paid, pending, paid },
    pendencies: {
      overdueActivities: overdue.length,
      staleLeads: staleDeals.length,
      pendingRequests: input.pendingRequests,
    },
    bySeller,
    byProduct: breakdown(cohort, (d) => d.productId, (k) => productName.get(k) ?? 'Produto removido'),
    bySpecialty: breakdown(
      cohort,
      (d) => (d.contactId && contactById.get(d.contactId)?.specialty) || null,
      (k) => k
    ),
    staleList,
    options: { specialties, sources },
  };
}
