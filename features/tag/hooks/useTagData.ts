/**
 * CRM Tag Saúde — consultas da Fase 2 (dashboard, painel do vendedor, financeiro,
 * materiais, solicitações e dados contratuais da venda).
 *
 * Todas as leituras passam pelo RLS do usuário logado: cada perfil recebe
 * somente o que pode ver; os filtros por organization_id são reforço.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { queryKeys } from '@/lib/query/queryKeys';
import type { DashboardInput } from '@/lib/tag/dashboard';
import type { CommissionStatus, CommissionType } from '@/lib/tag/commission';

const PAGE = 1000;

type Rows = Record<string, unknown>[];

/** Busca todas as linhas, paginando de 1000 em 1000 (limite padrão da API). */
async function fetchAll(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<Rows> {
  const out: Rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data as Rows) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

function db() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

const num = (v: unknown) => Number(v ?? 0);
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

// -----------------------------------------------------------------------------
// Etapas da régua
// -----------------------------------------------------------------------------
export interface ReguaStage {
  id: string;
  name: string;
  order: number;
}

export function useReguaStages() {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: queryKeys.tag.stages(organizationId ?? null),
    enabled: Boolean(organizationId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ReguaStage[]> => {
      const { data, error } = await db()
        .from('board_stages')
        .select('id, name, order, boards!inner(key)')
        .eq('organization_id', organizationId as string)
        .eq('boards.key', 'regua-tag')
        .order('order', { ascending: true });
      if (error) throw error;
      return ((data as Rows) ?? []).map((r) => ({ id: String(r.id), name: String(r.name), order: num(r.order) }));
    },
  });
}

export function stageOrderMap(stages: ReguaStage[] | undefined): Map<string, ReguaStage> {
  return new Map((stages ?? []).map((s) => [s.id, s]));
}

// -----------------------------------------------------------------------------
// Equipe e produtos
// -----------------------------------------------------------------------------
export interface TeamMember {
  id: string;
  name: string;
  email: string | null;
  role: string;
  active: boolean;
}

export function useTagTeam() {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: [...queryKeys.tag.all, 'team', organizationId],
    enabled: Boolean(organizationId),
    staleTime: 60_000,
    queryFn: async (): Promise<TeamMember[]> => {
      const { data, error } = await db()
        .from('profiles')
        .select('id, name, first_name, nickname, email, role, active')
        .eq('organization_id', organizationId as string)
        .order('name', { ascending: true });
      if (error) throw error;
      return ((data as Rows) ?? []).map((p) => ({
        id: String(p.id),
        name: String(p.name || p.nickname || p.first_name || p.email || 'Sem nome'),
        email: str(p.email),
        role: String(p.role ?? 'vendedor'),
        active: p.active !== false,
      }));
    },
  });
}

// -----------------------------------------------------------------------------
// Dashboard do gestor
// -----------------------------------------------------------------------------
export function useTagDashboardData() {
  const { organizationId } = useAuth();
  const stages = useReguaStages();
  const team = useTagTeam();
  const stageMap = stageOrderMap(stages.data);

  const query = useQuery({
    queryKey: queryKeys.tag.dashboard(organizationId ?? null),
    enabled: Boolean(organizationId),
    queryFn: async () => {
      const org = organizationId as string;
      const s = db();
      const [contacts, deals, installments, commissions, activities, products, requests] = await Promise.all([
        fetchAll((a, b) =>
          s.from('contacts').select('id, name, created_at, specialty, source').eq('organization_id', org).is('deleted_at', null).range(a, b)
        ),
        fetchAll((a, b) =>
          s
            .from('deals')
            .select('id, contact_id, owner_id, product_id, value, stage_id, is_won, is_lost, created_at, last_stage_change_date, contract_signed_on')
            .eq('organization_id', org)
            .is('deleted_at', null)
            .range(a, b)
        ),
        fetchAll((a, b) =>
          s.from('deal_installments').select('deal_id, amount, paid_amount, paid_on').eq('organization_id', org).range(a, b)
        ),
        fetchAll((a, b) =>
          s.from('commissions').select('deal_id, seller_id, amount, status, generated_at').eq('organization_id', org).range(a, b)
        ),
        fetchAll((a, b) =>
          s
            .from('activities')
            .select('deal_id, owner_id, date, completed')
            .eq('organization_id', org)
            .is('deleted_at', null)
            .not('deal_id', 'is', null)
            .range(a, b)
        ),
        fetchAll((a, b) => s.from('products').select('id, name').eq('organization_id', org).range(a, b)),
        s
          .from('lead_assignment_requests')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', org)
          .eq('status', 'pendente'),
      ]);
      return { contacts, deals, installments, commissions, activities, products, pendingRequests: requests.count ?? 0 };
    },
  });

  const raw = query.data;
  const input: DashboardInput | null =
    raw && stages.data && team.data
      ? {
          contacts: raw.contacts.map((c) => ({
            id: String(c.id),
            name: String(c.name ?? ''),
            createdAt: String(c.created_at),
            specialty: str(c.specialty),
            source: str(c.source),
          })),
          deals: raw.deals.map((d) => ({
            id: String(d.id),
            contactId: str(d.contact_id),
            ownerId: str(d.owner_id),
            productId: str(d.product_id),
            value: num(d.value),
            stageOrder: stageMap.get(String(d.stage_id))?.order ?? null,
            isWon: Boolean(d.is_won),
            isLost: Boolean(d.is_lost),
            createdAt: String(d.created_at),
            lastStageChangeAt: str(d.last_stage_change_date),
            contractSignedOn: str(d.contract_signed_on),
          })),
          installments: raw.installments.map((i) => ({
            dealId: String(i.deal_id),
            amount: num(i.amount),
            paidAmount: i.paid_amount === null ? null : num(i.paid_amount),
            paidOn: str(i.paid_on),
          })),
          commissions: raw.commissions.map((c) => ({
            dealId: String(c.deal_id),
            sellerId: String(c.seller_id),
            amount: num(c.amount),
            status: c.status === 'paga' ? 'paga' : 'pendente',
            generatedAt: String(c.generated_at),
          })),
          activities: raw.activities.map((a) => ({
            dealId: str(a.deal_id),
            ownerId: str(a.owner_id),
            date: String(a.date),
            completed: Boolean(a.completed),
          })),
          sellers: team.data.filter((m) => m.role === 'vendedor').map((m) => ({ id: m.id, name: m.name })),
          products: raw.products.map((p) => ({ id: String(p.id), name: String(p.name) })),
          pendingRequests: raw.pendingRequests,
        }
      : null;

  return {
    input,
    isLoading: query.isLoading || stages.isLoading || team.isLoading,
    error: query.error || stages.error || team.error,
    refetch: query.refetch,
  };
}

// -----------------------------------------------------------------------------
// Vendas, parcelas e comissões
// -----------------------------------------------------------------------------
export interface Installment {
  id: string;
  dealId: string;
  number: number;
  amount: number;
  dueDate: string | null;
  paidOn: string | null;
  paidAmount: number | null;
  receiptPath: string | null;
  notes: string | null;
}

export interface Commission {
  id: string;
  dealId: string;
  installmentId: string;
  sellerId: string;
  ruleType: CommissionType;
  ruleValue: number;
  baseAmount: number;
  amount: number;
  status: CommissionStatus;
  generatedAt: string;
  paidOn: string | null;
}

export interface SaleRow {
  id: string;
  title: string;
  contactName: string;
  specialty: string | null;
  city: string | null;
  phone: string | null;
  ownerId: string | null;
  productId: string | null;
  productName: string | null;
  value: number;
  stageId: string | null;
  isWon: boolean;
  isLost: boolean;
  createdAt: string;
  intentSignedOn: string | null;
  intentDocumentPath: string | null;
  contractSignedOn: string | null;
  contractDocumentPath: string | null;
  /** Ficha do cliente Tag Saúde. */
  customerType: string | null;
  lives: number | null;
  paymentMethod: string | null;
  tenexRegisteredOn: string | null;
  onboardingSentOn: string | null;
  npsScore: number | null;
  npsComment: string | null;
  npsRecordedOn: string | null;
  productPrice: number | null;
}

const SALE_SELECT =
  'id, title, value, owner_id, product_id, stage_id, is_won, is_lost, created_at, intent_signed_on, intent_document_path, contract_signed_on, contract_document_path, customer_type, lives, payment_method, tenex_registered_on, onboarding_sent_on, nps_score, nps_comment, nps_recorded_on, contacts(name, specialty, city, phone, whatsapp), products(name, price)';

function toSale(d: Record<string, unknown>): SaleRow {
  const c = (d.contacts ?? {}) as Record<string, unknown>;
  const p = (d.products ?? null) as Record<string, unknown> | null;
  return {
    id: String(d.id),
    title: String(d.title ?? ''),
    contactName: String(c.name ?? d.title ?? ''),
    specialty: str(c.specialty),
    city: str(c.city),
    phone: str(c.whatsapp) ?? str(c.phone),
    ownerId: str(d.owner_id),
    productId: str(d.product_id),
    productName: p ? str(p.name) : null,
    value: num(d.value),
    stageId: str(d.stage_id),
    isWon: Boolean(d.is_won),
    isLost: Boolean(d.is_lost),
    createdAt: String(d.created_at),
    intentSignedOn: str(d.intent_signed_on),
    intentDocumentPath: str(d.intent_document_path),
    contractSignedOn: str(d.contract_signed_on),
    contractDocumentPath: str(d.contract_document_path),
    customerType: str(d.customer_type),
    lives: d.lives === null || d.lives === undefined ? null : num(d.lives),
    paymentMethod: str(d.payment_method),
    tenexRegisteredOn: str(d.tenex_registered_on),
    onboardingSentOn: str(d.onboarding_sent_on),
    npsScore: d.nps_score === null || d.nps_score === undefined ? null : num(d.nps_score),
    npsComment: str(d.nps_comment),
    npsRecordedOn: str(d.nps_recorded_on),
    productPrice: p && p.price !== null && p.price !== undefined ? num(p.price) : null,
  };
}

export function toInstallment(i: Record<string, unknown>): Installment {
  return {
    id: String(i.id),
    dealId: String(i.deal_id),
    number: num(i.number),
    amount: num(i.amount),
    dueDate: str(i.due_date),
    paidOn: str(i.paid_on),
    paidAmount: i.paid_amount === null || i.paid_amount === undefined ? null : num(i.paid_amount),
    receiptPath: str(i.receipt_path),
    notes: str(i.notes),
  };
}

function toCommission(c: Record<string, unknown>): Commission {
  return {
    id: String(c.id),
    dealId: String(c.deal_id),
    installmentId: String(c.installment_id),
    sellerId: String(c.seller_id),
    ruleType: c.rule_type === 'valor_fixo' ? 'valor_fixo' : 'percentual',
    ruleValue: num(c.rule_value),
    baseAmount: num(c.base_amount),
    amount: num(c.amount),
    status: c.status === 'paga' ? 'paga' : 'pendente',
    generatedAt: String(c.generated_at),
    paidOn: str(c.paid_on),
  };
}

// -----------------------------------------------------------------------------
// Painel do vendedor
// -----------------------------------------------------------------------------
export interface AllowedProduct {
  productId: string;
  name: string;
  price: number;
  description: string | null;
  commissionType: CommissionType | null;
  commissionValue: number | null;
}

export interface SellerMessage {
  id: string;
  subject: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  senderId: string | null;
}

export function useSellerPanel(sellerId: string | null) {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: queryKeys.tag.sellerPanel(sellerId),
    enabled: Boolean(organizationId && sellerId),
    queryFn: async () => {
      const org = organizationId as string;
      const s = db();
      const [deals, commissions, allowed, messages] = await Promise.all([
        fetchAll((a, b) =>
          s
            .from('deals')
            .select(SALE_SELECT)
            .eq('organization_id', org)
            .eq('owner_id', sellerId as string)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .range(a, b)
        ),
        fetchAll((a, b) =>
          s
            .from('commissions')
            .select('*')
            .eq('organization_id', org)
            .eq('seller_id', sellerId as string)
            .order('generated_at', { ascending: false })
            .range(a, b)
        ),
        s
          .from('seller_products')
          .select('product_id, commission_type, commission_value, products(name, price, description, active)')
          .eq('organization_id', org)
          .eq('seller_id', sellerId as string),
        s
          .from('seller_messages')
          .select('id, subject, body, created_at, read_at, sender_id')
          .eq('organization_id', org)
          .eq('seller_id', sellerId as string)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      if (allowed.error) throw allowed.error;
      if (messages.error) throw messages.error;

      const sales = deals.map(toSale);
      const ids = sales.map((d) => d.id);
      const installments: Installment[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await s
          .from('deal_installments')
          .select('*')
          .in('deal_id', ids.slice(i, i + 200))
          .order('number', { ascending: true });
        if (error) throw error;
        installments.push(...((data as Rows) ?? []).map(toInstallment));
      }

      return {
        sales,
        installments,
        commissions: commissions.map(toCommission),
        allowedProducts: ((allowed.data as Rows) ?? [])
          .map((r): AllowedProduct | null => {
            const p = r.products as Record<string, unknown> | null;
            if (!p || p.active === false) return null;
            return {
              productId: String(r.product_id),
              name: String(p.name),
              price: num(p.price),
              description: str(p.description),
              commissionType: (r.commission_type as CommissionType | null) ?? null,
              commissionValue: r.commission_value === null ? null : num(r.commission_value),
            };
          })
          .filter((x): x is AllowedProduct => x !== null),
        messages: ((messages.data as Rows) ?? []).map((m) => ({
          id: String(m.id),
          subject: String(m.subject),
          body: String(m.body),
          createdAt: String(m.created_at),
          readAt: str(m.read_at),
          senderId: str(m.sender_id),
        })) as SellerMessage[],
      };
    },
  });
}

// -----------------------------------------------------------------------------
// Financeiro
// -----------------------------------------------------------------------------
export interface FinancialEntry {
  id: string;
  kind: 'receita' | 'despesa';
  amount: number;
  description: string;
  category: string | null;
  occurredOn: string;
  receiptPath: string | null;
  dealId: string | null;
  createdBy: string | null;
  createdAt: string;
}

export function useFinanceData() {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: queryKeys.tag.finance(organizationId ?? null),
    enabled: Boolean(organizationId),
    queryFn: async () => {
      const org = organizationId as string;
      const s = db();
      const [deals, installments, entries] = await Promise.all([
        fetchAll((a, b) =>
          s
            .from('deals')
            .select(SALE_SELECT)
            .eq('organization_id', org)
            .is('deleted_at', null)
            .eq('is_lost', false)
            .not('owner_id', 'is', null)
            .order('created_at', { ascending: false })
            .range(a, b)
        ),
        fetchAll((a, b) =>
          s.from('deal_installments').select('*').eq('organization_id', org).order('number', { ascending: true }).range(a, b)
        ),
        fetchAll((a, b) =>
          s
            .from('financial_entries')
            .select('*')
            .eq('organization_id', org)
            .order('occurred_on', { ascending: false })
            .order('created_at', { ascending: false })
            .range(a, b)
        ),
      ]);
      return {
        sales: deals.map(toSale),
        installments: installments.map(toInstallment),
        entries: entries.map(
          (e): FinancialEntry => ({
            id: String(e.id),
            kind: e.kind === 'receita' ? 'receita' : 'despesa',
            amount: num(e.amount),
            description: String(e.description ?? ''),
            category: str(e.category),
            occurredOn: String(e.occurred_on),
            receiptPath: str(e.receipt_path),
            dealId: str(e.deal_id),
            createdBy: str(e.created_by),
            createdAt: String(e.created_at),
          })
        ),
      };
    },
  });
}

/** Comissões de todos (somente gestor; RLS devolve só as próprias aos demais). */
export function useAllCommissions(enabled: boolean) {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: [...queryKeys.tag.all, 'commissions', organizationId],
    enabled: enabled && Boolean(organizationId),
    queryFn: async () => {
      const rows = await fetchAll((a, b) =>
        db()
          .from('commissions')
          .select('*')
          .eq('organization_id', organizationId as string)
          .order('generated_at', { ascending: false })
          .range(a, b)
      );
      return rows.map(toCommission);
    },
  });
}

// -----------------------------------------------------------------------------
// Venda (dados contratuais e parcelas) — usado no detalhe do negócio
// -----------------------------------------------------------------------------
export function useDealContract(dealId: string | null) {
  return useQuery({
    queryKey: queryKeys.tag.deal(dealId),
    enabled: Boolean(dealId),
    queryFn: async () => {
      const s = db();
      const [deal, installments] = await Promise.all([
        s.from('deals').select(SALE_SELECT).eq('id', dealId as string).maybeSingle(),
        s.from('deal_installments').select('*').eq('deal_id', dealId as string).order('number', { ascending: true }),
      ]);
      if (deal.error) throw deal.error;
      if (installments.error) throw installments.error;
      return {
        sale: deal.data ? toSale(deal.data as Record<string, unknown>) : null,
        installments: ((installments.data as Rows) ?? []).map(toInstallment),
      };
    },
  });
}

// -----------------------------------------------------------------------------
// Materiais
// -----------------------------------------------------------------------------
export type MaterialCategory =
  | 'contrato_intencao'
  | 'contrato_definitivo'
  | 'marketing'
  | 'script_venda'
  | 'planilha_modelo'
  | 'outro';

export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategory, string> = {
  contrato_intencao: 'Contrato pessoa física',
  contrato_definitivo: 'Contrato empresa',
  marketing: 'Marketing',
  script_venda: 'Script de venda',
  planilha_modelo: 'Tabela de preços',
  outro: 'Outro',
};

export interface Material {
  id: string;
  title: string;
  category: MaterialCategory;
  description: string | null;
  filePath: string | null;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  visibleToVendedor: boolean;
  visibleToSecretaria: boolean;
  createdAt: string;
}

export function useMaterials() {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: queryKeys.tag.materials(organizationId ?? null),
    enabled: Boolean(organizationId),
    queryFn: async (): Promise<Material[]> => {
      const { data, error } = await db()
        .from('materials')
        .select('*')
        .eq('organization_id', organizationId as string)
        .order('category', { ascending: true })
        .order('title', { ascending: true });
      if (error) throw error;
      return ((data as Rows) ?? []).map((m) => ({
        id: String(m.id),
        title: String(m.title),
        category: (m.category as MaterialCategory) ?? 'outro',
        description: str(m.description),
        filePath: str(m.file_path),
        fileName: str(m.file_name),
        mimeType: str(m.mime_type),
        fileSize: m.file_size === null ? null : num(m.file_size),
        visibleToVendedor: Boolean(m.visible_to_vendedor),
        visibleToSecretaria: Boolean(m.visible_to_secretaria),
        createdAt: String(m.created_at),
      }));
    },
  });
}

// -----------------------------------------------------------------------------
// Solicitações de direcionamento (P2 = B)
// -----------------------------------------------------------------------------
export interface AssignmentRequest {
  id: string;
  contactId: string;
  contactName: string;
  suggestedOwnerId: string;
  suggestedProductId: string | null;
  note: string | null;
  requestedBy: string | null;
  requestedAt: string;
}

export function usePendingRequests(enabled: boolean) {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: queryKeys.tag.requests(organizationId ?? null),
    enabled: enabled && Boolean(organizationId),
    queryFn: async (): Promise<AssignmentRequest[]> => {
      const { data, error } = await db()
        .from('lead_assignment_requests')
        .select('id, contact_id, suggested_owner_id, suggested_product_id, note, requested_by, requested_at, contacts(name)')
        .eq('organization_id', organizationId as string)
        .eq('status', 'pendente')
        .order('requested_at', { ascending: true });
      if (error) throw error;
      return ((data as Rows) ?? []).map((r) => ({
        id: String(r.id),
        contactId: String(r.contact_id),
        contactName: String((r.contacts as Record<string, unknown> | null)?.name ?? ''),
        suggestedOwnerId: String(r.suggested_owner_id),
        suggestedProductId: str(r.suggested_product_id),
        note: str(r.note),
        requestedBy: str(r.requested_by),
        requestedAt: String(r.requested_at),
      }));
    },
  });
}

/** Invalida todas as consultas do CRM Tag Saúde (e a régua) após uma escrita. */
export function useInvalidateTag() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.tag.all });
    void qc.invalidateQueries({ queryKey: queryKeys.tagLeads.all });
    void qc.invalidateQueries({ queryKey: queryKeys.deals.all });
  }, [qc]);
}

/** Mensagem amigável a partir de um erro do banco (regras dos triggers). */
export function dbErrorMessage(err: unknown, fallback: string): string {
  const msg = (err as { message?: string } | null)?.message ?? '';
  if (/row-level security|permission denied/i.test(msg)) return 'Sem permissão para esta ação';
  if (/duplicate key.*uq_lead_assignment_requests_pending/i.test(msg)) return 'Já existe uma solicitação pendente para este lead';
  if (/duplicate key/i.test(msg)) return 'Registro duplicado';
  if (msg && !/[{}]|violates|syntax|column|relation/i.test(msg)) return msg;
  return fallback;
}
