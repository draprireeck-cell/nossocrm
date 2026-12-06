'use client';
import React, { useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { appRole, isGestor } from '@/lib/auth/roles';
import { useAssignLead, useOrgMembersQuery, useRequestLeadTransfer } from '@/lib/query/hooks';
import type { Contact } from '@/types';

interface LeadTransferDialogProps {
  contact: Contact | null;
  onClose: () => void;
}

const field =
  'w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500';

/**
 * Encaminhar lead (gestor) ou solicitar encaminhamento (secretária).
 * Vendas em aberto e compromissos pendentes vão junto; vendas ganhas ficam
 * com o vendedor original.
 */
export const LeadTransferDialog: React.FC<LeadTransferDialogProps> = ({ contact, onClose }) => {
  const { profile } = useAuth();
  const { addToast, showToast } = useToast();
  const toast = addToast || showToast;
  const gestor = isGestor(profile?.role);
  const { data: members = [] } = useOrgMembersQuery();
  const assign = useAssignLead();
  const request = useRequestLeadTransfer();
  const [toOwnerId, setToOwnerId] = useState('');
  const [reason, setReason] = useState('');

  const sellers = useMemo(
    () => members.filter(m => appRole(m.role) !== 'secretaria' && m.id !== contact?.ownerId),
    [members, contact?.ownerId],
  );
  const currentOwner = members.find(m => m.id === contact?.ownerId)?.name;
  const busy = assign.isPending || request.isPending;

  if (!contact) return null;

  const close = () => {
    setToOwnerId('');
    setReason('');
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toOwnerId) return toast('Escolha o vendedor.', 'error');
    if (!gestor && reason.trim().length < 3) return toast('Informe o motivo da solicitação.', 'error');
    try {
      if (gestor) {
        await assign.mutateAsync({ contactId: contact.id, toOwnerId, reason: reason.trim() || undefined });
        toast('Lead encaminhado.', 'success');
      } else {
        await request.mutateAsync({ contactId: contact.id, toOwnerId, reason: reason.trim() });
        toast('Solicitação enviada ao gestor.', 'success');
      }
      close();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <Modal isOpen={!!contact} onClose={close} title={gestor ? 'Encaminhar lead' : 'Solicitar encaminhamento'} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <strong>{contact.name}</strong>
          <br />
          Responsável atual: {currentOwner || 'sem responsável'}
        </p>
        <div>
          <label htmlFor="transfer-to" className="block text-xs font-bold text-slate-500 uppercase mb-1">
            Vendedor <span aria-hidden="true">*</span>
          </label>
          <select id="transfer-to" required className={field} value={toOwnerId} onChange={e => setToOwnerId(e.target.value)}>
            <option value="">Selecione</option>
            {sellers.map(m => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="transfer-reason" className="block text-xs font-bold text-slate-500 uppercase mb-1">
            Motivo {!gestor && <span aria-hidden="true">*</span>}
          </label>
          <textarea
            id="transfer-reason"
            required={!gestor}
            maxLength={500}
            rows={3}
            className={field}
            placeholder={gestor ? 'Opcional' : 'Ex: lead de evento, região do vendedor'}
            value={reason}
            onChange={e => setReason(e.target.value)}
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Vendas em aberto e compromissos pendentes vão junto. Vendas ganhas e comissões ficam com o vendedor original.
          {!gestor && ' O gestor precisa aprovar.'}
        </p>
        <button
          type="submit"
          disabled={busy}
          className="w-full bg-primary-600 hover:bg-primary-500 disabled:opacity-60 text-white font-bold py-2.5 rounded-lg"
        >
          {busy ? 'Enviando...' : gestor ? 'Encaminhar' : 'Enviar ao gestor'}
        </button>
      </form>
    </Modal>
  );
};
