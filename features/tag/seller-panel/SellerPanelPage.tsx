'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Download, FileText, Mail, MessageCircle, Package, Printer, Send, Share2, Wallet } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { COMMISSION_STATUS_LABELS, describeRule, projectedCommission } from '@/lib/tag/commission';
import { buildCsv, downloadFile, sheetFile, shareSheetOnWhatsApp } from '@/lib/tag/exportSheet';
import { formatBRL, formatDateBR, todaySP } from '@/lib/tag/format';
import { MATERIALS_BUCKET, openTagFile } from '@/lib/tag/files';
import {
  MATERIAL_CATEGORY_LABELS,
  dbErrorMessage,
  stageOrderMap,
  useInvalidateTag,
  useMaterials,
  useReguaStages,
  useSellerPanel,
  useTagTeam,
} from '../hooks/useTagData';
import {
  Badge,
  Card,
  Empty,
  Kpi,
  Loading,
  NoAccess,
  TagPage,
  btnLink,
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
  tdClass,
  thClass,
} from '../components/ui';

/**
 * Painel do vendedor: leads atribuídos, etapa, pagamento, comissões, produtos
 * liberados, mensagens do gestor e materiais. O gestor abre o painel de
 * qualquer vendedor com a mesma visão (?vendedor=<id>).
 */
export default function SellerPanelPage() {
  const { profile } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const isGestor = profile?.role === 'admin';
  const team = useTagTeam();
  const sellers = useMemo(() => (team.data ?? []).filter((m) => m.role === 'vendedor'), [team.data]);

  const requested = params.get('vendedor');
  const sellerId = isGestor ? requested || sellers[0]?.id || null : profile?.role === 'vendedor' ? profile.id : null;
  const seller = (team.data ?? []).find((m) => m.id === sellerId);

  const panel = useSellerPanel(sellerId);
  const stages = useReguaStages();
  const stageMap = stageOrderMap(stages.data);
  const materials = useMaterials();

  // Vendedor abriu o painel: mensagens não lidas passam a lidas.
  const unreadIds = useMemo(
    () => (profile?.id === sellerId ? (panel.data?.messages ?? []).filter((m) => !m.readAt).map((m) => m.id) : []),
    [panel.data?.messages, profile?.id, sellerId]
  );
  useEffect(() => {
    if (!supabase || unreadIds.length === 0) return;
    void supabase
      .from('seller_messages')
      .update({ read_at: new Date().toISOString() })
      .in('id', unreadIds)
      .then(() => invalidate());
  }, [unreadIds, invalidate]);

  const rows = useMemo(() => {
    const data = panel.data;
    if (!data) return [];
    return data.sales.map((s) => {
      const inst = data.installments.filter((i) => i.dealId === s.id);
      const paid = inst.filter((i) => i.paidOn).reduce((sum, i) => sum + Number(i.paidAmount ?? i.amount), 0);
      const next = inst
        .filter((i) => !i.paidOn)
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))[0];
      const stage = s.stageId ? stageMap.get(s.stageId) : undefined;
      const status = s.isLost ? 'Perdida' : s.contractSignedOn || s.isWon ? 'Venda concluída' : 'Em andamento';
      return { sale: s, stageName: stage?.name ?? '—', paid, balance: Math.max(0, s.value - paid), next, installments: inst.length, status };
    });
  }, [panel.data, stageMap]);

  const totals = useMemo(() => {
    const comm = panel.data?.commissions ?? [];
    return {
      leads: rows.length,
      active: rows.filter((r) => r.status === 'Em andamento').length,
      sales: rows.filter((r) => r.status === 'Venda concluída').length,
      received: rows.reduce((s, r) => s + r.paid, 0),
      pending: comm.filter((c) => c.status === 'pendente').reduce((s, c) => s + c.amount, 0),
      paidComm: comm.filter((c) => c.status === 'paga').reduce((s, c) => s + c.amount, 0),
    };
  }, [rows, panel.data?.commissions]);

  // ---- Meta mensal (definida pelo consultor em Equipe → ficha do vendedor) ---------
  const [goal, setGoal] = useState<{ sales: number | null; value: number | null } | null>(null);
  useEffect(() => {
    if (!supabase || !sellerId) return;
    let cancelled = false;
    void supabase
      .from('seller_details')
      .select('monthly_goal_sales, monthly_goal_value')
      .eq('seller_id', sellerId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const d = (data ?? {}) as { monthly_goal_sales?: number | null; monthly_goal_value?: number | string | null };
        setGoal({
          sales: d.monthly_goal_sales ?? null,
          value: d.monthly_goal_value === null || d.monthly_goal_value === undefined ? null : Number(d.monthly_goal_value),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [sellerId]);

  const month = useMemo(() => {
    const prefix = todaySP().slice(0, 7);
    const monthSales = rows.filter((r) => r.status === 'Venda concluída' && (r.sale.contractSignedOn ?? '').startsWith(prefix));
    return { sales: monthSales.length, value: monthSales.reduce((sum, r) => sum + r.sale.value, 0) };
  }, [rows]);

  const pct = (done: number, target: number | null | undefined) =>
    target && target > 0 ? `${Math.min(999, Math.round((done / target) * 100))}% da meta` : 'Sem meta definida';

  // ---- Exportação / impressão / WhatsApp ---------------------------------------
  const sheet = () => {
    const header = ['Lead', 'Segmento', 'Cidade', 'Telefone', 'Produto', 'Etapa', 'Situação', 'Valor (R$)', 'Recebido (R$)', 'Saldo (R$)', 'Próxima parcela'];
    const data = rows.map((r) => [
      r.sale.contactName,
      r.sale.specialty,
      r.sale.city,
      r.sale.phone,
      r.sale.productName,
      r.stageName,
      r.status,
      r.sale.value,
      r.paid,
      r.balance,
      r.next ? `${formatDateBR(r.next.dueDate)} · ${formatBRL(r.next.amount)}` : '',
    ]);
    const slug = (seller?.name ?? 'vendedor').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-');
    return sheetFile(`painel-${slug}-${todaySP()}.csv`, buildCsv(header, data));
  };

  // ---- Mensagens (gestor → vendedor) -------------------------------------------
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const sendMessage = async () => {
    if (!supabase || !profile?.organization_id || !sellerId) return;
    setSending(true);
    const { error } = await supabase.from('seller_messages').insert({
      organization_id: profile.organization_id,
      seller_id: sellerId,
      subject: subject.trim(),
      body: body.trim(),
    });
    setSending(false);
    if (error) {
      addToast(dbErrorMessage(error, 'Não foi possível enviar a mensagem'), 'error');
      return;
    }
    addToast('Mensagem registrada no painel do vendedor', 'success');
    setSubject('');
    setBody('');
    invalidate();
  };
  const mailto =
    seller?.email && subject.trim()
      ? `mailto:${encodeURIComponent(seller.email)}?subject=${encodeURIComponent(subject.trim())}&body=${encodeURIComponent(body.trim())}`
      : null;

  if (profile && !isGestor && profile.role !== 'vendedor') {
    return <NoAccess message="O painel é exclusivo do vendedor e do gestor." />;
  }

  const sellerMaterials = (materials.data ?? []).filter((m) => (isGestor ? m.visibleToVendedor : true));

  return (
    <TagPage
      title={seller ? `Painel de ${seller.name}` : 'Painel do vendedor'}
      subtitle={isGestor ? 'Mesma visão que o vendedor tem do próprio painel.' : 'Seus leads, pagamentos, comissões e materiais.'}
      actions={
        <>
          {isGestor && (
            <>
              <label className="sr-only" htmlFor="painel-vendedor">Vendedor</label>
              <select
                id="painel-vendedor"
                className={`${inputClass} w-auto`}
                value={sellerId ?? ''}
                onChange={(e) => router.replace(`/painel?vendedor=${e.target.value}`)}
              >
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {!s.active ? ' (inativo)' : ''}
                  </option>
                ))}
              </select>
            </>
          )}
          <button type="button" className={btnSecondary} onClick={() => window.print()} disabled={!rows.length}>
            <Printer className="h-4 w-4" /> Imprimir
          </button>
          <button type="button" className={btnSecondary} onClick={() => downloadFile(sheet())} disabled={!rows.length}>
            <Download className="h-4 w-4" /> Exportar planilha
          </button>
          <button
            type="button"
            className={btnSecondary}
            disabled={!rows.length}
            onClick={async () => {
              const mode = await shareSheetOnWhatsApp(sheet(), `Painel de ${seller?.name ?? 'vendedor'} — CRM Tag Saúde (${formatDateBR(todaySP())})`);
              if (mode === 'fallback') addToast('Planilha baixada. Anexe o arquivo na conversa do WhatsApp.', 'info');
            }}
          >
            <Share2 className="h-4 w-4" /> WhatsApp
          </button>
        </>
      }
    >
      {!sellerId && !team.isLoading && <Empty>Nenhum vendedor cadastrado.</Empty>}
      {(panel.isLoading || team.isLoading) && <Loading />}

      {panel.data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Kpi label="Leads atribuídos" value={totals.leads} />
            <Kpi label="Em andamento" value={totals.active} />
            <Kpi label="Vendas concluídas" value={totals.sales} tone="positive" />
            <Kpi label="Recebido" value={formatBRL(totals.received)} tone="positive" />
            <Kpi label="Comissão pendente" value={formatBRL(totals.pending)} tone="warning" hint="Paga no dia 5 do mês seguinte, depois da mensalidade paga." />
            <Kpi label="Comissão paga" value={formatBRL(totals.paidComm)} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Kpi
              label="Vendas no mês"
              value={goal?.sales ? `${month.sales} de ${goal.sales}` : month.sales}
              hint={pct(month.sales, goal?.sales)}
              tone={goal?.sales && month.sales >= goal.sales ? 'positive' : 'neutral'}
            />
            <Kpi
              label="Valor mensal vendido no mês"
              value={goal?.value ? `${formatBRL(month.value)} de ${formatBRL(goal.value)}` : formatBRL(month.value)}
              hint={pct(month.value, goal?.value)}
              tone={goal?.value && month.value >= goal.value ? 'positive' : 'neutral'}
            />
          </div>

          <Card title="Meus leads" icon={FileText} bodyClassName="p-0 overflow-x-auto">
            {rows.length === 0 ? (
              <div className="p-5"><Empty>Nenhum lead direcionado ainda.</Empty></div>
            ) : (
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-white/5">
                  <tr>
                    <th className={thClass}>Lead</th>
                    <th className={thClass}>Produto</th>
                    <th className={thClass}>Etapa</th>
                    <th className={thClass}>Contratos</th>
                    <th className={thClass}>Valor</th>
                    <th className={thClass}>Recebido</th>
                    <th className={thClass}>Próxima parcela</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {rows.map((r) => (
                    <tr key={r.sale.id}>
                      <td className={tdClass}>
                        <div className="font-semibold">{r.sale.contactName}</div>
                        <div className="text-xs text-slate-500">
                          {[r.sale.specialty, r.sale.city, r.sale.phone].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className={tdClass}>{r.sale.productName ?? '—'}</td>
                      <td className={tdClass}>
                        <Badge tone={r.status === 'Perdida' ? 'negative' : r.status === 'Venda concluída' ? 'positive' : 'neutral'}>
                          {r.status === 'Perdida' ? 'Perdida' : r.stageName}
                        </Badge>
                      </td>
                      <td className={`${tdClass} text-xs`}>
                        <div>Intenção: {r.sale.intentSignedOn ? formatDateBR(r.sale.intentSignedOn) : '—'}</div>
                        <div>Definitivo: {r.sale.contractSignedOn ? formatDateBR(r.sale.contractSignedOn) : '—'}</div>
                      </td>
                      <td className={`${tdClass} tabular-nums`}>{formatBRL(r.sale.value)}</td>
                      <td className={`${tdClass} tabular-nums`}>
                        {formatBRL(r.paid)}
                        {r.installments > 0 && <div className="text-xs text-slate-500">saldo {formatBRL(r.balance)}</div>}
                      </td>
                      <td className={`${tdClass} text-xs`}>
                        {r.next ? (
                          <>
                            {formatDateBR(r.next.dueDate)}
                            <div className="text-slate-500">{formatBRL(r.next.amount)}</div>
                          </>
                        ) : r.installments > 0 ? (
                          <Badge tone="positive">Quitado</Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Minhas comissões" icon={Wallet} className="lg:col-span-2" bodyClassName="p-0 overflow-x-auto">
              {panel.data.commissions.length === 0 ? (
                <div className="p-5">
                  <Empty>A comissão entra quando a mensalidade do cliente é paga e é paga no dia 5 do mês seguinte.</Empty>
                </div>
              ) : (
                <table className="w-full">
                  <thead className="bg-slate-50 dark:bg-white/5">
                    <tr>
                      <th className={thClass}>Lead</th>
                      <th className={thClass}>Base (pago)</th>
                      <th className={thClass}>Regra aplicada</th>
                      <th className={thClass}>Comissão</th>
                      <th className={thClass}>Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {panel.data.commissions.map((c) => (
                      <tr key={c.id}>
                        <td className={tdClass}>
                          {panel.data?.sales.find((s) => s.id === c.dealId)?.contactName ?? '—'}
                          <div className="text-xs text-slate-500">gerada em {formatDateBR(c.generatedAt)}</div>
                        </td>
                        <td className={`${tdClass} tabular-nums`}>{formatBRL(c.baseAmount)}</td>
                        <td className={`${tdClass} text-xs`}>{describeRule({ type: c.ruleType, value: c.ruleValue })}</td>
                        <td className={`${tdClass} tabular-nums font-semibold`}>{formatBRL(c.amount)}</td>
                        <td className={tdClass}>
                          <Badge tone={c.status === 'paga' ? 'positive' : 'warning'}>{COMMISSION_STATUS_LABELS[c.status]}</Badge>
                          {c.paidOn && <div className="text-xs text-slate-500 mt-1">{formatDateBR(c.paidOn)}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card title="Produtos liberados" icon={Package}>
              {panel.data.allowedProducts.length === 0 ? (
                <Empty>Nenhum produto liberado.</Empty>
              ) : (
                <ul className="space-y-3">
                  {panel.data.allowedProducts.map((p) => {
                    const rule = p.commissionType && p.commissionValue !== null ? { type: p.commissionType, value: p.commissionValue } : null;
                    return (
                      <li key={p.productId} className="rounded-lg border border-slate-100 dark:border-white/5 px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white">{p.name}</span>
                          <span className="text-sm tabular-nums">{formatBRL(p.price)}</span>
                        </div>
                        {p.description && <p className="text-xs text-slate-500 mt-0.5">{p.description}</p>}
                        <p className="text-xs text-slate-500 mt-1">
                          Comissão: {describeRule(rule)}
                          {rule && ` · prevista ${formatBRL(projectedCommission(rule, p.price))}`}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Mensagens do gestor" icon={MessageCircle}>
              {isGestor && seller && (
                <div className="mb-4 space-y-2 print:hidden">
                  <div>
                    <label className={labelClass} htmlFor="msg-assunto">Assunto</label>
                    <input id="msg-assunto" className={inputClass} value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="msg-texto">Mensagem</label>
                    <textarea id="msg-texto" className={`${inputClass} min-h-[90px]`} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btnPrimary} disabled={!subject.trim() || !body.trim() || sending} onClick={sendMessage}>
                      <Send className="h-4 w-4" /> Registrar no painel
                    </button>
                    {mailto && (
                      <a className={btnSecondary} href={mailto}>
                        <Mail className="h-4 w-4" /> Enviar também por e-mail
                      </a>
                    )}
                  </div>
                </div>
              )}
              {panel.data.messages.length === 0 ? (
                <Empty>Nenhuma mensagem.</Empty>
              ) : (
                <ul className="space-y-3 max-h-[420px] overflow-y-auto">
                  {panel.data.messages.map((m) => (
                    <li key={m.id} className="rounded-lg border border-slate-100 dark:border-white/5 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">{m.subject}</span>
                        <span className="text-xs text-slate-500">{formatDateBR(m.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line mt-1">{m.body}</p>
                      <div className="mt-1">{m.readAt ? <Badge>Lida</Badge> : <Badge tone="accent">Nova</Badge>}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Materiais de apoio" icon={FileText}>
              {sellerMaterials.length === 0 ? (
                <Empty>Nenhum material disponível.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-white/5">
                  {sellerMaterials.map((m) => (
                    <li key={m.id} className="py-2 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</div>
                        <div className="text-xs text-slate-500">{MATERIAL_CATEGORY_LABELS[m.category]}</div>
                      </div>
                      {m.filePath && (
                        <div className="flex gap-3 print:hidden">
                          <button type="button" className={btnLink} onClick={() => openTagFile(MATERIALS_BUCKET, m.filePath as string).catch((e) => addToast(e.message, 'error'))}>
                            Abrir
                          </button>
                          <button type="button" className={btnLink} onClick={() => openTagFile(MATERIALS_BUCKET, m.filePath as string, true).catch((e) => addToast(e.message, 'error'))}>
                            Baixar
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </TagPage>
  );
}
