import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';

interface SellerRow {
  id: string;
  name: string | null;
  email: string | null;
  active: boolean | null;
}

interface ProductRow {
  id: string;
  name: string;
  active: boolean | null;
}

const pairKey = (sellerId: string, productId: string) => `${sellerId}:${productId}`;

type RuleType = 'percentual' | 'valor_fixo';
interface Rule {
  type: RuleType | null;
  value: number | null;
}

const RULE_INPUT =
  'w-20 text-xs rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 px-1.5 py-1';

/**
 * CRM Tag Saúde — define quais produtos (cotas) cada vendedor pode oferecer.
 * Somente o gestor acessa; o banco reforça a regra (RLS em seller_products e
 * trigger que impede direcionar lead com produto não liberado).
 */
export const SellerProductsManager: React.FC<{ sellerId?: string }> = ({ sellerId }) => {
  const { organizationId, profile } = useAuth();
  const { addToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [sellers, setSellers] = useState<SellerRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [allowed, setAllowed] = useState<Set<string>>(new Set());
  const [rules, setRules] = useState<Record<string, Rule>>({});
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !organizationId) return;
    setLoading(true);
    const [sellersRes, productsRes, linksRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, name, email, active')
        .eq('organization_id', organizationId)
        .eq('role', 'vendedor')
        .order('name', { ascending: true }),
      supabase
        .from('products')
        .select('id, name, active')
        .eq('organization_id', organizationId)
        .order('name', { ascending: true }),
      supabase
        .from('seller_products')
        .select('seller_id, product_id, commission_type, commission_value')
        .eq('organization_id', organizationId),
    ]);

    const firstError = sellersRes.error || productsRes.error || linksRes.error;
    if (firstError) {
      addToast('Não foi possível carregar produtos por vendedor', 'error');
    }
    setSellers((sellersRes.data as SellerRow[]) ?? []);
    setProducts((productsRes.data as ProductRow[]) ?? []);
    const links =
      (linksRes.data as { seller_id: string; product_id: string; commission_type: RuleType | null; commission_value: number | null }[]) ?? [];
    setAllowed(new Set(links.map((l) => pairKey(l.seller_id, l.product_id))));
    setRules(
      Object.fromEntries(
        links.map((l) => [
          pairKey(l.seller_id, l.product_id),
          { type: l.commission_type, value: l.commission_value === null ? null : Number(l.commission_value) },
        ])
      )
    );
    setLoading(false);
  }, [organizationId, addToast]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'test') return;
    load();
  }, [load]);

  const activeProducts = useMemo(() => products.filter((p) => p.active !== false), [products]);

  const toggle = async (sellerId: string, productId: string) => {
    if (!supabase || !organizationId) return;
    const key = pairKey(sellerId, productId);
    const isAllowed = allowed.has(key);
    setSaving(key);
    const { error } = isAllowed
      ? await supabase
          .from('seller_products')
          .delete()
          .eq('organization_id', organizationId)
          .eq('seller_id', sellerId)
          .eq('product_id', productId)
      : await supabase
          .from('seller_products')
          .insert({ organization_id: organizationId, seller_id: sellerId, product_id: productId, created_by: profile?.id ?? null });
    setSaving(null);

    if (error) {
      addToast('Não foi possível salvar a liberação', 'error');
      return;
    }
    setAllowed((prev) => {
      const next = new Set(prev);
      if (isAllowed) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Regra de comissão por vendedor × produto (P5). Alterar não recalcula
  // comissões já apuradas: o banco congela a regra a cada parcela recebida.
  const saveRule = async (sellerId: string, productId: string, next: Rule) => {
    if (!supabase || !organizationId) return;
    const key = pairKey(sellerId, productId);
    const type = next.type;
    const value = type ? next.value : null;
    if (type && (value === null || !Number.isFinite(value) || value < 0 || (type === 'percentual' && value > 100))) {
      addToast(type === 'percentual' ? 'Percentual deve estar entre 0 e 100' : 'Informe um valor válido', 'error');
      return;
    }
    setSaving(key);
    const { error } = await supabase
      .from('seller_products')
      .update({ commission_type: type, commission_value: value, updated_at: new Date().toISOString() })
      .eq('organization_id', organizationId)
      .eq('seller_id', sellerId)
      .eq('product_id', productId);
    setSaving(null);
    if (error) {
      addToast('Não foi possível salvar a regra de comissão', 'error');
      return;
    }
    setRules((prev) => ({ ...prev, [key]: { type, value } }));
    addToast('Regra de comissão salva', 'success');
  };

  if (profile?.role !== 'admin') return null;

  // Ficha do vendedor: lista vertical só com os produtos deste vendedor.
  if (sellerId) {
    if (loading) {
      return (
        <div className="flex items-center gap-2 text-sm text-slate-500 py-4">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      );
    }
    const seller = sellers.find((s) => s.id === sellerId);
    if (!seller) return <p className="text-sm text-slate-500">Disponível apenas para usuários com perfil Vendedor.</p>;
    if (activeProducts.length === 0) {
      return <p className="text-sm text-slate-500">Nenhum produto ativo. Cadastre em Configurações › Produtos.</p>;
    }
    return (
      <ul className="divide-y divide-slate-100 dark:divide-white/5 rounded-xl border border-slate-200 dark:border-white/10">
        {activeProducts.map((p) => {
          const key = pairKey(seller.id, p.id);
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                {saving === key ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                ) : (
                  <input
                    type="checkbox"
                    checked={allowed.has(key)}
                    onChange={() => toggle(seller.id, p.id)}
                    className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                  />
                )}
                {p.name}
              </label>
              {allowed.has(key) ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  Comissão
                  <RuleEditor
                    rule={rules[key] ?? { type: null, value: null }}
                    label={`Comissão de ${seller.name || seller.email} em ${p.name}`}
                    onSave={(next) => saveRule(seller.id, p.id, next)}
                  />
                </div>
              ) : (
                <span className="text-xs text-slate-400">Não autorizado</span>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="mt-10" aria-labelledby="seller-products-title">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck className="h-5 w-5 text-primary-600 dark:text-primary-400" />
        <h2 id="seller-products-title" className="text-lg font-semibold text-slate-900 dark:text-white">
          Produtos por vendedor
        </h2>
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
        Marque quais produtos cada vendedor está autorizado a oferecer e defina a comissão: percentual sobre o valor pago
        ou valor fixo por venda (proporcional a cada parcela recebida). Mudanças valem só para as próximas parcelas.
      </p>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500 py-6">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
        </div>
      ) : sellers.length === 0 || activeProducts.length === 0 ? (
        <div className="p-6 border-2 border-dashed border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-500 dark:text-slate-400">
          {sellers.length === 0
            ? 'Nenhum vendedor cadastrado. Convide vendedores em Configurações › Equipe.'
            : 'Nenhum produto ativo. Cadastre produtos acima.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-white/5">
              <tr>
                <th scope="col" className="text-left px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">
                  Vendedor
                </th>
                {activeProducts.map((p) => (
                  <th key={p.id} scope="col" className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 text-center">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {sellers.map((s) => (
                <tr key={s.id} className={s.active === false ? 'opacity-50' : undefined}>
                  <th scope="row" className="text-left px-4 py-3 font-medium text-slate-900 dark:text-white">
                    {s.name || s.email}
                    {s.active === false && <span className="ml-2 text-xs text-slate-400">(inativo)</span>}
                  </th>
                  {activeProducts.map((p) => {
                    const key = pairKey(s.id, p.id);
                    return (
                      <td key={p.id} className="px-4 py-3 text-center">
                        {saving === key ? (
                          <Loader2 className="h-4 w-4 animate-spin inline-block text-slate-400" />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={allowed.has(key)}
                              onChange={() => toggle(s.id, p.id)}
                              aria-label={`Liberar ${p.name} para ${s.name || s.email}`}
                              className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                            />
                            {allowed.has(key) && (
                              <RuleEditor
                                rule={rules[key] ?? { type: null, value: null }}
                                label={`Comissão de ${s.name || s.email} em ${p.name}`}
                                onSave={(next) => saveRule(s.id, p.id, next)}
                              />
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

function RuleEditor({ rule, label, onSave }: { rule: Rule; label: string; onSave: (r: Rule) => void }) {
  const [type, setType] = useState<RuleType | ''>(rule.type ?? '');
  const [value, setValue] = useState(rule.value === null ? '' : String(rule.value).replace('.', ','));

  useEffect(() => {
    setType(rule.type ?? '');
    setValue(rule.value === null ? '' : String(rule.value).replace('.', ','));
  }, [rule.type, rule.value]);

  const commit = (nextType: RuleType | '', nextValue: string) => {
    const parsed = nextValue.trim() === '' ? null : Number(nextValue.replace(/\./g, '').replace(',', '.'));
    if (!nextType) {
      if (rule.type !== null) onSave({ type: null, value: null });
      return;
    }
    if (parsed === null) return;
    if (nextType === rule.type && parsed === rule.value) return;
    onSave({ type: nextType, value: parsed });
  };

  return (
    <div className="flex items-center gap-1" aria-label={label}>
      <select
        className={RULE_INPUT}
        value={type}
        aria-label={`${label}: tipo`}
        onChange={(e) => {
          const t = e.target.value as RuleType | '';
          setType(t);
          commit(t, value);
        }}
      >
        <option value="">Sem regra</option>
        <option value="percentual">%</option>
        <option value="valor_fixo">R$</option>
      </select>
      {type && (
        <input
          className={RULE_INPUT}
          inputMode="decimal"
          placeholder={type === 'percentual' ? '5' : '3.000'}
          value={value}
          aria-label={`${label}: valor`}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => commit(type, value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(type, value);
          }}
        />
      )}
    </div>
  );
}
