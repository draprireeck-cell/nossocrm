'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  ACCOUNT_TYPE_LABELS,
  PIX_KEY_LABELS,
  formatDocument,
  formatPhone,
  isValidDocument,
  normalizePhone,
  onlyDigits,
  type AccountType,
  type DocumentType,
  type PixKeyType,
} from '@/lib/tag/seller';
import { SellerProductsManager } from './SellerProductsManager';
import { parseMoneyBR } from '@/lib/tag/format';

export interface SellerSummary {
  id: string;
  email: string;
  name?: string | null;
  phone?: string | null;
  role: string;
}

type Form = {
  name: string;
  phone: string;
  document_type: DocumentType;
  document_number: string;
  legal_name: string;
  bank_name: string;
  bank_code: string;
  agency: string;
  account_number: string;
  account_type: AccountType | '';
  account_holder_name: string;
  account_holder_document: string;
  pix_key_type: PixKeyType | '';
  pix_key: string;
  commission_notes: string;
  monthly_goal_sales: string;
  monthly_goal_value: string;
};

const EMPTY: Omit<Form, 'name' | 'phone'> = {
  document_type: 'cpf',
  document_number: '',
  legal_name: '',
  bank_name: '',
  bank_code: '',
  agency: '',
  account_number: '',
  account_type: '',
  account_holder_name: '',
  account_holder_document: '',
  pix_key_type: '',
  pix_key: '',
  commission_notes: '',
  monthly_goal_sales: '',
  monthly_goal_value: '',
};

const INPUT =
  'w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500';
const LABEL = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1';
const SECTION = 'text-sm font-semibold text-slate-900 dark:text-white mb-3';

const nullIfEmpty = (v: string) => (v.trim() === '' ? null : v.trim());

/**
 * Ficha do vendedor (Configurações → Equipe). Somente o gestor edita.
 * Nome/telefone vão para o perfil (API de usuários); documento, banco/PIX e
 * observações de comissão para public.seller_details; produtos e comissão por
 * produto para public.seller_products.
 */
export function SellerDetailsModal({
  seller,
  onClose,
  onSaved,
}: {
  seller: SellerSummary | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { organizationId } = useAuth();
  const { addToast } = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});

  useEffect(() => {
    if (!seller || !supabase) return;
    let cancelled = false;
    setForm(null);
    setErrors({});
    (async () => {
      const { data, error } = await supabase!
        .from('seller_details')
        .select('*')
        .eq('seller_id', seller.id)
        .maybeSingle();
      if (cancelled) return;
      if (error) addToast('Não foi possível carregar a ficha', 'error');
      const d = (data ?? {}) as Partial<Record<keyof Form, string | null>>;
      const pick = <K extends keyof typeof EMPTY>(k: K) => ((d[k] as (typeof EMPTY)[K] | null | undefined) ?? EMPTY[k]);
      setForm({
        name: seller.name ?? '',
        phone: formatPhone(seller.phone ?? ''),
        document_type: pick('document_type'),
        document_number: formatDocument(pick('document_number')),
        legal_name: pick('legal_name'),
        bank_name: pick('bank_name'),
        bank_code: pick('bank_code'),
        agency: pick('agency'),
        account_number: pick('account_number'),
        account_type: pick('account_type'),
        account_holder_name: pick('account_holder_name'),
        account_holder_document: formatDocument(pick('account_holder_document')),
        pix_key_type: pick('pix_key_type'),
        pix_key: pick('pix_key'),
        commission_notes: pick('commission_notes'),
        monthly_goal_sales: d.monthly_goal_sales != null ? String(d.monthly_goal_sales) : '',
        monthly_goal_value: d.monthly_goal_value != null ? String(d.monthly_goal_value).replace('.', ',') : '',
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [seller, addToast]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  const validate = (f: Form) => {
    const e: Partial<Record<keyof Form, string>> = {};
    if (f.name.trim().length < 2) e.name = 'Informe o nome';
    if (f.phone.trim() && !normalizePhone(f.phone)) e.phone = 'Telefone com DDD, ex.: (47) 99999-0000';
    if (f.document_number.trim() && !isValidDocument(f.document_type, f.document_number)) {
      e.document_number = f.document_type === 'cpf' ? 'CPF inválido' : 'CNPJ inválido';
    }
    const holder = onlyDigits(f.account_holder_document);
    if (holder && !(isValidDocument('cpf', holder) || isValidDocument('cnpj', holder))) {
      e.account_holder_document = 'CPF/CNPJ do titular inválido';
    }
    if (f.pix_key.trim() && !f.pix_key_type) e.pix_key_type = 'Escolha o tipo da chave';
    if (f.monthly_goal_sales.trim() && !/^\d+$/.test(f.monthly_goal_sales.trim())) e.monthly_goal_sales = 'Use um número inteiro';
    if (f.monthly_goal_value.trim() && (parseMoneyBR(f.monthly_goal_value) ?? -1) < 0) e.monthly_goal_value = 'Valor inválido';
    return e;
  };

  const save = async () => {
    if (!form || !seller || !supabase || !organizationId) return;
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) {
      addToast('Confira os campos destacados', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${seller.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: form.name.trim(), phone: form.phone.trim() || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Não foi possível salvar nome e telefone');
      }

      const { error } = await supabase.from('seller_details').upsert(
        {
          organization_id: organizationId,
          seller_id: seller.id,
          document_type: form.document_number.trim() ? form.document_type : null,
          document_number: nullIfEmpty(onlyDigits(form.document_number)),
          legal_name: nullIfEmpty(form.legal_name),
          bank_name: nullIfEmpty(form.bank_name),
          bank_code: nullIfEmpty(form.bank_code),
          agency: nullIfEmpty(form.agency),
          account_number: nullIfEmpty(form.account_number),
          account_type: form.account_type || null,
          account_holder_name: nullIfEmpty(form.account_holder_name),
          account_holder_document: nullIfEmpty(onlyDigits(form.account_holder_document)),
          pix_key_type: form.pix_key.trim() ? form.pix_key_type || null : null,
          pix_key: nullIfEmpty(form.pix_key),
          commission_notes: nullIfEmpty(form.commission_notes),
          monthly_goal_sales: form.monthly_goal_sales.trim() ? Number(form.monthly_goal_sales.trim()) : null,
          monthly_goal_value: form.monthly_goal_value.trim() ? parseMoneyBR(form.monthly_goal_value) : null,
        },
        { onConflict: 'seller_id' }
      );
      if (error) throw new Error('Não foi possível salvar a ficha');

      addToast('Ficha do vendedor salva', 'success');
      onSaved();
      onClose();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Erro ao salvar', 'error');
    } finally {
      setSaving(false);
    }
  };

  const err = (k: keyof Form) =>
    errors[k] ? <p className="mt-1 text-xs text-rose-600">{errors[k]}</p> : null;

  return (
    <Modal
      isOpen={Boolean(seller)}
      onClose={onClose}
      title={`Ficha do vendedor${seller ? ` — ${seller.name || seller.email}` : ''}`}
      size="xl"
      bodyClassName="max-h-[75vh] overflow-y-auto"
    >
      {!form || !seller ? (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      ) : (
        <div className="space-y-8">
          <section>
            <h3 className={SECTION}>Dados pessoais</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="sd-name">Nome completo</label>
                <input id="sd-name" className={INPUT} value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} />
                {err('name')}
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-phone">Telefone / WhatsApp</label>
                <input id="sd-phone" className={INPUT} inputMode="tel" placeholder="(47) 99999-0000" value={form.phone}
                  onChange={(e) => set('phone', e.target.value)} onBlur={() => set('phone', formatPhone(normalizePhone(form.phone) ?? form.phone))} />
                {err('phone')}
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-email">E-mail de acesso</label>
                <input id="sd-email" className={`${INPUT} opacity-70`} value={seller.email} readOnly />
              </div>
              <div className="grid grid-cols-[110px_1fr] gap-2">
                <div>
                  <label className={LABEL} htmlFor="sd-doctype">Documento</label>
                  <select id="sd-doctype" className={INPUT} value={form.document_type}
                    onChange={(e) => set('document_type', e.target.value as DocumentType)}>
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL} htmlFor="sd-doc">Número</label>
                  <input id="sd-doc" className={INPUT} inputMode="numeric"
                    placeholder={form.document_type === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00'}
                    value={form.document_number} onChange={(e) => set('document_number', e.target.value)}
                    onBlur={() => set('document_number', formatDocument(form.document_number))} />
                  {err('document_number')}
                </div>
              </div>
              {form.document_type === 'cnpj' && (
                <div className="md:col-span-2">
                  <label className={LABEL} htmlFor="sd-legal">Razão social</label>
                  <input id="sd-legal" className={INPUT} value={form.legal_name} maxLength={200}
                    onChange={(e) => set('legal_name', e.target.value)} />
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className={SECTION}>Conta para depósito das comissões</h3>
            <div className="grid gap-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className={LABEL} htmlFor="sd-bank">Banco</label>
                <input id="sd-bank" className={INPUT} placeholder="Ex.: Banco do Brasil" value={form.bank_name} maxLength={120}
                  onChange={(e) => set('bank_name', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-bankcode">Código do banco</label>
                <input id="sd-bankcode" className={INPUT} placeholder="Ex.: 001" value={form.bank_code} maxLength={10}
                  onChange={(e) => set('bank_code', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-acctype">Tipo de conta</label>
                <select id="sd-acctype" className={INPUT} value={form.account_type}
                  onChange={(e) => set('account_type', e.target.value as AccountType | '')}>
                  <option value="">Selecione</option>
                  {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((k) => (
                    <option key={k} value={k}>{ACCOUNT_TYPE_LABELS[k]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-agency">Agência</label>
                <input id="sd-agency" className={INPUT} value={form.agency} maxLength={20}
                  onChange={(e) => set('agency', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-account">Conta (com dígito)</label>
                <input id="sd-account" className={INPUT} value={form.account_number} maxLength={30}
                  onChange={(e) => set('account_number', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-holder">Titular da conta</label>
                <input id="sd-holder" className={INPUT} value={form.account_holder_name} maxLength={200}
                  onChange={(e) => set('account_holder_name', e.target.value)} />
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-holderdoc">CPF/CNPJ do titular</label>
                <input id="sd-holderdoc" className={INPUT} inputMode="numeric" value={form.account_holder_document}
                  onChange={(e) => set('account_holder_document', e.target.value)}
                  onBlur={() => set('account_holder_document', formatDocument(form.account_holder_document))} />
                {err('account_holder_document')}
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-pixtype">Tipo da chave PIX</label>
                <select id="sd-pixtype" className={INPUT} value={form.pix_key_type}
                  onChange={(e) => set('pix_key_type', e.target.value as PixKeyType | '')}>
                  <option value="">Sem PIX</option>
                  {(Object.keys(PIX_KEY_LABELS) as PixKeyType[]).map((k) => (
                    <option key={k} value={k}>{PIX_KEY_LABELS[k]}</option>
                  ))}
                </select>
                {err('pix_key_type')}
              </div>
              <div className="md:col-span-3">
                <label className={LABEL} htmlFor="sd-pix">Chave PIX</label>
                <input id="sd-pix" className={INPUT} value={form.pix_key} maxLength={140}
                  onChange={(e) => set('pix_key', e.target.value)} />
              </div>
            </div>
          </section>

          <section>
            <h3 className={SECTION}>Produtos autorizados e comissão por produto</h3>
            <p className="mb-3 text-xs text-slate-500">
              Marque o que este vendedor pode vender e a comissão de cada produto (% sobre o valor pago ou R$ fixo por venda,
              proporcional às parcelas recebidas). Estes itens salvam na hora.
            </p>
            <SellerProductsManager sellerId={seller.id} />
          </section>

          <section>
            <h3 className={SECTION}>Meta mensal</h3>
            <p className="mb-3 text-xs text-slate-500">O vendedor vê a própria meta e o andamento no painel dele.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL} htmlFor="sd-goal-sales">Vendas por mês</label>
                <input id="sd-goal-sales" inputMode="numeric" className={INPUT} value={form.monthly_goal_sales}
                  onChange={(e) => set('monthly_goal_sales', e.target.value)} />
                {errors.monthly_goal_sales && <p className="mt-1 text-xs text-red-600">{errors.monthly_goal_sales}</p>}
              </div>
              <div>
                <label className={LABEL} htmlFor="sd-goal-value">Valor mensal vendido (R$)</label>
                <input id="sd-goal-value" inputMode="decimal" className={INPUT} value={form.monthly_goal_value}
                  onChange={(e) => set('monthly_goal_value', e.target.value)} />
                {errors.monthly_goal_value && <p className="mt-1 text-xs text-red-600">{errors.monthly_goal_value}</p>}
              </div>
            </div>
          </section>

          <section>
            <h3 className={SECTION}>Regras de comissão combinadas</h3>
            <label className={LABEL} htmlFor="sd-notes">Observações (bônus, prazos de pagamento, condições especiais)</label>
            <textarea id="sd-notes" className={`${INPUT} min-h-[96px]`} maxLength={4000} value={form.commission_notes}
              onChange={(e) => set('commission_notes', e.target.value)} />
          </section>

          <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-white/10 pt-4">
            <button type="button" onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5">
              Cancelar
            </button>
            <button type="button" onClick={save} disabled={saving}
              className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {saving ? 'Salvando…' : 'Salvar ficha'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
