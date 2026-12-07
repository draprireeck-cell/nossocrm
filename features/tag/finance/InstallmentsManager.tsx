'use client';

import React, { useState } from 'react';
import { Paperclip, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { formatBRL, formatDateBR, parseMoneyBR, todaySP } from '@/lib/tag/format';
import { addMonths, splitInstallments } from '@/lib/tag/installments';
import { DOCUMENTS_BUCKET, DOCUMENT_ACCEPT, documentPath, openTagFile, uploadTagFile } from '@/lib/tag/files';
import type { Installment, SaleRow } from '../hooks/useTagData';
import { dbErrorMessage, useInvalidateTag } from '../hooks/useTagData';
import { Badge, btnLink, btnPrimary, btnSecondary, inputClass, labelClass, tdClass, thClass } from '../components/ui';

/**
 * Parcelas de uma venda: planejamento, registro de pagamento com comprovante
 * e estorno. Gestor e secretária lançam; vendedor só consulta (P12).
 * A comissão (P5 = B) é apurada pelo banco quando a parcela é paga.
 */
export function InstallmentsManager({
  sale,
  installments,
  canEdit,
  canDelete,
}: {
  sale: SaleRow;
  installments: Installment[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const { organizationId } = useAuth();
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const [busy, setBusy] = useState(false);

  const planned = installments.reduce((s, i) => s + i.amount, 0);
  const paid = installments.filter((i) => i.paidOn).reduce((s, i) => s + Number(i.paidAmount ?? i.amount), 0);
  const remainingToPlan = Math.max(0, Math.round((sale.value - planned) * 100) / 100);

  // Planejamento
  const [count, setCount] = useState(1);
  const [firstDue, setFirstDue] = useState(todaySP());
  const [planAmount, setPlanAmount] = useState('');

  // Pagamento
  const [payingId, setPayingId] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(todaySP());
  const [paidAmount, setPaidAmount] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      addToast(ok, 'success');
      invalidate();
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível salvar'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const generate = () =>
    run(async () => {
      if (!supabase || !organizationId) throw new Error('Sessão expirada');
      const total = planAmount ? parseMoneyBR(planAmount) : remainingToPlan;
      if (!total || total <= 0) throw new Error('Informe o valor a parcelar');
      const n = Math.min(Math.max(1, count), 120);
      const start = installments.reduce((m, i) => Math.max(m, i.number), 0);
      const amounts = splitInstallments(total, n);
      const { error } = await supabase.from('deal_installments').insert(
        amounts.map((amount, i) => ({
          organization_id: organizationId,
          deal_id: sale.id,
          number: start + i + 1,
          amount,
          due_date: firstDue ? addMonths(firstDue, i) : null,
        }))
      );
      if (error) throw error;
      setPlanAmount('');
    }, 'Parcelas lançadas');

  const registerPayment = (inst: Installment) =>
    run(async () => {
      if (!supabase || !organizationId) throw new Error('Sessão expirada');
      const amount = paidAmount ? parseMoneyBR(paidAmount) : inst.amount;
      if (!amount || amount <= 0) throw new Error('Valor pago inválido');
      let receiptPath = inst.receiptPath;
      if (receipt) {
        receiptPath = await uploadTagFile(DOCUMENTS_BUCKET, documentPath(organizationId, 'installment', inst.id, receipt.name), receipt);
      }
      const { error } = await supabase
        .from('deal_installments')
        .update({ paid_on: paidOn, paid_amount: amount, receipt_path: receiptPath })
        .eq('id', inst.id);
      if (error) throw error;
      setPayingId(null);
      setReceipt(null);
      setPaidAmount('');
    }, 'Pagamento registrado');

  const revert = (inst: Installment) => {
    if (!window.confirm(`Estornar o pagamento da parcela ${inst.number}? A comissão pendente dessa parcela será removida.`)) return;
    void run(async () => {
      if (!supabase) throw new Error('Sessão expirada');
      const { error } = await supabase.from('deal_installments').update({ paid_on: null }).eq('id', inst.id);
      if (error) throw error;
    }, 'Pagamento estornado');
  };

  const remove = (inst: Installment) => {
    if (!window.confirm(`Excluir a parcela ${inst.number}?`)) return;
    void run(async () => {
      if (!supabase) throw new Error('Sessão expirada');
      const { error } = await supabase.from('deal_installments').delete().eq('id', inst.id);
      if (error) throw error;
    }, 'Parcela excluída');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-sm">
        <span>Valor da venda: <strong className="tabular-nums">{formatBRL(sale.value)}</strong></span>
        <span>Parcelado: <strong className="tabular-nums">{formatBRL(planned)}</strong></span>
        <span>Recebido: <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">{formatBRL(paid)}</strong></span>
        <span>Saldo: <strong className="tabular-nums">{formatBRL(Math.max(0, sale.value - paid))}</strong></span>
        {sale.value > 0 && paid >= sale.value && <Badge tone="positive">Quitado</Badge>}
      </div>

      {installments.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-100 dark:border-white/5">
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-white/5">
              <tr>
                <th className={thClass}>Nº</th>
                <th className={thClass}>Vencimento</th>
                <th className={thClass}>Valor</th>
                <th className={thClass}>Pagamento</th>
                <th className={thClass}>Comprovante</th>
                {canEdit && <th className={thClass}><span className="sr-only">Ações</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {installments.map((i) => (
                <React.Fragment key={i.id}>
                  <tr>
                    <td className={tdClass}>{i.number}</td>
                    <td className={tdClass}>{formatDateBR(i.dueDate)}</td>
                    <td className={`${tdClass} tabular-nums`}>{formatBRL(i.amount)}</td>
                    <td className={tdClass}>
                      {i.paidOn ? (
                        <Badge tone="positive">
                          {formatDateBR(i.paidOn)} · {formatBRL(i.paidAmount ?? i.amount)}
                        </Badge>
                      ) : i.dueDate && i.dueDate < todaySP() ? (
                        <Badge tone="negative">Vencida</Badge>
                      ) : (
                        <Badge>Em aberto</Badge>
                      )}
                    </td>
                    <td className={tdClass}>
                      {i.receiptPath ? (
                        <button type="button" className={btnLink} onClick={() => openTagFile(DOCUMENTS_BUCKET, i.receiptPath as string).catch((e) => addToast(e.message, 'error'))}>
                          <Paperclip className="h-3 w-3" /> Ver
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    {canEdit && (
                      <td className={`${tdClass} whitespace-nowrap`}>
                        {i.paidOn ? (
                          <button type="button" className={btnLink} disabled={busy} onClick={() => revert(i)}>
                            <RotateCcw className="h-3 w-3" /> Estornar
                          </button>
                        ) : (
                          <div className="flex gap-3">
                            <button
                              type="button"
                              className={btnLink}
                              onClick={() => {
                                setPayingId(payingId === i.id ? null : i.id);
                                setPaidOn(todaySP());
                                setPaidAmount('');
                                setReceipt(null);
                              }}
                            >
                              Registrar pagamento
                            </button>
                            {canDelete && (
                              <button type="button" className={`${btnLink} text-rose-600 dark:text-rose-400`} disabled={busy} onClick={() => remove(i)} aria-label={`Excluir parcela ${i.number}`}>
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                  {payingId === i.id && (
                    <tr className="bg-slate-50/60 dark:bg-white/[0.02]">
                      <td colSpan={6} className="px-4 py-3">
                        <div className="grid gap-3 sm:grid-cols-4 items-end">
                          <div>
                            <label className={labelClass} htmlFor={`pg-data-${i.id}`}>Data do pagamento</label>
                            <input id={`pg-data-${i.id}`} type="date" className={inputClass} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                          </div>
                          <div>
                            <label className={labelClass} htmlFor={`pg-valor-${i.id}`}>Valor pago (R$)</label>
                            <input id={`pg-valor-${i.id}`} className={inputClass} inputMode="decimal" placeholder={i.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
                          </div>
                          <div>
                            <label className={labelClass} htmlFor={`pg-comp-${i.id}`}>Comprovante</label>
                            <input id={`pg-comp-${i.id}`} type="file" accept={DOCUMENT_ACCEPT} className="text-xs" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
                          </div>
                          <div className="flex gap-2">
                            <button type="button" className={btnPrimary} disabled={busy || !paidOn} onClick={() => registerPayment(i)}>
                              Confirmar
                            </button>
                            <button type="button" className={btnSecondary} onClick={() => setPayingId(null)}>
                              Cancelar
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canEdit && (
        <div className="grid gap-3 sm:grid-cols-4 items-end rounded-lg border border-dashed border-slate-200 dark:border-white/10 p-3">
          <div>
            <label className={labelClass} htmlFor={`pl-valor-${sale.id}`}>Valor a parcelar (R$)</label>
            <input
              id={`pl-valor-${sale.id}`}
              className={inputClass}
              inputMode="decimal"
              placeholder={remainingToPlan.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              value={planAmount}
              onChange={(e) => setPlanAmount(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor={`pl-qtd-${sale.id}`}>Nº de parcelas</label>
            <input id={`pl-qtd-${sale.id}`} type="number" min={1} max={120} className={inputClass} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} />
          </div>
          <div>
            <label className={labelClass} htmlFor={`pl-venc-${sale.id}`}>1º vencimento (mensal)</label>
            <input id={`pl-venc-${sale.id}`} type="date" className={inputClass} value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
          </div>
          <button type="button" className={btnSecondary} disabled={busy || (!planAmount && remainingToPlan <= 0)} onClick={generate}>
            <Plus className="h-4 w-4" /> Lançar parcelas
          </button>
        </div>
      )}
    </div>
  );
}
