'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { COMMISSION_STATUS_LABELS, describeRule } from '@/lib/tag/commission';
import { buildCsv, downloadFile, sheetFile } from '@/lib/tag/exportSheet';
import { formatBRL, formatDateBR, parseMoneyBR, todaySP } from '@/lib/tag/format';
import { DOCUMENTS_BUCKET, DOCUMENT_ACCEPT, documentPath, openTagFile, uploadTagFile } from '@/lib/tag/files';
import {
  dbErrorMessage,
  stageOrderMap,
  useAllCommissions,
  useFinanceData,
  useInvalidateTag,
  useReguaStages,
  useTagTeam,
} from '../hooks/useTagData';
import { InstallmentsManager } from './InstallmentsManager';
import {
  Badge,
  Card,
  Empty,
  Kpi,
  Loading,
  NoAccess,
  TagPage,
  Tabs,
  btnLink,
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
  tdClass,
  thClass,
} from '../components/ui';

type Tab = 'recebimentos' | 'lancamentos' | 'comissoes';

const CATEGORIES = ['Alimentação', 'Transporte', 'Hospedagem', 'Eventos', 'Marketing', 'Material', 'Outros'];

/**
 * Financeiro (P12): gestor vê e edita tudo; secretária lança e consulta
 * parcelas e lançamentos, sem acesso a comissões. Vendedor não acessa.
 */
export default function FinancePage() {
  const { profile } = useAuth();
  const isGestor = profile?.role === 'admin';
  const isSecretaria = profile?.role === 'secretaria';
  const [tab, setTab] = useState<Tab>('recebimentos');
  const finance = useFinanceData();
  const team = useTagTeam();
  const stages = useReguaStages();
  const commissions = useAllCommissions(isGestor);

  if (profile && !isGestor && !isSecretaria) {
    return <NoAccess message="O Financeiro é restrito ao gestor e à secretária." />;
  }

  return (
    <TagPage title="Financeiro" subtitle="Recebimentos das cotas, receitas e despesas operacionais. Valor vendido e valor recebido aparecem separados.">
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        items={[
          { id: 'recebimentos', label: 'Recebimentos de cotas' },
          { id: 'lancamentos', label: 'Receitas e despesas' },
          ...(isGestor ? [{ id: 'comissoes' as const, label: 'Comissões' }] : []),
        ]}
      />
      {finance.isLoading && <Loading />}
      {finance.error && <Empty>Não foi possível carregar o financeiro.</Empty>}
      {finance.data && tab === 'recebimentos' && (
        <Receivables data={finance.data} canDelete={isGestor} stageName={(id) => (id ? stageOrderMap(stages.data).get(id)?.name : undefined)} sellerName={(id) => team.data?.find((m) => m.id === id)?.name ?? '—'} />
      )}
      {finance.data && tab === 'lancamentos' && <Entries entries={finance.data.entries} isGestor={isGestor} authorName={(id) => team.data?.find((m) => m.id === id)?.name ?? '—'} />}
      {isGestor && tab === 'comissoes' && (
        <Commissions
          loading={commissions.isLoading}
          rows={commissions.data ?? []}
          leadName={(dealId) => finance.data?.sales.find((s) => s.id === dealId)?.contactName ?? '—'}
          sellerName={(id) => team.data?.find((m) => m.id === id)?.name ?? '—'}
        />
      )}
    </TagPage>
  );
}

// -----------------------------------------------------------------------------
function Receivables({
  data,
  canDelete,
  stageName,
  sellerName,
}: {
  data: NonNullable<ReturnType<typeof useFinanceData>['data']>;
  canDelete: boolean;
  stageName: (id: string | null) => string | undefined;
  sellerName: (id: string | null) => string;
}) {
  const [query, setQuery] = useState('');
  const [onlySold, setOnlySold] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.sales
      .filter((s) => !onlySold || s.contractSignedOn || s.isWon || data.installments.some((i) => i.dealId === s.id))
      .filter((s) => !q || s.contactName.toLowerCase().includes(q) || (s.productName ?? '').toLowerCase().includes(q))
      .map((s) => {
        const inst = data.installments.filter((i) => i.dealId === s.id);
        const paid = inst.filter((i) => i.paidOn).reduce((sum, i) => sum + Number(i.paidAmount ?? i.amount), 0);
        const overdue = inst.filter((i) => !i.paidOn && i.dueDate && i.dueDate < todaySP()).length;
        return { sale: s, inst, paid, overdue };
      });
  }, [data, query, onlySold]);

  const totals = rows.reduce(
    (acc, r) => ({ sold: acc.sold + (r.sale.contractSignedOn || r.sale.isWon ? r.sale.value : 0), received: acc.received + r.paid, overdue: acc.overdue + r.overdue }),
    { sold: 0, received: 0, overdue: 0 }
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Valor vendido" value={formatBRL(totals.sold)} hint="Contratos definitivos assinados" />
        <Kpi label="Valor recebido" value={formatBRL(totals.received)} tone="positive" />
        <Kpi label="A receber" value={formatBRL(Math.max(0, totals.sold - totals.received))} tone="warning" />
        <Kpi label="Parcelas vencidas" value={totals.overdue} tone={totals.overdue ? 'negative' : 'neutral'} />
      </div>
      <Card
        bodyClassName="p-0"
        title="Vendas e parcelas"
        actions={
          <>
            <input className={`${inputClass} w-56`} placeholder="Buscar lead ou produto" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar" />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
              <input type="checkbox" checked={onlySold} onChange={(e) => setOnlySold(e.target.checked)} /> Só vendas concluídas
            </label>
          </>
        }
      >
        {rows.length === 0 ? (
          <div className="p-5">
            <Empty>{onlySold ? 'Nenhuma venda com contrato definitivo. Desmarque o filtro para lançar parcelas antecipadas.' : 'Nenhuma venda encontrada.'}</Empty>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {rows.map((r) => (
              <li key={r.sale.id}>
                <button
                  type="button"
                  onClick={() => setOpen(open === r.sale.id ? null : r.sale.id)}
                  className="w-full grid grid-cols-12 gap-3 items-center px-5 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                  aria-expanded={open === r.sale.id}
                >
                  <span className="col-span-4 flex items-center gap-2">
                    {open === r.sale.id ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-white">{r.sale.contactName}</span>
                      <span className="block text-xs text-slate-500">{r.sale.productName ?? 'Sem produto'} · {sellerName(r.sale.ownerId)}</span>
                    </span>
                  </span>
                  <span className="col-span-2 text-xs">
                    <Badge tone={r.sale.contractSignedOn ? 'positive' : 'neutral'}>{stageName(r.sale.stageId) ?? '—'}</Badge>
                  </span>
                  <span className="col-span-2 text-sm tabular-nums">{formatBRL(r.sale.value)}</span>
                  <span className="col-span-2 text-sm tabular-nums text-emerald-600 dark:text-emerald-400">{formatBRL(r.paid)}</span>
                  <span className="col-span-2 text-xs text-slate-500">
                    {r.inst.length ? `${r.inst.filter((i) => i.paidOn).length}/${r.inst.length} parcelas` : 'Sem parcelas'}
                    {r.overdue > 0 && <span className="ml-2"><Badge tone="negative">{r.overdue} vencida(s)</Badge></span>}
                  </span>
                </button>
                {open === r.sale.id && (
                  <div className="px-5 pb-5">
                    <InstallmentsManager sale={r.sale} installments={r.inst} canEdit canDelete={canDelete} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// -----------------------------------------------------------------------------
function Entries({
  entries,
  isGestor,
  authorName,
}: {
  entries: NonNullable<ReturnType<typeof useFinanceData>['data']>['entries'];
  isGestor: boolean;
  authorName: (id: string | null) => string;
}) {
  const { organizationId } = useAuth();
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const [month, setMonth] = useState(todaySP().slice(0, 7));
  const [kind, setKind] = useState<'despesa' | 'receita'>('despesa');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [occurredOn, setOccurredOn] = useState(todaySP());
  const [receipt, setReceipt] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const visible = entries.filter((e) => !month || e.occurredOn.startsWith(month));
  const income = visible.filter((e) => e.kind === 'receita').reduce((s, e) => s + e.amount, 0);
  const expense = visible.filter((e) => e.kind === 'despesa').reduce((s, e) => s + e.amount, 0);

  const save = async () => {
    const value = parseMoneyBR(amount);
    if (!supabase || !organizationId) return;
    if (!value || value <= 0) return addToast('Informe um valor válido', 'error');
    if (!description.trim()) return addToast('Informe o destino ou a finalidade', 'error');
    setSaving(true);
    try {
      let receiptPath: string | null = null;
      if (receipt) {
        receiptPath = await uploadTagFile(DOCUMENTS_BUCKET, documentPath(organizationId, 'finance', crypto.randomUUID(), receipt.name), receipt);
      }
      const { error } = await supabase.from('financial_entries').insert({
        organization_id: organizationId,
        kind,
        amount: value,
        description: description.trim(),
        category: category || null,
        occurred_on: occurredOn,
        receipt_path: receiptPath,
      });
      if (error) throw error;
      addToast('Lançamento registrado', 'success');
      setAmount('');
      setDescription('');
      setCategory('');
      setReceipt(null);
      setFileKey((k) => k + 1);
      invalidate();
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível registrar o lançamento'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    if (!supabase || !window.confirm('Excluir este lançamento? A exclusão fica registrada na auditoria.')) return;
    const { error } = await supabase.from('financial_entries').delete().eq('id', id);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível excluir'), 'error');
    addToast('Lançamento excluído', 'success');
    invalidate();
  };

  const exportCsv = () => {
    const csv = buildCsv(
      ['Data', 'Tipo', 'Valor (R$)', 'Destino/finalidade', 'Categoria', 'Registrado por', 'Comprovante'],
      visible.map((e) => [formatDateBR(e.occurredOn), e.kind === 'receita' ? 'Receita' : 'Despesa', e.amount, e.description, e.category, authorName(e.createdBy), e.receiptPath ? 'Sim' : 'Não'])
    );
    downloadFile(sheetFile(`financeiro-${month || 'geral'}.csv`, csv));
  };

  return (
    <div className="space-y-4">
      <Card title="Novo lançamento" icon={Plus} bodyClassName="grid gap-3 md:grid-cols-6 items-end">
        <div>
          <label className={labelClass} htmlFor="fin-tipo">Tipo</label>
          <select id="fin-tipo" className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as 'despesa' | 'receita')}>
            <option value="despesa">Despesa</option>
            <option value="receita">Receita</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="fin-valor">Valor (R$)</label>
          <input id="fin-valor" className={inputClass} inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label className={labelClass} htmlFor="fin-desc">Destino / finalidade</label>
          <input id="fin-desc" className={inputClass} maxLength={300} placeholder="Ex.: almoço com lead, transporte para reunião" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="fin-cat">Categoria</label>
          <select id="fin-cat" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">—</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="fin-data">Data</label>
          <input id="fin-data" type="date" className={inputClass} value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} />
        </div>
        <div className="md:col-span-4">
          <label className={labelClass} htmlFor="fin-comp">Comprovante (PDF, JPG, PNG, DOC)</label>
          <input key={fileKey} id="fin-comp" type="file" accept={DOCUMENT_ACCEPT} className="text-xs" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button type="button" className={btnPrimary} disabled={saving} onClick={save}>
            {saving ? 'Salvando…' : 'Registrar lançamento'}
          </button>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Receitas" value={formatBRL(income)} tone="positive" />
        <Kpi label="Despesas" value={formatBRL(expense)} tone="negative" />
        <Kpi label="Saldo" value={formatBRL(income - expense)} />
      </div>

      <Card
        title="Lançamentos"
        bodyClassName="p-0 overflow-x-auto"
        actions={
          <>
            <input type="month" className={`${inputClass} w-44`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mês" />
            <button type="button" className={btnSecondary} onClick={exportCsv} disabled={!visible.length}>
              <Download className="h-4 w-4" /> Exportar
            </button>
          </>
        }
      >
        {visible.length === 0 ? (
          <div className="p-5"><Empty>Nenhum lançamento no período.</Empty></div>
        ) : (
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-white/5">
              <tr>
                <th className={thClass}>Data</th>
                <th className={thClass}>Tipo</th>
                <th className={thClass}>Valor</th>
                <th className={thClass}>Destino / finalidade</th>
                <th className={thClass}>Categoria</th>
                <th className={thClass}>Registrado por</th>
                <th className={thClass}>Comprovante</th>
                {isGestor && <th className={thClass}><span className="sr-only">Ações</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {visible.map((e) => (
                <tr key={e.id}>
                  <td className={tdClass}>{formatDateBR(e.occurredOn)}</td>
                  <td className={tdClass}><Badge tone={e.kind === 'receita' ? 'positive' : 'negative'}>{e.kind === 'receita' ? 'Receita' : 'Despesa'}</Badge></td>
                  <td className={`${tdClass} tabular-nums`}>{formatBRL(e.amount)}</td>
                  <td className={tdClass}>{e.description}</td>
                  <td className={tdClass}>{e.category ?? '—'}</td>
                  <td className={tdClass}>{authorName(e.createdBy)}</td>
                  <td className={tdClass}>
                    {e.receiptPath ? (
                      <button type="button" className={btnLink} onClick={() => openTagFile(DOCUMENTS_BUCKET, e.receiptPath as string).catch((err) => addToast(err.message, 'error'))}>
                        <Paperclip className="h-3 w-3" /> Ver
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                  {isGestor && (
                    <td className={tdClass}>
                      <button type="button" className={`${btnLink} text-rose-600 dark:text-rose-400`} onClick={() => remove(e.id)} aria-label="Excluir lançamento">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// -----------------------------------------------------------------------------
function Commissions({
  loading,
  rows,
  leadName,
  sellerName,
}: {
  loading: boolean;
  rows: NonNullable<ReturnType<typeof useAllCommissions>['data']>;
  leadName: (dealId: string) => string;
  sellerName: (id: string) => string;
}) {
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const [status, setStatus] = useState<'todas' | 'pendente' | 'paga'>('pendente');
  const visible = rows.filter((c) => status === 'todas' || c.status === status);
  const pending = rows.filter((c) => c.status === 'pendente').reduce((s, c) => s + c.amount, 0);
  const paid = rows.filter((c) => c.status === 'paga').reduce((s, c) => s + c.amount, 0);

  const setPaid = async (id: string, next: 'paga' | 'pendente') => {
    if (!supabase) return;
    if (next === 'pendente' && !window.confirm('Estornar o pagamento desta comissão?')) return;
    const { error } = await supabase.from('commissions').update({ status: next }).eq('id', id);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível atualizar a comissão'), 'error');
    addToast(next === 'paga' ? 'Comissão marcada como paga' : 'Pagamento da comissão estornado', 'success');
    invalidate();
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Geradas" value={formatBRL(pending + paid)} />
        <Kpi label="Pendentes" value={formatBRL(pending)} tone="warning" />
        <Kpi label="Pagas" value={formatBRL(paid)} tone="positive" />
      </div>
      <Card
        title="Comissões por parcela recebida"
        bodyClassName="p-0 overflow-x-auto"
        actions={
          <select className={`${inputClass} w-40`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Situação">
            <option value="pendente">Pendentes</option>
            <option value="paga">Pagas</option>
            <option value="todas">Todas</option>
          </select>
        }
      >
        {visible.length === 0 ? (
          <div className="p-5"><Empty>Nenhuma comissão nesta situação.</Empty></div>
        ) : (
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-white/5">
              <tr>
                <th className={thClass}>Vendedor</th>
                <th className={thClass}>Lead</th>
                <th className={thClass}>Base (pago)</th>
                <th className={thClass}>Regra (congelada)</th>
                <th className={thClass}>Comissão</th>
                <th className={thClass}>Situação</th>
                <th className={thClass}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {visible.map((c) => (
                <tr key={c.id}>
                  <td className={`${tdClass} font-semibold`}>{sellerName(c.sellerId)}</td>
                  <td className={tdClass}>
                    {leadName(c.dealId)}
                    <div className="text-xs text-slate-500">gerada em {formatDateBR(c.generatedAt)}</div>
                  </td>
                  <td className={`${tdClass} tabular-nums`}>{formatBRL(c.baseAmount)}</td>
                  <td className={`${tdClass} text-xs`}>{describeRule({ type: c.ruleType, value: c.ruleValue })}</td>
                  <td className={`${tdClass} tabular-nums font-semibold`}>{formatBRL(c.amount)}</td>
                  <td className={tdClass}>
                    <Badge tone={c.status === 'paga' ? 'positive' : 'warning'}>{COMMISSION_STATUS_LABELS[c.status]}</Badge>
                    {c.paidOn && <div className="text-xs text-slate-500 mt-1">{formatDateBR(c.paidOn)}</div>}
                  </td>
                  <td className={tdClass}>
                    {c.status === 'pendente' ? (
                      <button type="button" className={btnLink} onClick={() => setPaid(c.id, 'paga')}>Marcar como paga</button>
                    ) : (
                      <button type="button" className={btnLink} onClick={() => setPaid(c.id, 'pendente')}>Estornar</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
