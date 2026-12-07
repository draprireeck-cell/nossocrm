import React from 'react';
import { Loader2 } from 'lucide-react';
import type { Contact } from '@/types';
import { useToast } from '@/context/ToastContext';
import type { LeadAssignment, TeamMember, TeamProduct } from '../hooks/useLeadAssignments';
import { useAssignLead } from '../hooks/useLeadAssignments';

interface LeadAssignmentCellProps {
  contact: Contact;
  assignment?: LeadAssignment;
  sellers: TeamMember[];
  products: TeamProduct[];
  allowedBySeller: Record<string, string[]>;
  isGestor: boolean;
}

const SELECT_CLASS =
  'w-full min-w-[11rem] max-w-[14rem] text-xs rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 px-2 py-1 disabled:opacity-50';

/**
 * CRM TAG — vendedor responsável, produto e etapa da régua de um lead.
 * Gestor edita (direcionamento); demais perfis apenas visualizam.
 */
export const LeadAssignmentCell: React.FC<LeadAssignmentCellProps> = ({
  contact,
  assignment,
  sellers,
  products,
  allowedBySeller,
  isGestor,
}) => {
  const { addToast } = useToast();
  const assign = useAssignLead();

  const ownerId = assignment?.ownerId ?? contact.ownerId ?? null;
  const productId = assignment?.productId ?? null;
  const owner = sellers.find((s) => s.id === ownerId);
  const product = products.find((p) => p.id === productId);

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

  const stageBadge = assignment?.stageName ? (
    <span className="inline-flex w-fit px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
      {assignment.isWon ? 'Venda concluída' : assignment.stageName}
    </span>
  ) : null;

  if (!isGestor) {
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
      </div>
    );
  }

  const ownerOptions = sellers.filter((s) => s.active || s.id === ownerId);
  const availableProducts = productsFor(ownerId);
  const busy = assign.isPending;

  return (
    <div className="flex flex-col gap-1.5">
      <label className="sr-only" htmlFor={`lead-owner-${contact.id}`}>Vendedor de {contact.name}</label>
      <select
        id={`lead-owner-${contact.id}`}
        className={SELECT_CLASS}
        value={ownerId ?? ''}
        disabled={busy}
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
        disabled={busy || !ownerId}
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
        {busy && <Loader2 className="h-3 w-3 animate-spin text-slate-400" aria-label="Salvando" />}
      </div>
    </div>
  );
};
