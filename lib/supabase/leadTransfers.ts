/**
 * Transferência e distribuição de leads (TAG Etapa 4).
 *
 * Toda troca de responsável passa por funções do banco (SECURITY DEFINER),
 * que conferem o papel, registram auditoria e levam junto as vendas em aberto
 * e os compromissos pendentes. A tabela não aceita escrita direta do cliente.
 */
import { supabase } from './client';

export type LeadTransferStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeadTransferRequest {
  id: string;
  contactId: string;
  contactName?: string;
  fromOwnerId: string | null;
  toOwnerId: string;
  requestedBy: string | null;
  kind: 'request' | 'direct';
  reason: string;
  status: LeadTransferStatus;
  decisionReason: string | null;
  createdAt: string;
}

interface DbLeadTransferRequest {
  id: string;
  contact_id: string;
  from_owner_id: string | null;
  to_owner_id: string;
  requested_by: string | null;
  kind: 'request' | 'direct';
  reason: string;
  status: LeadTransferStatus;
  decision_reason: string | null;
  created_at: string;
  contacts?: { name: string | null } | null;
}

const toRequest = (r: DbLeadTransferRequest): LeadTransferRequest => ({
  id: r.id,
  contactId: r.contact_id,
  contactName: r.contacts?.name ?? undefined,
  fromOwnerId: r.from_owner_id,
  toOwnerId: r.to_owner_id,
  requestedBy: r.requested_by,
  kind: r.kind,
  reason: r.reason,
  status: r.status,
  decisionReason: r.decision_reason,
  createdAt: r.created_at,
});

function client() {
  if (!supabase) throw new Error('Supabase não configurado');
  return supabase;
}

function rpcError(error: { message?: string } | null): Error | null {
  return error ? new Error(error.message || 'Erro ao processar a transferência') : null;
}

export const leadTransfersService = {
  async listPending(): Promise<LeadTransferRequest[]> {
    const { data, error } = await client()
      .from('lead_transfer_requests')
      .select('id, contact_id, from_owner_id, to_owner_id, requested_by, kind, reason, status, decision_reason, created_at, contacts(name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as DbLeadTransferRequest[]).map(toRequest);
  },

  /** Secretária (ou gestor) pede a transferência. Motivo obrigatório. */
  async request(contactId: string, toOwnerId: string, reason: string): Promise<string> {
    const { data, error } = await client().rpc('request_lead_transfer', {
      p_contact_id: contactId,
      p_to_owner_id: toOwnerId,
      p_reason: reason,
    });
    const err = rpcError(error);
    if (err) throw err;
    return data as string;
  },

  /** Gestor aprova; pode escolher outro vendedor de destino. */
  async approve(requestId: string, toOwnerId?: string): Promise<void> {
    const { error } = await client().rpc('approve_lead_transfer', {
      p_request_id: requestId,
      p_to_owner_id: toOwnerId ?? null,
    });
    const err = rpcError(error);
    if (err) throw err;
  },

  /** Gestor recusa. Motivo obrigatório. */
  async reject(requestId: string, reason: string): Promise<void> {
    const { error } = await client().rpc('reject_lead_transfer', {
      p_request_id: requestId,
      p_reason: reason,
    });
    const err = rpcError(error);
    if (err) throw err;
  },

  /** Quem pediu (ou o gestor) cancela uma solicitação pendente. */
  async cancel(requestId: string): Promise<void> {
    const { error } = await client().rpc('cancel_lead_transfer', { p_request_id: requestId });
    const err = rpcError(error);
    if (err) throw err;
  },

  /** Gestor encaminha direto (fica registrado como aprovado). */
  async assign(contactId: string, toOwnerId: string, reason?: string): Promise<void> {
    const { error } = await client().rpc('assign_lead', {
      p_contact_id: contactId,
      p_to_owner_id: toOwnerId,
      p_reason: reason ?? null,
    });
    const err = rpcError(error);
    if (err) throw err;
  },

  /** Gestor marca (ou desmarca) o CRM do médico como conferido. */
  async validateCrm(contactId: string, valid = true): Promise<void> {
    const { error } = await client().rpc('validate_lead_crm', {
      p_contact_id: contactId,
      p_valid: valid,
    });
    const err = rpcError(error);
    if (err) throw err;
  },
};
