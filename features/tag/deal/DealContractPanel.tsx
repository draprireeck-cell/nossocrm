'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, FileSignature, Paperclip } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { formatDateBR, todaySP } from '@/lib/tag/format';
import { DOCUMENTS_BUCKET, DOCUMENT_ACCEPT, displayFileName, documentPath, openTagFile, uploadTagFile } from '@/lib/tag/files';
import { LAST_STAGE_FOR_OWNER_CHANGE, REGUA_STAGES, STAGE, missingForStage } from '@/lib/tag/regua';
import { InstallmentsManager } from '../finance/InstallmentsManager';
import { dbErrorMessage, stageOrderMap, useDealContract, useInvalidateTag, useReguaStages } from '../hooks/useTagData';
import { Badge, Loading, Notice, btnLink, btnPrimary, inputClass, labelClass } from '../components/ui';

type DocKind = 'intent' | 'contract';

const DOCS: Record<DocKind, { title: string; dateField: string; pathField: string; unlocks: string }> = {
  intent: {
    title: 'Contrato de intenção',
    dateField: 'intent_signed_on',
    pathField: 'intent_document_path',
    unlocks: 'Libera a etapa Fechamento',
  },
  contract: {
    title: 'Contrato definitivo',
    dateField: 'contract_signed_on',
    pathField: 'contract_document_path',
    unlocks: 'Libera a etapa Pagamento e conclui a venda',
  },
};

/**
 * Régua TAG (P4): assinaturas e pagamentos dentro das 6 etapas.
 * Vendedor responsável e gestor registram os contratos; parcelas são lançadas
 * pelo gestor/secretária (no Financeiro) e consultadas aqui.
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

  if (contract.isLoading) return <Loading />;
  const sale = contract.data?.sale;
  if (!sale) return <Notice>Venda não encontrada ou sem permissão.</Notice>;

  const stageOrder = sale.stageId ? stageOrderMap(stages.data).get(sale.stageId)?.order ?? null : null;
  if (stageOrder === null) {
    return <Notice>Este negócio não está na Régua Comercial TAG.</Notice>;
  }

  const isGestor = profile?.role === 'admin';
  const isOwner = profile?.id === sale.ownerId;
  const canSign = isGestor || isOwner;
  const canPay = isGestor || profile?.role === 'secretaria';
  const installments = contract.data?.installments ?? [];
  const paidTotal = installments.filter((i) => i.paidOn).reduce((s, i) => s + Number(i.paidAmount ?? i.amount), 0);
  const gate = {
    intentSignedOn: sale.intentSignedOn,
    intentDocumentPath: sale.intentDocumentPath,
    contractSignedOn: sale.contractSignedOn,
    contractDocumentPath: sale.contractDocumentPath,
    saleValue: sale.value,
    paidTotal,
  };
  const nextStage = Math.min(stageOrder + 1, STAGE.COMISSAO);
  const missingNext = stageOrder < STAGE.COMISSAO ? missingForStage(nextStage, gate) : [];

  const save = async (kind: DocKind) => {
    if (!supabase || !organizationId) return;
    const cfg = DOCS[kind];
    const currentPath = kind === 'intent' ? sale.intentDocumentPath : sale.contractDocumentPath;
    if (!date) return addToast('Informe a data da assinatura', 'error');
    if (!file && !currentPath) return addToast('Anexe o documento assinado', 'error');
    setSaving(true);
    try {
      const path = file ? await uploadTagFile(DOCUMENTS_BUCKET, documentPath(organizationId, 'deal', sale.id, file.name), file) : currentPath;
      const { error } = await supabase
        .from('deals')
        .update({ [cfg.dateField]: date, [cfg.pathField]: path, updated_at: new Date().toISOString() })
        .eq('id', sale.id);
      if (error) throw error;
      addToast(`${cfg.title} registrado`, 'success');
      setEditing(null);
      setFile(null);
      invalidate();
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível registrar o contrato'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const docRow = (kind: DocKind) => {
    const cfg = DOCS[kind];
    const signedOn = kind === 'intent' ? sale.intentSignedOn : sale.contractSignedOn;
    const path = kind === 'intent' ? sale.intentDocumentPath : sale.contractDocumentPath;
    const done = Boolean(signedOn && path);
    return (
      <div key={kind} className="rounded-xl border border-slate-200 dark:border-white/10 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            {done ? <CheckCircle2 className="h-5 w-5 text-emerald-500 mt-0.5" /> : <Circle className="h-5 w-5 text-slate-300 mt-0.5" />}
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{cfg.title}</div>
              <div className="text-xs text-slate-500">{cfg.unlocks}</div>
              {done && (
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span>Assinado em {formatDateBR(signedOn)}</span>
                  <button type="button" className={btnLink} onClick={() => openTagFile(DOCUMENTS_BUCKET, path as string).catch((e) => addToast(e.message, 'error'))}>
                    <Paperclip className="h-3 w-3" /> {displayFileName(path)}
                  </button>
                </div>
              )}
            </div>
          </div>
          {canSign && editing !== kind && (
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
              <label className={labelClass} htmlFor={`sign-date-${kind}`}>Data da assinatura</label>
              <input id={`sign-date-${kind}`} type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor={`sign-file-${kind}`}>Documento assinado</label>
              <input id={`sign-file-${kind}`} type="file" accept={DOCUMENT_ACCEPT} className="text-xs" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary} disabled={saving} onClick={() => save(kind)}>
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <FileSignature className="h-4 w-4 text-slate-400" />
        <span className="text-sm text-slate-600 dark:text-slate-300">Etapa atual:</span>
        <Badge tone="accent">{REGUA_STAGES[stageOrder] ?? '—'}</Badge>
        {stageOrder > LAST_STAGE_FOR_OWNER_CHANGE && <Badge>Vendedor fixo (após Fechamento)</Badge>}
      </div>

      {missingNext.length > 0 && (
        <Notice tone="warning">
          Para avançar para <strong>{REGUA_STAGES[nextStage]}</strong>: {missingNext.join('; ')}.
        </Notice>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {docRow('intent')}
        {docRow('contract')}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pagamento</h3>
          {canPay && (
            <Link href="/financeiro" className={btnLink}>
              Abrir no Financeiro
            </Link>
          )}
        </div>
        <InstallmentsManager sale={sale} installments={installments} canEdit={canPay} canDelete={isGestor} />
        {!canPay && <p className="mt-2 text-xs text-slate-500">As parcelas são lançadas pelo gestor ou pela secretária.</p>}
      </div>
    </div>
  );
}
