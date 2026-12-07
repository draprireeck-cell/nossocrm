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

/**
 * CRM TAG — define quais produtos (cotas) cada vendedor pode oferecer.
 * Somente o gestor acessa; o banco reforça a regra (RLS em seller_products e
 * trigger que impede direcionar lead com produto não liberado).
 */
export const SellerProductsManager: React.FC = () => {
  const { organizationId, profile } = useAuth();
  const { addToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [sellers, setSellers] = useState<SellerRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [allowed, setAllowed] = useState<Set<string>>(new Set());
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
        .select('seller_id, product_id')
        .eq('organization_id', organizationId),
    ]);

    const firstError = sellersRes.error || productsRes.error || linksRes.error;
    if (firstError) {
      addToast('Não foi possível carregar produtos por vendedor', 'error');
    }
    setSellers((sellersRes.data as SellerRow[]) ?? []);
    setProducts((productsRes.data as ProductRow[]) ?? []);
    setAllowed(
      new Set(((linksRes.data as { seller_id: string; product_id: string }[]) ?? []).map((l) => pairKey(l.seller_id, l.product_id)))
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

  if (profile?.role !== 'admin') return null;

  return (
    <section className="mt-10" aria-labelledby="seller-products-title">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck className="h-5 w-5 text-primary-600 dark:text-primary-400" />
        <h2 id="seller-products-title" className="text-lg font-semibold text-slate-900 dark:text-white">
          Produtos por vendedor
        </h2>
      </div>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
        Marque quais produtos cada vendedor está autorizado a oferecer. Só é possível direcionar um lead com produto liberado
        para o vendedor escolhido.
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
                          <input
                            type="checkbox"
                            checked={allowed.has(key)}
                            onChange={() => toggle(s.id, p.id)}
                            aria-label={`Liberar ${p.name} para ${s.name || s.email}`}
                            className="h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                          />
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
