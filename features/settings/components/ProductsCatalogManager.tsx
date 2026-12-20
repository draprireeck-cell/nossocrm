import React, { useEffect, useMemo, useState } from 'react';
import { Package, Pencil, Plus, Save, Trash2, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { productsService } from '@/lib/supabase';
import type { Product } from '@/types';
import { formatBRL, parseMoneyBR } from '@/lib/tag/format';

type Audience = 'pf' | 'empresa' | 'ambos';

const AUDIENCE_LABELS: Record<Audience, string> = {
  pf: 'Pessoa física',
  empresa: 'Empresa',
  ambos: 'Pessoa física e empresa',
};

interface Draft {
  name: string;
  audience: Audience;
  price: string;
  priceUnit: string;
  description: string;
}

const EMPTY: Draft = { name: '', audience: 'pf', price: '', priceUnit: 'por mês', description: '' };

const fieldClass =
  'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/40';
const labelCls = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1';
const iconBtn =
  'px-2 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10';

function toDraft(p: Product): Draft {
  return {
    name: p.name || '',
    audience: p.audience ?? 'ambos',
    price: p.price ? String(p.price).replace('.', ',') : '',
    priceUnit: p.priceUnit ?? '',
    description: p.description ?? '',
  };
}

function parseDraft(d: Draft): { ok: true; value: { name: string; price: number; audience: Audience; priceUnit?: string; description?: string } } | { ok: false; error: string } {
  const name = d.name.trim();
  if (name.length < 2) return { ok: false, error: 'Informe o nome do produto.' };
  const price = d.price.trim() ? parseMoneyBR(d.price) : 0;
  if (price === null || price < 0) return { ok: false, error: 'Preço inválido. Use 0 para "sob orçamento".' };
  return {
    ok: true,
    value: {
      name,
      price,
      audience: d.audience,
      priceUnit: d.priceUnit.trim() || undefined,
      description: d.description.trim() || undefined,
    },
  };
}

/** Formulário de produto (criação e edição). */
function ProductForm({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      <div className="lg:col-span-4">
        <label className={labelCls}>Nome do plano</label>
        <input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="Ex.: TAG Essencial Individual" className={fieldClass} />
      </div>
      <div className="lg:col-span-3">
        <label className={labelCls}>Público</label>
        <select value={draft.audience} onChange={(e) => onChange({ ...draft, audience: e.target.value as Audience })} className={fieldClass}>
          {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
            <option key={a} value={a}>{AUDIENCE_LABELS[a]}</option>
          ))}
        </select>
      </div>
      <div className="lg:col-span-2">
        <label className={labelCls}>Preço (R$)</label>
        <input value={draft.price} onChange={(e) => onChange({ ...draft, price: e.target.value })} inputMode="decimal" placeholder="79,00" className={fieldClass} />
      </div>
      <div className="lg:col-span-3">
        <label className={labelCls}>Cobrança</label>
        <input value={draft.priceUnit} onChange={(e) => onChange({ ...draft, priceUnit: e.target.value })} placeholder="por mês, por colaborador…" className={fieldClass} />
      </div>
      <div className="lg:col-span-12">
        <label className={labelCls}>Características (uma por linha)</label>
        <textarea
          value={draft.description}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          rows={3}
          placeholder={'Consultas médicas\nExames diagnósticos\nDescontos em especialidades'}
          className={fieldClass}
        />
      </div>
    </div>
  );
}

/**
 * Produtos de venda do Tag Saúde: o consultor cadastra os planos com público,
 * preço, forma de cobrança e características. A comissão por vendedor e produto
 * fica em Equipe → Produtos do vendedor.
 */
export const ProductsCatalogManager: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY);

  const notify = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('crm:products-updated'));
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    const res = await productsService.getAll();
    if (res.error) {
      setError(res.error.message);
      setProducts([]);
    } else {
      setProducts(res.data);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    load();
  }, []);

  const sorted = useMemo(() => {
    const list = [...products];
    list.sort((a, b) => {
      const aActive = a.active !== false;
      const bActive = b.active !== false;
      if (aActive !== bActive) return aActive ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    return list;
  }, [products]);

  const create = async () => {
    const parsed = parseDraft(draft);
    if (!parsed.ok) return setError(parsed.error);
    setLoading(true);
    setError(null);
    const res = await productsService.create(parsed.value);
    if (res.error) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    setDraft(EMPTY);
    await load();
    notify();
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const parsed = parseDraft(editDraft);
    if (!parsed.ok) return setError(parsed.error);
    setLoading(true);
    setError(null);
    const res = await productsService.update(editingId, { ...parsed.value, priceUnit: parsed.value.priceUnit ?? '', description: parsed.value.description ?? '' });
    if (res.error) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    setEditingId(null);
    await load();
    notify();
  };

  const toggleActive = async (p: Product, next: boolean) => {
    setLoading(true);
    setError(null);
    const res = await productsService.update(p.id, { active: next });
    if (res.error) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    await load();
    notify();
  };

  const remove = async (p: Product) => {
    const ok = window.confirm(`Excluir "${p.name}"? Para manter o histórico das vendas, prefira desativar.`);
    if (!ok) return;
    setLoading(true);
    setError(null);
    const res = await productsService.delete(p.id);
    if (res.error) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    await load();
    notify();
  };

  return (
    <div className="mb-12">
      <div className="bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl p-6">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-1 flex items-center gap-2">
          <Package className="h-5 w-5" /> Produtos de venda
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Planos do Tag Saúde com público, preço e características. Preço 0 aparece como &quot;sob orçamento&quot;.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-200">
            {error}
          </div>
        )}

        <div className="mt-5 rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-4">
          <ProductForm draft={draft} onChange={setDraft} />
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={create}
              disabled={loading || draft.name.trim().length < 2}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-4 w-4" />
              Adicionar produto
            </button>
          </div>
        </div>

        <div className="mt-6 border-t border-slate-200 dark:border-white/10 pt-4">
          {sorted.length === 0 ? (
            <div className="text-sm text-slate-500 dark:text-slate-400 py-6">Nenhum produto cadastrado ainda.</div>
          ) : (
            <div className="space-y-2">
              {sorted.map((p) => {
                const isActive = p.active !== false;
                const isEditing = editingId === p.id;
                const features = (p.description ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
                return (
                  <div key={p.id} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/3 px-4 py-3">
                    {isEditing ? (
                      <>
                        <ProductForm draft={editDraft} onChange={setEditDraft} />
                        <div className="mt-3 flex justify-end gap-2">
                          <button type="button" onClick={saveEdit} className={iconBtn} title="Salvar" aria-label="Salvar alterações" disabled={loading}>
                            <Save className="h-4 w-4 text-primary-600" />
                          </button>
                          <button type="button" onClick={() => setEditingId(null)} className={iconBtn} title="Cancelar" aria-label="Cancelar edição" disabled={loading}>
                            <X className="h-4 w-4 text-slate-500" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="font-semibold text-slate-900 dark:text-white">{p.name}</div>
                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-primary-500/10 text-primary-700 dark:text-primary-300">
                              {AUDIENCE_LABELS[p.audience ?? 'ambos']}
                            </span>
                            {!isActive && (
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300">Inativo</span>
                            )}
                          </div>
                          <div className="text-sm text-slate-700 dark:text-slate-200 mt-0.5">
                            {p.price > 0 ? formatBRL(p.price) : 'Sob orçamento'}
                            {p.priceUnit && p.price > 0 ? ` ${p.priceUnit}` : ''}
                          </div>
                          {features.length > 0 && (
                            <ul className="mt-1 text-xs text-slate-500 dark:text-slate-400 list-disc pl-4">
                              {features.map((f) => (
                                <li key={f}>{f}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(p.id);
                              setEditDraft(toDraft(p));
                            }}
                            className={iconBtn}
                            title="Editar"
                            aria-label="Editar produto"
                            disabled={loading}
                          >
                            <Pencil className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleActive(p, !isActive)}
                            className={iconBtn}
                            title={isActive ? 'Desativar' : 'Ativar'}
                            aria-label={isActive ? 'Desativar produto' : 'Ativar produto'}
                            disabled={loading}
                          >
                            {isActive ? <ToggleRight className="h-4 w-4 text-green-600" /> : <ToggleLeft className="h-4 w-4 text-red-500" />}
                          </button>
                          <button type="button" onClick={() => remove(p)} className={`${iconBtn} hover:bg-red-50 dark:hover:bg-red-900/20`} title="Excluir" aria-label="Excluir produto" disabled={loading}>
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
