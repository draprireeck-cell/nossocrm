import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { detectCsvDelimiter, parseCsv, type CsvDelimiter } from '@/lib/utils/csv';
import { looksLikeXlsx, readXlsxRows } from '@/lib/utils/xlsx';
import { normalizePhoneE164 } from '@/lib/phone';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

export const maxDuration = 120;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 10_000;
const PREVIEW_LIMIT = 50;

const ImportModeSchema = z.enum(['create_only', 'upsert_by_email', 'skip_duplicates_by_email']);
type ImportMode = z.infer<typeof ImportModeSchema>;

const BooleanStringSchema = z
  .string()
  .optional()
  .transform(v => (v ?? '').toLowerCase())
  .transform(v => v === 'true' || v === '1' || v === 'yes' || v === 'on');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UF_SET = new Set(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']);

function normalizeHeader(h: string) {
  return (h || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

type ParsedRow = {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  role?: string;
  company?: string;
  status?: string;
  stage?: string;
  notes?: string;
  specialty?: string;
  city?: string;
  instagram?: string;
  website?: string;
  crmNumber?: string;
  crmUf?: string;
  source?: string;
};

const HEADER_SYNONYMS: Record<keyof ParsedRow, string[]> = {
  name: ['name', 'nome', 'nome completo', 'full name', 'comprador', 'nome do comprador', 'medico', 'nome do medico'],
  firstName: ['first name', 'firstname', 'primeiro nome'],
  lastName: ['last name', 'lastname', 'sobrenome'],
  email: ['email', 'e-mail', 'e-mail address', 'mail'],
  phone: ['phone', 'telefone', 'celular', 'fone'],
  whatsapp: ['whatsapp', 'whats', 'wpp', 'zap'],
  role: ['role', 'cargo', 'titulo', 'title', 'funcao', 'funcao/cargo'],
  company: ['company', 'empresa', 'clinica', 'conta', 'account', 'organization', 'organizacao'],
  status: ['status', 'situacao'],
  stage: ['stage', 'lifecycle stage', 'ciclo de vida'],
  notes: ['notes', 'nota', 'notas', 'observacoes', 'observacao', 'obs', 'informacao adicional', 'informacoes adicionais'],
  specialty: ['specialty', 'especialidade', 'segmento', 'profissao', 'profissão', 'ramo', 'perfil'],
  city: ['city', 'cidade', 'municipio'],
  instagram: ['instagram', 'insta'],
  website: ['website', 'site', 'url'],
  crmNumber: ['crm', 'cfm', 'crm/cfm', 'numero crm', 'crm numero', 'cpf', 'cnpj', 'cpf/cnpj', 'documento'],
  crmUf: ['uf', 'uf crm', 'crm uf', 'estado'],
  source: ['source', 'origem', 'canal', 'canal do primeiro contato', 'origem/canal'],
};

function buildHeaderIndex(headers: string[]) {
  const idx = new Map<string, number>();
  headers.forEach((h, i) => {
    const key = normalizeHeader(h);
    if (key && !idx.has(key)) idx.set(key, i);
  });

  const mapping = {} as Record<keyof ParsedRow, number | undefined>;
  for (const field of Object.keys(HEADER_SYNONYMS) as Array<keyof ParsedRow>) {
    mapping[field] = undefined;
    for (const s of HEADER_SYNONYMS[field]) {
      const found = idx.get(normalizeHeader(s));
      if (found !== undefined) {
        mapping[field] = found;
        break;
      }
    }
  }
  return mapping;
}

function getCell(row: string[], idx: number | undefined): string | undefined {
  if (idx === undefined) return undefined;
  const t = (row[idx] ?? '').trim();
  return t ? t : undefined;
}

function normalizeStatus(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const s = normalizeHeader(v).toUpperCase();
  if (s === 'ACTIVE' || s === 'ATIVO') return 'ACTIVE';
  if (s === 'INACTIVE' || s === 'INATIVO') return 'INACTIVE';
  if (s === 'CHURNED' || s === 'PERDIDO' || s === 'CANCELADO') return 'CHURNED';
  return undefined;
}

function normalizeStage(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const s = normalizeHeader(v).toUpperCase();
  if (s === 'LEAD') return 'LEAD';
  if (s === 'MQL') return 'MQL';
  if (s === 'PROSPECT' || s === 'OPORTUNIDADE') return 'PROSPECT';
  if (s === 'CUSTOMER' || s === 'CLIENTE') return 'CUSTOMER';
  if (s === 'OTHER' || s === 'OUTRO' || s === 'OUTROS') return 'OTHER';
  return undefined;
}

type RowAction = 'create' | 'update' | 'skip';

/**
 * POST /api/contacts/import
 *
 * Importa leads de planilha Excel (.xlsx) ou CSV.
 * - `dryRun=true`: valida e devolve a prévia (ações por linha, erros), sem gravar.
 * - Somente gestor e secretária importam (o banco também impõe via RLS).
 */
export async function POST(req: Request) {
  // Mitigação CSRF: grava dados com cookie de sessão.
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const supabase = await createClient();

    // Auth antes de qualquer processamento.
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('organization_id, role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile?.organization_id) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }
    if (profile.role !== 'admin' && profile.role !== 'secretaria') {
      return NextResponse.json({ error: 'Somente o consultor e o operacional podem importar leads.' }, { status: 403 });
    }
    const orgId = profile.organization_id as string;

    const form = await req.formData();
    const file = form.get('file');
    const delimiterRaw = form.get('delimiter');
    const createCompanies = BooleanStringSchema.parse(String(form.get('createCompanies') ?? 'true'));
    const dryRun = BooleanStringSchema.parse(String(form.get('dryRun') ?? 'false'));

    const modeResult = ImportModeSchema.safeParse(String(form.get('mode') ?? 'upsert_by_email'));
    if (!modeResult.success) {
      return NextResponse.json({ error: 'Parâmetro mode inválido.' }, { status: 400 });
    }
    const mode: ImportMode = modeResult.data;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Arquivo não enviado (field "file").' }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Arquivo acima de 10 MB.' }, { status: 413 });
    }

    // Excel (.xlsx) ou CSV
    const bytes = Buffer.from(await file.arrayBuffer());
    let headers: string[];
    let rows: string[][];
    let format: 'xlsx' | 'csv';
    let delimiter: CsvDelimiter | null = null;

    if (looksLikeXlsx(bytes)) {
      format = 'xlsx';
      try {
        const all = readXlsxRows(bytes);
        headers = all[0] ?? [];
        rows = all.slice(1);
      } catch (e) {
        return NextResponse.json({ error: (e as Error).message || 'Não foi possível ler a planilha.' }, { status: 400 });
      }
    } else {
      format = 'csv';
      const text = bytes.toString('utf8').replace(/^﻿/, '');
      delimiter =
        delimiterRaw === ',' || delimiterRaw === ';' || delimiterRaw === '\t'
          ? (delimiterRaw as CsvDelimiter)
          : detectCsvDelimiter(text);
      ({ headers, rows } = parseCsv(text, delimiter));
    }

    if (!headers.length) {
      return NextResponse.json({ error: 'Planilha sem cabeçalho (primeira linha).' }, { status: 400 });
    }
    if (rows.length > MAX_ROWS) {
      return NextResponse.json({ error: `Máximo de ${MAX_ROWS} linhas por importação.` }, { status: 400 });
    }

    const mapping = buildHeaderIndex(headers);
    if (mapping.name === undefined && mapping.firstName === undefined) {
      return NextResponse.json(
        { error: 'Coluna "Nome" não encontrada. Use a planilha modelo.', detectedHeaders: headers },
        { status: 400 }
      );
    }

    // Parse + validação
    const parsed: Array<{ rowNumber: number; data: ParsedRow }> = [];
    const errors: Array<{ rowNumber: number; message: string }> = [];
    const warnings: Array<{ rowNumber: number; message: string }> = [];
    const seenEmails = new Map<string, number>();

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const rowNumber = i + 2; // +1 cabeçalho, +1 base 1
      if (!r.some(c => (c ?? '').trim())) continue;

      const firstName = getCell(r, mapping.firstName);
      const lastName = getCell(r, mapping.lastName);
      const name = getCell(r, mapping.name);
      const computedName = (firstName || lastName) ? [firstName, lastName].filter(Boolean).join(' ').trim() : name;

      if (!computedName) {
        errors.push({ rowNumber, message: 'Nome do comprador é obrigatório.' });
        continue;
      }

      const email = getCell(r, mapping.email)?.toLowerCase();
      if (email && !EMAIL_RE.test(email)) {
        errors.push({ rowNumber, message: `E-mail inválido: ${email}` });
        continue;
      }
      if (email) {
        const firstRow = seenEmails.get(email);
        if (firstRow !== undefined) {
          errors.push({ rowNumber, message: `E-mail repetido na planilha (mesmo da linha ${firstRow}).` });
          continue;
        }
        seenEmails.set(email, rowNumber);
      }

      const crmUfRaw = getCell(r, mapping.crmUf)?.toUpperCase();
      if (crmUfRaw && !UF_SET.has(crmUfRaw)) {
        warnings.push({ rowNumber, message: `UF "${crmUfRaw}" não reconhecida — campo ignorado.` });
      }

      const specialty = getCell(r, mapping.specialty);
      if (!specialty) {
        warnings.push({ rowNumber, message: 'Segmento não informado.' });
      }

      parsed.push({
        rowNumber,
        data: {
          name: computedName,
          email,
          phone: getCell(r, mapping.phone),
          whatsapp: getCell(r, mapping.whatsapp),
          role: getCell(r, mapping.role),
          company: getCell(r, mapping.company),
          status: normalizeStatus(getCell(r, mapping.status)),
          stage: normalizeStage(getCell(r, mapping.stage)),
          notes: getCell(r, mapping.notes),
          specialty,
          city: getCell(r, mapping.city),
          instagram: getCell(r, mapping.instagram),
          website: getCell(r, mapping.website),
          crmNumber: getCell(r, mapping.crmNumber),
          crmUf: crmUfRaw && UF_SET.has(crmUfRaw) ? crmUfRaw : undefined,
          source: getCell(r, mapping.source),
        },
      });
    }

    // Contatos existentes por e-mail (deduplicação)
    const emails = Array.from(seenEmails.keys());
    const contactIdsByEmail = new Map<string, string[]>();
    for (let i = 0; i < emails.length; i += 500) {
      const chunk = emails.slice(i, i + 500);
      const { data: existing, error: existingError } = await supabase
        .from('contacts')
        .select('id,email')
        .eq('organization_id', orgId)
        .in('email', chunk)
        .is('deleted_at', null);

      if (existingError) {
        return NextResponse.json({ error: existingError.message }, { status: 400 });
      }
      for (const c of (existing || []) as Array<{ id: string; email: string | null }>) {
        const em = (c.email || '').toLowerCase().trim();
        if (!em) continue;
        contactIdsByEmail.set(em, [...(contactIdsByEmail.get(em) || []), c.id]);
      }
    }

    // Decide a ação de cada linha
    const plan: Array<{ rowNumber: number; data: ParsedRow; action: RowAction; existingId?: string }> = [];
    for (const p of parsed) {
      const existingIds = p.data.email ? (contactIdsByEmail.get(p.data.email) || []) : [];
      if (mode === 'create_only' || existingIds.length === 0) {
        plan.push({ ...p, action: 'create' });
      } else if (mode === 'skip_duplicates_by_email') {
        plan.push({ ...p, action: 'skip' });
      } else if (existingIds.length > 1) {
        errors.push({ rowNumber: p.rowNumber, message: `E-mail duplicado no CRM (${existingIds.length} registros). Importação ambígua.` });
      } else {
        plan.push({ ...p, action: 'update', existingId: existingIds[0] });
      }
    }

    const count = (a: RowAction) => plan.filter(p => p.action === a).length;

    if (dryRun) {
      errors.sort((a, b) => a.rowNumber - b.rowNumber);
      return NextResponse.json({
        ok: true,
        dryRun: true,
        format,
        delimiter,
        mode,
        detectedHeaders: headers,
        mappedColumns: Object.entries(mapping)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => ({ field: k, header: headers[v as number] })),
        totals: {
          rows: rows.length,
          valid: plan.length,
          toCreate: count('create'),
          toUpdate: count('update'),
          toSkip: count('skip'),
          errors: errors.length,
          warnings: warnings.length,
        },
        preview: plan.slice(0, PREVIEW_LIMIT).map(p => ({ rowNumber: p.rowNumber, action: p.action, ...p.data })),
        errors,
        warnings,
      });
    }

    if (!plan.length) {
      return NextResponse.json({ error: 'Nenhuma linha válida para importar.', errors }, { status: 400 });
    }

    // Empresas/clínicas: pré-carrega e cria as que faltam
    const { data: companies, error: companiesError } = await supabase
      .from('crm_companies')
      .select('id,name')
      .eq('organization_id', orgId)
      .is('deleted_at', null);

    if (companiesError) {
      return NextResponse.json({ error: companiesError.message }, { status: 400 });
    }

    const companyIdByName = new Map<string, string>();
    for (const c of (companies || []) as Array<{ id: string; name: string }>) {
      if (c?.id && c?.name) companyIdByName.set(normalizeHeader(c.name), c.id);
    }

    if (createCompanies) {
      const missing = new Set<string>();
      for (const p of plan) {
        const companyName = (p.data.company || '').trim();
        if (companyName && !companyIdByName.has(normalizeHeader(companyName))) missing.add(companyName);
      }
      if (missing.size) {
        const { data: createdCompanies, error: createCompaniesError } = await supabase
          .from('crm_companies')
          .insert(Array.from(missing).map(name => ({ name, organization_id: orgId })))
          .select('id,name');
        if (createCompaniesError) {
          return NextResponse.json({ error: createCompaniesError.message }, { status: 400 });
        }
        for (const c of (createdCompanies || []) as Array<{ id: string; name: string }>) {
          if (c?.id && c?.name) companyIdByName.set(normalizeHeader(c.name), c.id);
        }
      }
    }

    let created = 0;
    let updated = 0;
    const skipped = count('skip');

    const insertBatch: Array<{ rowNumber: number; payload: Record<string, unknown> }> = [];
    const flushInsert = async () => {
      if (!insertBatch.length) return;
      const { error: insertError } = await supabase.from('contacts').insert(insertBatch.map(i => i.payload));
      if (insertError) {
        for (const item of insertBatch) errors.push({ rowNumber: item.rowNumber, message: insertError.message });
      } else {
        created += insertBatch.length;
      }
      insertBatch.length = 0;
    };

    for (const p of plan) {
      if (p.action === 'skip') continue;
      const d = p.data;
      const companyName = (d.company || '').trim();
      const companyId = companyName ? companyIdByName.get(normalizeHeader(companyName)) : undefined;
      const phoneE164 = d.phone ? normalizePhoneE164(d.phone) : undefined;

      // Campos ausentes na planilha não sobrescrevem dados existentes no update.
      const fields: Record<string, unknown> = {
        name: d.name || '',
        email: d.email || null,
        phone: phoneE164 || null,
        role: d.role || null,
        client_company_id: companyId || null,
        notes: d.notes || null,
        specialty: d.specialty || null,
        city: d.city || null,
        whatsapp: d.whatsapp || null,
        instagram: d.instagram || null,
        website: d.website || null,
        crm_number: d.crmNumber || null,
        crm_uf: d.crmUf || null,
        source: d.source || null,
        updated_at: new Date().toISOString(),
      };

      if (p.action === 'update' && p.existingId) {
        const patch = Object.fromEntries(
          Object.entries(fields).filter(([k, v]) => v !== null || k === 'updated_at')
        );
        if (d.status) patch.status = d.status;
        if (d.stage) patch.stage = d.stage;
        const { error: updateError } = await supabase
          .from('contacts')
          .update(patch)
          .eq('id', p.existingId)
          .eq('organization_id', orgId);
        if (updateError) errors.push({ rowNumber: p.rowNumber, message: updateError.message });
        else updated += 1;
        continue;
      }

      insertBatch.push({
        rowNumber: p.rowNumber,
        payload: {
          ...fields,
          status: d.status || 'ACTIVE',
          stage: d.stage || 'LEAD',
          organization_id: orgId,
        },
      });
      if (insertBatch.length >= 200) await flushInsert();
    }

    await flushInsert();
    errors.sort((a, b) => a.rowNumber - b.rowNumber);

    return NextResponse.json({
      ok: true,
      format,
      delimiter,
      mode,
      totals: {
        rows: rows.length,
        parsed: plan.length,
        created,
        updated,
        skipped,
        errors: errors.length,
        warnings: warnings.length,
      },
      errors,
      warnings,
      detectedHeaders: headers,
    });
  } catch (e) {
    console.error('[contacts/import] Unexpected error:', e);
    return NextResponse.json({ error: 'Erro inesperado ao importar.' }, { status: 500 });
  }
}
