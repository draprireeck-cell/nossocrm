'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, FileSignature, Paperclip } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { formatBRL, formatDateBR, parseMoneyBR, todaySP } from '@/lib/tag/format';
import { DOCUMENTS_BUCKET, DOCUMENT_ACCEPT, displayFileName, documentPath, openTagFile, uploadTagFile } from '@/lib/tag/files';
import {
  CUSTOMER_TYPES,
  LAST_STAGE,
  LAST_STAGE_FOR_OWNER_CHANGE,
  PAYMENT_METHODS,
  REGUA_HINTS,
  REGUA_STAGES,
  customerTypeLabel,
  missingForStage,
  npsCategory,
  paymentMethodLabel,
} from '@/lib/tag/regua';
import { canOperate, canSeeFinance } from '@/lib/tag/roles';
import { InstallmentsManager } from '../finance/InstallmentsManager';
import { dbErrorMessage, stageOrderMap, useDealContract, useInvalidateTag, useReguaStages } from '../hooks/useTagData';
import { Badge, Loading, Notice, btnLink, btnPrimary, inputClass, labelClass } from '../components/ui';

type DocKind = 'intent' | 'contract';

const DOCS: Record<DocKind, { title: string; dateLabel: string; fileLabel: string; dateField: string; pathField: string; unlocks: string }> = {
  intent: {
    title: 'Documentos do cliente',
    dateLabel: 'Data do recebimento',
    fileLabel: 'Arquivo (documentos)',
    dateField: 'intent_signed_on',
    pathField: 'intent_document_path',
    unlocks: 'Libera a etapa Contrato',
  },
  contract: {
    title: 'Contrato assinado',
    dateLabel: 'Data da assinatura',
    fileLabel: 'Contrato assinado',
    dateField: 'contract_signed_on',
    pathField: 'contract_document_path',
    unlocks: 'Libera a etapa Pagamento e conclui a venda',
  },
};

const sectionTitle = 'text-sm font-semibold text-slate-900 dark:text-white';
const boxClass = 'rounded-xl border border-slate-200 dark:border-white/10 p-4';

/**
 * Venda Tag Saúde: ficha do cliente, documentos, contrato, pagamento e pós-venda
 * (Tenex, onboarding e NPS). Consultor, vendedor responsável e operacional
 * registram; pagamentos são lançados pelo consultor ou pelo operacional.
 */
export function DealContractPanel({ dealId }: { dealId: string }) {
  const { profile, organizationId } = useAuth();
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const contract = useDealContract(dealId);
  const stages = useReguaStages();
  const [editing, setEditing] = useState<DocKind | null>(null);
  const [date, setDate] = useState(todaySP());
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [form, setForm] = useState({ customerType: '', lives: '', paymentMethod: '', value: '' });
  const [nps, setNps] = useState<{ score: string; comment: string } | null>(null);

  if (contract.isLoading) return <Loading />;
  const sale = contract.data?.sale;
  if (!sale) return <Notice>Venda não encontrada ou sem permissão.</Notice>;

  const stageOrder = sale.stageId ? stageOrderMap(stages.data).get(sale.stageId)?.order ?? null : null;
  if (stageOrder === null) {
    return <Notice>Este negócio não está na Régua Tag Saúde.</Notice>;
  }

  const role = profile?.role;
  const isGestor = role === 'admin';
  // Vendedor não lança: só consultor e operacional editam a venda.
  const canEdit = isGestor || canOperate(role);
  const canPay = canOperate(role);
  const installments = contract.data?.installments ?? [];
  const paidTotal = installments.filter((i) => i.paidOn).reduce((s, i) => s + Number(i.paidAmount ?? i.amount), 0);
  const gate = {
    intentSignedOn: sale.intentSignedOn,
    intentDocumentPath: sale.intentDocumentPath,
    contractSignedOn: sale.contractSignedOn,
    contractDocumentPath: sale.contractDocumentPath,
    saleValue: sale.value,
    paidTotal,
    tenexRegisteredOn: sale.tenexRegisteredOn,
    onboardingSentOn: sale.onboardingSentOn,
  };
  const nextStage = Math.min(stageOrder + 1, LAST_STAGE);
  const missingNext = stageOrder < LAST_STAGE ? missingForStage(nextStage, gate) : [];
  const stageName = REGUA_STAGES[stageOrder];
  const suggestedValue = sale.productPrice && sale.lives ? sale.productPrice * sale.lives : null;

  const updateDeal = async (payload: Record<string, unknown>, okMsg: string, failMsg: string) => {
    if (!supabase) return false;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('deals')
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq('id', sale.id);
      if (error) throw error;
      addToast(okMsg, 'success');
      invalidate();
      return true;
    } catch (err) {
      addToast(dbErrorMessage(err, failMsg), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveDoc = async (kind: DocKind) => {
    if (!supabase || !organizationId) return;
    const cfg = DOCS[kind];
    const currentPath = kind === 'intent' ? sale.intentDocumentPath : sale.contractDocumentPath;
    if (!date) return addToast('Informe a data', 'error');
    if (!file && !currentPath) return addToast('Anexe o arquivo', 'error');
    setSaving(true);
    try {
      const path = file ? await uploadTagFile(DOCUMENTS_BUCKET, documentPath(organizationId, 'deal', sale.id, file.name), file) : currentPath;
      setSaving(false);
      const ok = await updateDeal({ [cfg.dateField]: date, [cfg.pathField]: path }, `${cfg.title} registrado`, 'Não foi possível registrar');
      if (ok) {
        setEditing(null);
        setFile(null);
      }
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível enviar o arquivo'), 'error');
      setSaving(false);
    }
  };

  const startProfileEdit = () => {
    setForm({
      customerType: sale.customerType ?? '',
      lives: sale.lives ? String(sale.lives) : '',
      paymentMethod: sale.paymentMethod ?? '',
      value: sale.value ? String(sale.value).replace('.', ',') : '',
    });
    setEditingProfile(true);
  };

  const saveProfile = async () => {
    const lives = form.lives.trim() ? Number(form.lives) : null;
    if (lives !== null && (!Number.isInteger(lives) || lives < 1)) return addToast('Número de vidas inválido', 'error');
    const value = form.value.trim() ? parseMoneyBR(form.value) : 0;
    if (value === null || value < 0) return addToast('Valor mensal inválido', 'error');
    const ok = await updateDeal(
      {
        customer_type: form.customerType || null,
        lives,
        payment_method: form.paymentMethod || null,
        value,
      },
      'Ficha do cliente salva',
      'Não foi possível salvar a ficha'
    );
    if (ok) setEditingProfile(false);
  };

  const docRow = (kind: DocKind) => {
    const cfg = DOCS[kind];
    const signedOn = kind === 'intent' ? sale.intentSignedOn : sale.contractSignedOn;
    const path = kind === 'intent' ? sale.intentDocumentPath : sale.contractDocumentPath;
    const done = Boolean(signedOn && path);
    return (
      <div key={kind} className={boxClass}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            {done ? <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5" /> : <Circle className="h-5 w-5 text-slate-300 mt-0.5" />}
            <div>
              <div className={sectionTitle}>{cfg.title}</div>
              <div className="text-xs text-slate-500">{cfg.unlocks}</div>
              {done && (
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span>Em {formatDateBR(signedOn)}</span>
                  <button type="button" className={btnLink} onClick={() => openTagFile(DOCUMENTS_BUCKET, path as string).catch((e) => addToast(e.message, 'error'))}>
                    <Paperclip className="h-3 w-3" /> {displayFileName(path)}
                  </button>
                </div>
              )}
            </div>
          </div>
          {canEdit && editing !== kind && (
            <button
              type="button"
              className={btnLink}
              onClick={() => {
                setEditing(kind);
                setDate(signedOn ?? todaySP());
                setFile(null);
              }}
            >
              {done ? 'Substituir' : 'Registrar'}
            </button>
          )}
        </div>
        {editing === kind && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3 items-end">
            <div>
              <label className={labelClass} htmlFor={`sign-date-${kind}`}>{cfg.dateLabel}</label>
              <input id={`sign-date-${kind}`} type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor={`sign-file-${kind}`}>{cfg.fileLabel}</label>
              <input id={`sign-file-${kind}`} type="file" accept={DOCUMENT_ACCEPT} className="text-xs" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} disabled={saving} onClick={() => saveDoc(kind)}>
                {saving ? 'Salvando…' : 'Salvar'}
              </button>
              <button type="button" className={btnLink} onClick={() => setEditing(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const dateStep = (title: string, field: 'tenex_registered_on' | 'onboarding_sent_on', value: string | null, unlocks: string, blocked: string | null) => (
    <div className={boxClass}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          {value ? <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5" /> : <Circle className="h-5 w-5 text-slate-300 mt-0.5" />}
          <div>
            <div className={sectionTitle}>{title}</div>
            <div className="text-xs text-slate-500">{value ? `Feito em ${formatDateBR(value)}` : blocked ?? unlocks}</div>
          </div>
        </div>
        {canEdit && !blocked && (
          value ? (
            <button type="button" className={btnLink} disabled={saving} onClick={() => updateDeal({ [field]: null }, `${title}: registro desfeito`, 'Não foi possível desfazer')}>
              Desfazer
            </button>
          ) : (
            <button type="button" className={btnLink} disabled={saving} onClick={() => updateDeal({ [field]: todaySP() }, `${title} registrado`, 'Não foi possível registrar')}>
              Marcar como feito hoje
            </button>
          )
        )}
      </div>
    </div>
  );

  const category = npsCategory(sale.npsScore);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <FileSignature className="h-4 w-4 text-slate-400" />
        <span className="text-sm text-slate-600 dark:text-slate-300">Etapa atual:</span>
        <Badge tone="accent">{stageName ?? '—'}</Badge>
        {stageName && <span className="text-xs text-slate-500">{REGUA_HINTS[stageName]}</span>}
        {stageOrder > LAST_STAGE_FOR_OWNER_CHANGE && <Badge>Vendedor fixo (após Contrato)</Badge>}
      </div>

      {missingNext.length > 0 && (
        <Notice tone="warning">
          Para avançar para <strong>{REGUA_STAGES[nextStage]}</strong>: {missingNext.join('; ')}.
        </Notice>
      )}

      {/* Ficha do cliente */}
      <div className={boxClass}>
        <div className="flex items-center justify-between mb-3">
          <h3 className={sectionTitle}>Ficha do cliente</h3>
          {canEdit && !editingProfile && (
            <button type="button" className={btnLink} onClick={startProfileEdit}>
              Editar
            </button>
          )}
        </div>
        {!editingProfile ? (
          <dl className="grid gap-3 sm:grid-cols-5 text-sm">
            <div>
              <dt className={labelClass}>Plano</dt>
              <dd className="text-slate-900 dark:text-white">{sale.productName ?? '—'}</dd>
            </div>
            <div>
              <dt className={labelClass}>Tipo</dt>
              <dd className="text-slate-900 dark:text-white">{customerTypeLabel(sale.customerType)}</dd>
            </div>
            <div>
              <dt className={labelClass}>Vidas</dt>
              <dd className="text-slate-900 dark:text-white">{sale.lives ?? '—'}</dd>
            </div>
            <div>
              <dt className={labelClass}>Valor mensal</dt>
              <dd className="text-slate-900 dark:text-white">{sale.value ? formatBRL(sale.value) : '—'}</dd>
            </div>
            <div>
              <dt className={labelClass}>Pagamento</dt>
              <dd className="text-slate-900 dark:text-white">{paymentMethodLabel(sale.paymentMethod)}</dd>
            </div>
          </dl>
        ) : (
          <div className="grid gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className={labelClass} htmlFor="ts-type">Tipo</label>
              <select id="ts-type" className={inputClass} value={form.customerType} onChange={(e) => setForm({ ...form, customerType: e.target.value })}>
                <option value="">—</option>
                {CUSTOMER_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="ts-lives">Nº de vidas</label>
              <input id="ts-lives" type="number" min={1} className={inputClass} value={form.lives} onChange={(e) => setForm({ ...form, lives: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="ts-value">Valor mensal (R$)</label>
              <input id="ts-value" inputMode="decimal" className={inputClass} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
              {suggestedValue !== null && (
                <button type="button" className="mt-1 text-xs text-primary-600 hover:underline" onClick={() => setForm({ ...form, value: String(suggestedValue).replace('.', ',') })}>
                  Usar plano × vidas: {formatBRL(suggestedValue)}
                </button>
              )}
            </div>
            <div>
              <label className={labelClass} htmlFor="ts-pay">Forma de pagamento</label>
              <select id="ts-pay" className={inputClass} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                <option value="">—</option>
                {PAYMENT_METHODS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4 flex gap-2">
              <button type="button" className={btnPrimary} disabled={saving} onClick={saveProfile}>
                {saving ? 'Salvando…' : 'Salvar ficha'}
              </button>
              <button type="button" className={btnLink} onClick={() => setEditingProfile(false)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {docRow('intent')}
        {docRow('contract')}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className={sectionTitle}>Pagamento</h3>
          {canSeeFinance(role) && (
            <Link href="/financeiro" className={btnLink}>
              Abrir no Financeiro
            </Link>
          )}
        </div>
        <InstallmentsManager sale={sale} installments={installments} canEdit={canPay} canDelete={isGestor} />
        {!canPay && <p className="mt-2 text-xs text-slate-500">Os pagamentos são confirmados pelo consultor ou pelo operacional.</p>}
      </div>

      <div>
        <h3 className={`${sectionTitle} mb-2`}>Pós-venda</h3>
        <div className="grid gap-3 md:grid-cols-2">
          {dateStep(
            'Cadastro no Tenex',
            'tenex_registered_on',
            sale.tenexRegisteredOn,
            'Libera a etapa Onboarding',
            paidTotal > 0 ? null : 'Disponível após o primeiro pagamento'
          )}
          {dateStep(
            'Onboarding enviado',
            'onboarding_sent_on',
            sale.onboardingSentOn,
            'Libera a etapa NPS 7 dias',
            sale.tenexRegisteredOn ? null : 'Disponível após o cadastro no Tenex'
          )}
        </div>

        <div className={`${boxClass} mt-3`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className={sectionTitle}>NPS após 7 dias</div>
              {sale.npsScore !== null ? (
                <div className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Nota <strong>{sale.npsScore}</strong>
                  {category && (
                    <Badge tone={category === 'promotor' ? 'positive' : category === 'neutro' ? 'warning' : 'negative'}>
                      {category === 'promotor' ? 'Promotor' : category === 'neutro' ? 'Neutro' : 'Detrator'}
                    </Badge>
                  )}
                  {sale.npsRecordedOn && <span className="ml-2 text-xs text-slate-500">em {formatDateBR(sale.npsRecordedOn)}</span>}
                  {sale.npsComment && <p className="mt-1 text-xs text-slate-500">“{sale.npsComment}”</p>}
                </div>
              ) : (
                <div className="text-xs text-slate-500">De 0 a 10, quanto o cliente recomendaria o Tag Saúde?</div>
              )}
            </div>
            {canEdit && nps === null && (
              <button type="button" className={btnLink} onClick={() => setNps({ score: sale.npsScore !== null ? String(sale.npsScore) : '', comment: sale.npsComment ?? '' })}>
                {sale.npsScore !== null ? 'Alterar' : 'Registrar nota'}
              </button>
            )}
          </div>
          {nps !== null && (
            <div className="mt-3 grid gap-3 sm:grid-cols-4 items-end">
              <div>
                <label className={labelClass} htmlFor="ts-nps">Nota (0 a 10)</label>
                <input id="ts-nps" type="number" min={0} max={10} className={inputClass} value={nps.score} onChange={(e) => setNps({ ...nps, score: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass} htmlFor="ts-nps-c">Comentário (opcional)</label>
                <input id="ts-nps-c" className={inputClass} value={nps.comment} onChange={(e) => setNps({ ...nps, comment: e.target.value })} />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={saving}
                  onClick={async () => {
                    const score = Number(nps.score);
                    if (nps.score.trim() === '' || !Number.isInteger(score) || score < 0 || score > 10) {
                      addToast('Informe uma nota de 0 a 10', 'error');
                      return;
                    }
                    const ok = await updateDeal(
                      { nps_score: score, nps_comment: nps.comment.trim() || null, nps_recorded_on: todaySP() },
                      'NPS registrado',
                      'Não foi possível registrar o NPS'
                    );
                    if (ok) setNps(null);
                  }}
                >
                  Salvar
                </button>
                <button type="button" className={btnLink} onClick={() => setNps(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
