'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, BarChart3, Clock, Target, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { computeTagDashboard, SITUATION_LABELS, type LeadSituation } from '@/lib/tag/dashboard';
import { formatBRL, formatPercent, todaySP } from '@/lib/tag/format';
import { REGUA_STAGES } from '@/lib/tag/regua';
import { useTagDashboardData } from '../hooks/useTagData';
import { Badge, Card, Empty, Kpi, Loading, NoAccess, TagPage, inputClass, labelClass, tdClass, thClass } from '../components/ui';

type PeriodPreset = 'mes' | 'mes_anterior' | 'trimestre' | 'ano' | 'tudo' | 'personalizado';

function presetRange(preset: PeriodPreset, today: string): { from: string | null; to: string | null } {
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  switch (preset) {
    case 'mes':
      return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${lastDay(y, m)}` };
    case 'mes_anterior': {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${lastDay(py, pm)}` };
    }
    case 'trimestre': {
      const q = Math.floor((m - 1) / 3) * 3 + 1;
      return { from: `${y}-${pad(q)}-01`, to: `${y}-${pad(q + 2)}-${lastDay(y, q + 2)}` };
    }
    case 'ano':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    default:
      return { from: null, to: null };
  }
}

/** Dashboard geral do gestor (tela inicial do gestor). */
export default function TagDashboardPage() {
  const { profile } = useAuth();
  const { input, isLoading, error } = useTagDashboardData();
  const today = todaySP();

  const [preset, setPreset] = useState<PeriodPreset>('mes');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [productId, setProductId] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [source, setSource] = useState('');
  const [situation, setSituation] = useState<LeadSituation | ''>('');
  const [staleDays, setStaleDays] = useState(7);

  const range = preset === 'personalizado' ? { from: customFrom || null, to: customTo || null } : presetRange(preset, today);

  const result = useMemo(
    () =>
      input
        ? computeTagDashboard(input, {
            ...range,
            sellerId: sellerId || null,
            productId: productId || null,
            specialty: specialty || null,
            source: source || null,
            situation: situation || null,
            staleDays,
            now: new Date(),
          })
        : null,
    [input, range.from, range.to, sellerId, productId, specialty, source, situation, staleDays]
  );

  if (profile && profile.role !== 'admin') {
    return <NoAccess message="O dashboard consolidado é exclusivo do gestor." />;
  }

  return (
    <TagPage title="Dashboard" subtitle="Desempenho consolidado da equipe comercial · valores em R$ · fuso de São Paulo">
      <Card bodyClassName="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <div className="col-span-2">
          <label className={labelClass} htmlFor="f-periodo">Período</label>
          <select id="f-periodo" className={inputClass} value={preset} onChange={(e) => setPreset(e.target.value as PeriodPreset)}>
            <option value="mes">Este mês</option>
            <option value="mes_anterior">Mês anterior</option>
            <option value="trimestre">Este trimestre</option>
            <option value="ano">Este ano</option>
            <option value="tudo">Todo o período</option>
            <option value="personalizado">Personalizado</option>
          </select>
          {preset === 'personalizado' && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input type="date" aria-label="De" className={inputClass} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              <input type="date" aria-label="Até" className={inputClass} value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </div>
          )}
        </div>
        <div>
          <label className={labelClass} htmlFor="f-vendedor">Vendedor</label>
          <select id="f-vendedor" className={inputClass} value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
            <option value="">Todos</option>
            {input?.sellers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-produto">Produto</label>
          <select id="f-produto" className={inputClass} value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Todos</option>
            {input?.products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-esp">Especialidade</label>
          <select id="f-esp" className={inputClass} value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
            <option value="">Todas</option>
            {result?.options.specialties.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-origem">Origem</label>
          <select id="f-origem" className={inputClass} value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Todas</option>
            {result?.options.sources.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-sit">Situação</label>
          <select id="f-sit" className={inputClass} value={situation} onChange={(e) => setSituation(e.target.value as LeadSituation | '')}>
            <option value="">Todas</option>
            {(Object.keys(SITUATION_LABELS) as LeadSituation[]).map((k) => (
              <option key={k} value={k}>{SITUATION_LABELS[k]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-parado">Parado há (dias)</label>
          <input
            id="f-parado"
            type="number"
            min={1}
            max={180}
            className={inputClass}
            value={staleDays}
            onChange={(e) => setStaleDays(Math.max(1, Number(e.target.value) || 1))}
          />
        </div>
      </Card>

      {isLoading && <Loading />}
      {error && <Empty>Não foi possível carregar os indicadores.</Empty>}

      {result && (
        <>
          <Card title="Funil" icon={BarChart3} bodyClassName="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <Kpi label="Leads cadastrados" value={result.funnel.registered} hint={`${result.funnel.newInPeriod} novos no período`} />
            <Kpi label="Aguardando direcionamento" value={result.funnel.awaitingAssignment} tone={result.funnel.awaitingAssignment ? 'warning' : 'neutral'} />
            <Kpi label="Sem contato" value={result.funnel.noContact} hint="Etapa Contato sem atividade concluída" />
            <Kpi label="Em atendimento" value={result.funnel.inService} hint="Contato e Reunião" />
            <Kpi label="Em negociação" value={result.funnel.negotiating} hint="Proposta e Fechamento" />
            <Kpi label="Propostas" value={result.funnel.proposals} />
            <Kpi label="Vendas concluídas" value={result.funnel.sales} tone="positive" hint="Contrato definitivo assinado" />
            <Kpi label="Perdidas" value={result.funnel.lost} tone={result.funnel.lost ? 'negative' : 'neutral'} />
            <Kpi label="Conversão" value={formatPercent(result.conversion)} tone="accent" hint="Vendas ÷ leads direcionados" />
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Valores" icon={Target} bodyClassName="grid gap-3">
              <Kpi label="Valor vendido" value={formatBRL(result.values.sold)} />
              <Kpi label="Valor recebido" value={formatBRL(result.values.received)} tone="positive" />
              <Kpi label="A receber (vendas concluídas)" value={formatBRL(result.values.receivable)} tone="warning" />
            </Card>
            <Card title="Comissões" icon={Users} bodyClassName="grid gap-3">
              <Kpi label="Geradas" value={formatBRL(result.commissions.generated)} hint="Apuradas a cada parcela recebida" />
              <Kpi label="Pendentes" value={formatBRL(result.commissions.pending)} tone="warning" />
              <Kpi label="Pagas" value={formatBRL(result.commissions.paid)} tone="positive" />
            </Card>
            <Card title="Pendências" icon={AlertTriangle} bodyClassName="grid gap-3">
              <Kpi label="Atividades vencidas" value={result.pendencies.overdueActivities} tone={result.pendencies.overdueActivities ? 'negative' : 'neutral'} />
              <Kpi label={`Leads parados há +${staleDays} dias`} value={result.pendencies.staleLeads} tone={result.pendencies.staleLeads ? 'warning' : 'neutral'} />
              <Kpi
                label="Direcionamentos aguardando aprovação"
                value={result.pendencies.pendingRequests}
                tone={result.pendencies.pendingRequests ? 'accent' : 'neutral'}
                hint={result.pendencies.pendingRequests ? <Link href="/contacts" className="underline">Decidir na aba Leads</Link> : undefined}
              />
            </Card>
          </div>

          <Card title="Desempenho por vendedor" icon={Users} bodyClassName="p-0 overflow-x-auto">
            {result.bySeller.length === 0 ? (
              <div className="p-5"><Empty>Nenhum vendedor cadastrado.</Empty></div>
            ) : (
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-white/5">
                  <tr>
                    <th className={thClass}>Vendedor</th>
                    <th className={thClass}>Leads</th>
                    <th className={thClass}>Em andamento</th>
                    <th className={thClass}>Vendas</th>
                    <th className={thClass}>Perdidas</th>
                    <th className={thClass}>Vendido</th>
                    <th className={thClass}>Recebido</th>
                    <th className={thClass}>Comissão pendente</th>
                    <th className={thClass}>Comissão paga</th>
                    <th className={thClass}>Vencidas</th>
                    <th className={thClass}>Parados</th>
                    <th className={thClass}><span className="sr-only">Abrir</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {result.bySeller.map((r) => (
                    <tr key={r.sellerId}>
                      <td className={`${tdClass} font-semibold`}>{r.name}</td>
                      <td className={tdClass}>{r.leads}</td>
                      <td className={tdClass}>{r.inProgress}</td>
                      <td className={tdClass}>{r.sales}</td>
                      <td className={tdClass}>{r.lost}</td>
                      <td className={`${tdClass} tabular-nums`}>{formatBRL(r.soldValue)}</td>
                      <td className={`${tdClass} tabular-nums`}>{formatBRL(r.receivedValue)}</td>
                      <td className={`${tdClass} tabular-nums`}>{formatBRL(r.commissionPending)}</td>
                      <td className={`${tdClass} tabular-nums`}>{formatBRL(r.commissionPaid)}</td>
                      <td className={tdClass}>{r.overdueActivities ? <Badge tone="negative">{r.overdueActivities}</Badge> : 0}</td>
                      <td className={tdClass}>{r.staleLeads ? <Badge tone="warning">{r.staleLeads}</Badge> : 0}</td>
                      <td className={tdClass}>
                        <Link href={`/painel?vendedor=${r.sellerId}`} className="text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline whitespace-nowrap">
                          Abrir painel
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            {[
              { title: 'Conversão por produto', rows: result.byProduct },
              { title: 'Conversão por especialidade', rows: result.bySpecialty },
            ].map((block) => (
              <Card key={block.title} title={block.title} bodyClassName="p-0 overflow-x-auto">
                {block.rows.length === 0 ? (
                  <div className="p-5"><Empty>Sem leads direcionados no período.</Empty></div>
                ) : (
                  <table className="w-full">
                    <thead className="bg-slate-50 dark:bg-white/5">
                      <tr>
                        <th className={thClass}>{block.title.includes('produto') ? 'Produto' : 'Especialidade'}</th>
                        <th className={thClass}>Leads</th>
                        <th className={thClass}>Vendas</th>
                        <th className={thClass}>Conversão</th>
                        <th className={thClass}>Vendido</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {block.rows.map((r) => (
                        <tr key={r.key}>
                          <td className={`${tdClass} font-medium`}>{r.label}</td>
                          <td className={tdClass}>{r.leads}</td>
                          <td className={tdClass}>{r.sales}</td>
                          <td className={tdClass}>{formatPercent(r.conversion)}</td>
                          <td className={`${tdClass} tabular-nums`}>{formatBRL(r.soldValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title={`Leads parados há mais de ${staleDays} dias`} icon={Clock} className="lg:col-span-2" bodyClassName="p-0 overflow-x-auto">
              {result.staleList.length === 0 ? (
                <div className="p-5"><Empty>Nenhum lead parado.</Empty></div>
              ) : (
                <table className="w-full">
                  <thead className="bg-slate-50 dark:bg-white/5">
                    <tr>
                      <th className={thClass}>Lead</th>
                      <th className={thClass}>Vendedor</th>
                      <th className={thClass}>Etapa</th>
                      <th className={thClass}>Dias parado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {result.staleList.slice(0, 15).map((r) => (
                      <tr key={r.dealId}>
                        <td className={`${tdClass} font-medium`}>{r.contactName}</td>
                        <td className={tdClass}>{r.sellerName}</td>
                        <td className={tdClass}>{r.stageOrder !== null ? REGUA_STAGES[r.stageOrder] ?? '—' : '—'}</td>
                        <td className={tdClass}><Badge tone="warning">{r.days} dias</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <Card title="Metas e atingimento" icon={Target}>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aguardando a decisão <strong>P6</strong>: se as metas continuam no escopo, quem as define, o período e a forma de cálculo.
              </p>
            </Card>
          </div>
        </>
      )}
    </TagPage>
  );
}
