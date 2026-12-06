'use client';
import React, { useState } from 'react';
import { ArrowRightLeft, Check, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { isGestor } from '@/lib/auth/roles';
import {
  useApproveLeadTransfer,
  useCancelLeadTransfer,
  useOrgMembersQuery,
  usePendingLeadTransfersQuery,
  useRejectLeadTransfer,
} from '@/lib/query/hooks';

/**
 * Solicitações de encaminhamento pendentes.
 * Gestor: aprova ou recusa (motivo obrigatório). Secretária: acompanha e cancela as próprias.
 */
export const PendingTransfersPanel: React.FC = () => {
  const { profile } = useAuth();
  const { addToast, showToast } = useToast();
  const toast = addToast || showToast;
  const gestor = isGestor(profile?.role);
  const { data: pending = [] } = usePendingLeadTransfersQuery();
  const { data: members = [] } = useOrgMembersQuery();
  const approve = useApproveLeadTransfer();
  const reject = useRejectLeadTransfer();
  const cancel = useCancelLeadTransfer();
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  if (!pending.length) return null;
  const nameOf = (id: string | null) => (id ? members.find(m => m.id === id)?.name ?? '—' : 'sem responsável');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast(ok, 'success');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <section
      aria-label="Encaminhamentos pendentes"
      className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4"
    >
      <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white mb-3">
        <ArrowRightLeft size={16} aria-hidden="true" />
        {gestor ? 'Encaminhamentos aguardando sua aprovação' : 'Suas solicitações aguardando o gestor'} ({pending.length})
      </h2>
      <ul className="space-y-2">
        {pending.map(r => (
          <li key={r.id} className="rounded-lg bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900 dark:text-white">{r.contactName || 'Lead'}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {nameOf(r.fromOwnerId)} → <strong>{nameOf(r.toOwnerId)}</strong> · pedido por {nameOf(r.requestedBy)}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">Motivo: {r.reason}</p>
              </div>
              <div className="flex gap-2">
                {gestor ? (
                  <>
                    <button
                      type="button"
                      disabled={approve.isPending}
                      onClick={() => run(() => approve.mutateAsync({ requestId: r.id }), 'Encaminhamento aprovado.')}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary-600 hover:bg-primary-500 text-white text-xs font-medium"
                    >
                      <Check size={14} aria-hidden="true" /> Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRejectingId(r.id); setRejectReason(''); }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium"
                    >
                      <X size={14} aria-hidden="true" /> Recusar
                    </button>
                  </>
                ) : (
                  r.requestedBy === profile?.id && (
                    <button
                      type="button"
                      onClick={() => run(() => cancel.mutateAsync(r.id), 'Solicitação cancelada.')}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium"
                    >
                      Cancelar
                    </button>
                  )
                )}
              </div>
            </div>
            {rejectingId === r.id && (
              <form
                className="mt-3 flex gap-2"
                onSubmit={e => {
                  e.preventDefault();
                  if (rejectReason.trim().length < 3) return toast('Informe o motivo da recusa.', 'error');
                  run(() => reject.mutateAsync({ requestId: r.id, reason: rejectReason.trim() }), 'Solicitação recusada.')
                    .then(() => setRejectingId(null));
                }}
              >
                <label htmlFor={`reject-${r.id}`} className="sr-only">Motivo da recusa</label>
                <input
                  id={`reject-${r.id}`}
                  autoFocus
                  required
                  maxLength={500}
                  placeholder="Motivo da recusa"
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  className="flex-1 bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary-500 dark:text-white"
                />
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium">
                  Confirmar recusa
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
