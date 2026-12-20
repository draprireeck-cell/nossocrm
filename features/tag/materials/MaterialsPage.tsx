'use client';

import React, { useState } from 'react';
import { Download, Eye, Lock, Printer, Trash2, Upload } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { formatDateBR } from '@/lib/tag/format';
import { MATERIALS_BUCKET, MATERIAL_ACCEPT, materialPath, openTagFile, uploadTagFile } from '@/lib/tag/files';
import { MATERIAL_CATEGORY_LABELS, dbErrorMessage, useInvalidateTag, useMaterials, type MaterialCategory } from '../hooks/useTagData';
import { Badge, Card, Empty, Loading, TagPage, btnLink, btnPrimary, inputClass, labelClass } from '../components/ui';

function formatSize(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Materiais de apoio: privados por padrão; o gestor libera por perfil
 * (vendedores e/ou secretária). Abrir, baixar e imprimir por link temporário.
 */
export default function MaterialsPage() {
  const { profile, organizationId } = useAuth();
  const { addToast } = useToast();
  const invalidate = useInvalidateTag();
  const isGestor = profile?.role === 'admin';
  const materials = useMaterials();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('script_venda');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [toSellers, setToSellers] = useState(false);
  const [toSecretary, setToSecretary] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);

  const upload = async () => {
    if (!supabase || !organizationId || !file) return;
    if (!title.trim()) return addToast('Informe o título do material', 'error');
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('materials')
        .insert({
          organization_id: organizationId,
          title: title.trim(),
          category,
          description: description.trim() || null,
          visible_to_vendedor: toSellers,
          visible_to_secretaria: toSecretary,
          file_name: file.name,
          mime_type: file.type || null,
          file_size: file.size,
          uploaded_by: profile?.id ?? null,
        })
        .select('id')
        .single();
      if (error) throw error;
      try {
        const path = await uploadTagFile(MATERIALS_BUCKET, materialPath(organizationId, data.id, file.name), file);
        const { error: upErr } = await supabase.from('materials').update({ file_path: path }).eq('id', data.id);
        if (upErr) throw upErr;
      } catch (err) {
        await supabase.from('materials').delete().eq('id', data.id);
        throw err;
      }
      addToast('Material publicado', 'success');
      setTitle('');
      setDescription('');
      setFile(null);
      setFileKey((k) => k + 1);
      invalidate();
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível publicar o material'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (id: string, field: 'visible_to_vendedor' | 'visible_to_secretaria', value: boolean) => {
    if (!supabase) return;
    const { error } = await supabase.from('materials').update({ [field]: value, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível alterar a visibilidade'), 'error');
    invalidate();
  };

  const remove = async (id: string, path: string | null) => {
    if (!supabase || !window.confirm('Excluir este material?')) return;
    if (path) await supabase.storage.from(MATERIALS_BUCKET).remove([path]);
    const { error } = await supabase.from('materials').delete().eq('id', id);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível excluir'), 'error');
    addToast('Material excluído', 'success');
    invalidate();
  };

  const open = (path: string | null, download = false) => {
    if (!path) return;
    openTagFile(MATERIALS_BUCKET, path, download).catch((e) => addToast(e.message, 'error'));
  };

  const grouped = (Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategory[])
    .map((cat) => ({ cat, items: (materials.data ?? []).filter((m) => m.category === cat) }))
    .filter((g) => g.items.length > 0);

  return (
    <TagPage title="Materiais" subtitle="Contratos, scripts, marketing e planilha modelo. Arquivos privados, liberados por perfil.">
      {isGestor && (
        <Card title="Publicar material" icon={Upload} bodyClassName="grid gap-3 md:grid-cols-6 items-end">
          <div className="md:col-span-2">
            <label className={labelClass} htmlFor="mat-titulo">Título</label>
            <input id="mat-titulo" className={inputClass} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="mat-cat">Categoria</label>
            <select id="mat-cat" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as MaterialCategory)}>
              {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategory[]).map((c) => (
                <option key={c} value={c}>{MATERIAL_CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className={labelClass} htmlFor="mat-desc">Descrição (opcional)</label>
            <input id="mat-desc" className={inputClass} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className={labelClass} htmlFor="mat-arquivo">Arquivo (PDF, JPG, DOC, planilha — até 25 MB)</label>
            <input key={fileKey} id="mat-arquivo" type="file" accept={MATERIAL_ACCEPT} className="text-xs" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <fieldset className="md:col-span-3 flex flex-wrap gap-4 text-sm text-slate-700 dark:text-slate-200">
            <legend className={labelClass}>Liberar para</legend>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={toSellers} onChange={(e) => setToSellers(e.target.checked)} /> Vendedores
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={toSecretary} onChange={(e) => setToSecretary(e.target.checked)} /> Operacional
            </label>
            {!toSellers && !toSecretary && <span className="text-xs text-slate-500 flex items-center gap-1"><Lock className="h-3 w-3" /> Somente o gestor verá</span>}
          </fieldset>
          <div className="flex justify-end">
            <button type="button" className={btnPrimary} disabled={!file || !title.trim() || saving} onClick={upload}>
              {saving ? 'Enviando…' : 'Publicar'}
            </button>
          </div>
        </Card>
      )}

      {materials.isLoading && <Loading />}
      {!materials.isLoading && grouped.length === 0 && <Empty>Nenhum material disponível para o seu perfil.</Empty>}

      {grouped.map((g) => (
        <Card key={g.cat} title={MATERIAL_CATEGORY_LABELS[g.cat]} bodyClassName="p-0">
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {g.items.map((m) => (
              <li key={m.id} className="flex flex-col gap-2 px-5 py-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</div>
                  <div className="text-xs text-slate-500">
                    {[m.description, m.fileName, formatSize(m.fileSize), formatDateBR(m.createdAt)].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {isGestor && (
                    <>
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <input type="checkbox" checked={m.visibleToVendedor} onChange={(e) => toggle(m.id, 'visible_to_vendedor', e.target.checked)} /> Vendedores
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <input type="checkbox" checked={m.visibleToSecretaria} onChange={(e) => toggle(m.id, 'visible_to_secretaria', e.target.checked)} /> Operacional
                      </label>
                      {!m.visibleToVendedor && !m.visibleToSecretaria && <Badge><Lock className="h-3 w-3" /> Privado</Badge>}
                    </>
                  )}
                  <button type="button" className={btnLink} onClick={() => open(m.filePath)} disabled={!m.filePath}>
                    <Eye className="h-3 w-3" /> Abrir
                  </button>
                  <button type="button" className={btnLink} onClick={() => open(m.filePath)} disabled={!m.filePath} title="Abre o arquivo para impressão">
                    <Printer className="h-3 w-3" /> Imprimir
                  </button>
                  <button type="button" className={btnLink} onClick={() => open(m.filePath, true)} disabled={!m.filePath}>
                    <Download className="h-3 w-3" /> Baixar
                  </button>
                  {isGestor && (
                    <button type="button" className={`${btnLink} text-rose-600 dark:text-rose-400`} onClick={() => remove(m.id, m.filePath)} aria-label={`Excluir ${m.title}`}>
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </TagPage>
  );
}
