/**
 * CRM TAG — arquivos privados (Supabase Storage).
 *
 * Caminhos (validados pelas políticas do Storage):
 *   tag-documents/{org}/deal/{deal_id}/…        contratos de intenção/definitivo
 *   tag-documents/{org}/installment/{id}/…      comprovantes de parcelas
 *   tag-documents/{org}/finance/{uuid}/…        comprovantes de lançamentos
 *   tag-materials/{org}/{material_id}/…         materiais de apoio
 */
import { supabase } from '@/lib/supabase';

export const DOCUMENTS_BUCKET = 'tag-documents';
export const MATERIALS_BUCKET = 'tag-materials';

export type TagBucket = typeof DOCUMENTS_BUCKET | typeof MATERIALS_BUCKET;
export type DocumentKind = 'deal' | 'installment' | 'finance';

export const DOCUMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx';
export const MATERIAL_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.csv';

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_MATERIAL_BYTES = 25 * 1024 * 1024;

function safeFileName(name: string): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'arquivo';
}

export function documentPath(orgId: string, kind: DocumentKind, recordId: string, fileName: string): string {
  return `${orgId}/${kind}/${recordId}/${crypto.randomUUID()}-${safeFileName(fileName)}`;
}

export function materialPath(orgId: string, materialId: string, fileName: string): string {
  return `${orgId}/${materialId}/${crypto.randomUUID()}-${safeFileName(fileName)}`;
}

/** Envia o arquivo e devolve o caminho salvo. Lança Error com mensagem amigável. */
export async function uploadTagFile(bucket: TagBucket, path: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Supabase não configurado');
  const max = bucket === MATERIALS_BUCKET ? MAX_MATERIAL_BYTES : MAX_DOCUMENT_BYTES;
  if (file.size > max) throw new Error(`Arquivo acima do limite de ${Math.round(max / 1024 / 1024)} MB`);
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (error) throw new Error('Não foi possível enviar o arquivo. Verifique o formato (PDF, JPG, PNG, DOC).');
  return path;
}

/** Abre o arquivo privado com link temporário (60 s). */
export async function openTagFile(bucket: TagBucket, path: string, download = false): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');
  const fileName = path.split('/').pop()?.replace(/^[0-9a-f-]{36}-/, '') ?? 'arquivo';
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, 60, download ? { download: fileName } : undefined);
  if (error || !data?.signedUrl) throw new Error('Arquivo indisponível ou sem permissão');
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
}

export function displayFileName(path: string | null | undefined): string {
  if (!path) return '';
  return path.split('/').pop()?.replace(/^[0-9a-f-]{36}-/, '') ?? '';
}
