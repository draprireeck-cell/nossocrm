import React, { useState } from 'react';
import { Check, Loader2, Lock, Send, X } from 'lucide-react';
import type { Contact } from '@/types';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { canChangeOwner } from '@/lib/tag/regua';
import type { AssignmentRequest } from '@/features/tag/hooks/useTagData';
import { dbErrorMessage, useInvalidateTag } from '@/features/tag/hooks/useTagData';
import type { LeadAssignment, TeamMember, TeamProduct } from '../hooks/useLeadAssignments';
import { useAssignLead } from '../hooks/useLeadAssignments';

interface LeadAssignmentCellProps {
  contact: Contact;
  assignment?: LeadAssignment;
  sellers: TeamMember[];
  products: TeamProduct[];
  allowedBySeller: Record<string, string[]>;
  isGestor: boolean;
  /** Secretária pode solicitar direcionamento (decisão P2 = B). */
  canRequest?: boolean;
  pendingRequest?: AssignmentRequest;
}

const SELECT_CLASS =
  'w-full min-w-[11rem] max-w-[14rem] text-xs rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 px-2 py-1 disabled:opacity-50';

const BADGE_CLASS =
  'inline-flex w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider';

/**
 * CRM Tag Saúde — vendedor responsável, produto e etapa da régua de um lead.
 * Gestor direciona (troca permitida até Fechamento — P1) e decide solicitações;
 * secretária solicita direcionamento (P2); vendedor apenas visualiza.
 */
export const LeadAssignmentCell: React.FC<LeadAssignmentCellProps> = ({
  contact,
  assignment,
  sellers,
  products,
  allowedBySeller,
  isGestor,
  canRequest = false,
  pendingRequest,
}) => {
  const { addToast } = useToast();
  const { organizationId } = useAuth();
  const assign = useAssignLead();
  const invalidate = useInvalidateTag();
  const [deciding, setDeciding] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [reqOwner, setReqOwner] = useState('');
  const [reqProduct, setReqProduct] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [sending, setSending] = useState(false);

  const ownerId = assignment?.ownerId ?? contact.ownerId ?? null;
  const productId = assignment?.productId ?? null;
  const owner = sellers.find((s) => s.id === ownerId);
  const product = products.find((p) => p.id === productId);
  const nameOf = (id: string | null | undefined) => sellers.find((s) => s.id === id)?.name ?? '—';
  const productOf = (id: string | null | undefined) => products.find((p) => p.id === id)?.name ?? null;

  const productsFor = (sellerId: string | null): TeamProduct[] => {
    if (!sellerId) return [];
    const seller = sellers.find((s) => s.id === sellerId);
    if (seller?.role === 'admin') return products;
    const allowed = new Set(allowedBySeller[sellerId] ?? []);
    return products.filter((p) => allowed.has(p.id));
  };

  const submit = (nextOwner: string | null, nextProduct: string | null) => {
    assign.mutate(
      { contactId: contact.id, ownerId: nextOwner, productId: nextProduct },
      {
        onSuccess: () => addToast('Lead direcionado', 'success'),
        onError: (err: Error) => addToast(err.message, 'error'),
      }
    );
  };

  const decide = async (action: 'aprovar' | 'recusar') => {
    if (!pendingRequest) return;
    setDeciding(true);
    try {
      const res = await fetch(`/api/tag/leads/requests/${pendingRequest.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Não foi possível registrar a decisão');
      addToast(action === 'aprovar' ? 'Solicitação aprovada e lead direcionado' : 'Solicitação recusada', 'success');
      invalidate();
    } catch (err) {
      addToast((err as Error).message, 'error');
    } finally {
      setDeciding(false);
    }
  };

  const sendRequest = async () => {
    if (!supabase || !organizationId || !reqOwner) return;
    setSending(true);
    const { error } = await supabase.from('lead_assignment_requests').insert({
      organization_id: organizationId,
      contact_id: contact.id,
      suggested_owner_id: reqOwner,
      suggested_product_id: reqProduct || null,
      note: reqNote.trim() || null,
    });
    setSending(false);
    if (error) {
      addToast(dbErrorMessage(error, 'Não foi possível enviar a solicitação'), 'error');
      return;
    }
    addToast('Solicitação enviada ao gestor', 'success');
    setRequestOpen(false);
    setReqOwner('');
    setReqProduct('');
    setReqNote('');
    invalidate();
  };

  const stageBadge = assignment?.stageName ? (
    <span className={`${BADGE_CLASS} bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300`}>
      {assignment.isWon ? 'Venda concluída' : assignment.stageName}
    </span>
  ) : null;

  const requestInfo = pendingRequest ? (
    <div className="rounded-md border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 max-w-[14rem]">
      <div className="font-semibold">Solicitação pendente</div>
      <div>
        Sugerido: {nameOf(pendingRequest.suggestedOwnerId)}
        {productOf(pendingRequest.suggestedProductId) ? ` · ${productOf(pendingRequest.suggestedProductId)}` : ''}
      </div>
      {pendingRequest.note && <div className="italic opacity-80 truncate" title={pendingRequest.note}>“{pendingRequest.note}”</div>}
      {isGestor && (
        <div className="flex gap-1.5 mt-1.5">
          <button
            type="button"
            onClick={() => decide('aprovar')}
            disabled={deciding}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold disabled:opacity-50"
          >
            <Check className="h-3 w-3" /> Aprovar
          </button>
          <button
            type="button"
            onClick={() => decide('recusar')}
            disabled={deciding}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-500/40 font-semibold disabled:opacity-50"
          >
            <X className="h-3 w-3" /> Recusar
          </button>
        </div>
      )}
    </div>
  ) : null;

  // ---- Visão sem edição (vendedor / secretária) --------------------------------
  if (!isGestor) {
    const activeSellers = sellers.filter((s) => s.active && s.role === 'vendedor');
    return (
      <div className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
        <span>
          <span className="text-slate-400">Vendedor:</span> {owner?.name ?? (ownerId ? '—' : 'Aguardando direcionamento')}
        </span>
        {product && (
          <span>
            <span className="text-slate-400">Produto:</span> {product.name}
          </span>
        )}
        {stageBadge}
        {requestInfo}
        {canRequest && !ownerId && !pendingRequest && !requestOpen && (
          <button
            type="button"
            onClick={() => setRequestOpen(true)}
            className="inline-flex w-fit items-center gap-1 text-primary-600 dark:text-primary-400 font-semibold hover:underline"
          >
            <Send className="h-3 w-3" /> Solicitar direcionamento
          </button>
        )}
        {canRequest && requestOpen && (
          <div className="flex flex-col gap-1.5 p-2 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5">
            <label className="sr-only" htmlFor={`req-owner-${contact.id}`}>Vendedor sugerido</label>
            <select id={`req-owner-${contact.id}`} className={SELECT_CLASS} value={reqOwner} onChange={(e) => setReqOwner(e.target.value)}>
              <option value="">Vendedor sugerido…</option>
              {activeSellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`req-product-${contact.id}`}>Produto sugerido</label>
            <select id={`req-product-${contact.id}`} className={SELECT_CLASS} value={reqProduct} onChange={(e) => setReqProduct(e.target.value)}>
              <option value="">Produto (opcional)</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              className={SELECT_CLASS}
              placeholder="Observação (opcional)"
              value={reqNote}
              maxLength={300}
              onChange={(e) => setReqNote(e.target.value)}
              aria-label="Observação da solicitação"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={sendRequest}
                disabled={!reqOwner || sending}
                className="px-2 py-1 rounded bg-primary-600 text-white font-semibold disabled:opacity-50"
              >
                {sending ? 'Enviando…' : 'Enviar ao gestor'}
              </button>
              <button type="button" onClick={() => setRequestOpen(false)} className="px-2 py-1 rounded border border-slate-200 dark:border-white/10">
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Gestor ------------------------------------------------------------------
  const ownerOptions = sellers.filter((s) => s.active || s.id === ownerId);
  const availableProducts = productsFor(ownerId);
  const busy = assign.isPending;
  const ownerLocked = Boolean(assignment && ownerId && !canChangeOwner(assignment.stageOrder, assignment.isWon));

  return (
    <div className="flex flex-col gap-1.5">
      <label className="sr-only" htmlFor={`lead-owner-${contact.id}`}>Vendedor de {contact.name}</label>
      <select
        id={`lead-owner-${contact.id}`}
        className={SELECT_CLASS}
        value={ownerId ?? ''}
        disabled={busy || ownerLocked}
        title={ownerLocked ? 'Troca de vendedor permitida somente até a etapa Fechamento' : undefined}
        onChange={(e) => {
          const nextOwner = e.target.value || null;
          const keepProduct = productId && productsFor(nextOwner).some((p) => p.id === productId) ? productId : null;
          submit(nextOwner, keepProduct);
        }}
      >
        <option value="">Sem vendedor</option>
        {ownerOptions.map((s) => (
          <option key={s.id} value={s.id} disabled={!s.active}>
            {s.name}
            {s.role === 'admin' ? ' (gestor)' : ''}
            {!s.active ? ' (inativo)' : ''}
          </option>
        ))}
      </select>

      <label className="sr-only" htmlFor={`lead-product-${contact.id}`}>Produto de {contact.name}</label>
      <select
        id={`lead-product-${contact.id}`}
        className={SELECT_CLASS}
        value={productId ?? ''}
        disabled={busy || !ownerId || ownerLocked}
        title={!ownerId ? 'Escolha o vendedor primeiro' : undefined}
        onChange={(e) => submit(ownerId, e.target.value || null)}
      >
        <option value="">{ownerId ? 'Sem produto' : 'Produto…'}</option>
        {availableProducts.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        {product && !availableProducts.some((p) => p.id === product.id) && (
          <option value={product.id}>{product.name} (não liberado)</option>
        )}
      </select>

      <div className="flex items-center gap-2">
        {stageBadge}
        {ownerLocked && (
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400" title="Troca de vendedor permitida somente até a etapa Fechamento">
            <Lock className="h-3 w-3" /> vendedor fixo
          </span>
        )}
        {busy && <Loader2 className="h-3 w-3 animate-spin text-slate-400" aria-label="Salvando" />}
      </div>
      {requestInfo}
    </div>
  );
};
