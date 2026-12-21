'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileDown, MessageCircle, Shuffle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/query/queryKeys';
import { formatDateBR, todaySP } from '@/lib/tag/format';
import { downloadLeadsPdf, formatPhoneBR } from '@/lib/tag/leadsPdf';
import { dbErrorMessage, useTagTeam } from '../hooks/useTagData';
import { Badge, Card, Empty, Kpi, Loading, NoAccess, TagPage, btnPrimary, btnSecondary, inputClass, labelClass, tdClass, thClass } from '../components/ui';

interface QueueMember {
  id: string;
  name: string;
  profileId: string | null;
  dailyQuota: number;
  active: boolean;
}

interface AssignedLead {
  id: string;
  contactId: string;
  memberId: string;
  assignedOn: string;
  name: string;
  phone: string | null;
  origin: string | null;
}

interface Conversation {
  status: ConversationStatus;
  note: string | null;
  createdAt: string;
}

export const CONVERSATION_STATUS = {
  sem_resposta: 'Sem resposta',
  conversando: 'Conversando',
  interessado: 'Interessado',
  pediu_proposta: 'Pediu proposta',
  nao_quer: 'Não quer',
  numero_errado: 'Número errado',
} as const;
export type ConversationStatus = keyof typeof CONVERSATION_STATUS;

const ALL_DAYS = 'todos';

function useLeadQueue() {
  const { organizationId } = useAuth();
  return useQuery({
    queryKey: [...queryKeys.tag.all, 'lead-queue', organizationId],
    enabled: Boolean(organizationId && supabase),
    queryFn: async () => {
      const s = supabase!;
      const org = organizationId as string;
      const members = await s
        .from('tag_lead_queue_members')
        .select('id, member_name, profile_id, daily_quota, active, position')
        .eq('organization_id', org)
        .order('position')
        .order('member_name');
      if (members.error) throw members.error;

      const leads: AssignedLead[] = [];
      for (let from = 0; ; from += 1000) {
        const page = await s
          .from('tag_lead_assignments')
          .select('id, member_id, contact_id, assigned_on, contacts(name, phone, specialty)')
          .eq('organization_id', org)
          .order('assigned_on', { ascending: false })
          .order('id')
          .range(from, from + 999);
        if (page.error) throw page.error;
        for (const r of page.data ?? []) {
          const c = (Array.isArray(r.contacts) ? r.contacts[0] : r.contacts) as { name?: string; phone?: string; specialty?: string } | null;
          leads.push({
            id: String(r.id),
            contactId: String(r.contact_id),
            memberId: String(r.member_id),
            assignedOn: String(r.assigned_on),
            name: c?.name ?? '—',
            phone: c?.phone ?? null,
            origin: c?.specialty ?? null,
          });
        }
        if ((page.data ?? []).length < 1000) break;
      }

      // Última conversa registrada por lead.
      const conversations = new Map<string, Conversation>();
      for (let from = 0; ; from += 1000) {
        const page = await s
          .from('tag_lead_conversations')
          .select('contact_id, status, note, created_at')
          .eq('organization_id', org)
          .order('created_at', { ascending: false })
          .range(from, from + 999);
        if (page.error) throw page.error;
        for (const c of page.data ?? []) {
          const key = String(c.contact_id);
          if (!conversations.has(key)) {
            conversations.set(key, { status: c.status as ConversationStatus, note: c.note ?? null, createdAt: String(c.created_at) });
          }
        }
        if ((page.data ?? []).length < 1000) break;
      }

      return {
        conversations,
        members: (members.data ?? []).map(
          (m): QueueMember => ({
            id: String(m.id),
            name: String(m.member_name),
            profileId: m.profile_id ? String(m.profile_id) : null,
            dailyQuota: Number(m.daily_quota ?? 20),
            active: m.active !== false,
          })
        ),
        leads,
      };
    },
  });
}

/**
 * Leads distribuídos por dia (20 novos por pessoa, sem repetir).
 * Cada pessoa vê e exporta em PDF os próprios leads; o consultor e o
 * operacional escolhem a pessoa, e o consultor ajusta a fila.
 */
export default function MyLeadsPage() {
  const { profile } = useAuth();
  const { addToast } = useToast();
  const team = useTagTeam();
  const queue = useLeadQueue();
  const role = profile?.role;
  const isGestor = role === 'admin';
  const canChoose = role === 'admin' || role === 'secretaria';

  const members = queue.data?.members ?? [];
  const mine = members.find((m) => m.profileId && m.profileId === profile?.id) ?? null;
  const [chosen, setChosen] = useState<string>('');
  const memberId = canChoose ? chosen || mine?.id || members[0]?.id || '' : mine?.id ?? '';
  const member = members.find((m) => m.id === memberId) ?? null;

  const memberLeads = useMemo(
    () => (queue.data?.leads ?? []).filter((l) => l.memberId === memberId),
    [queue.data?.leads, memberId]
  );
  const days = useMemo(() => Array.from(new Set(memberLeads.map((l) => l.assignedOn))).sort().reverse(), [memberLeads]);
  const today = todaySP();
  const [dayChoice, setDayChoice] = useState<string>('');
  const day = dayChoice || (days.includes(today) ? today : days[0] ?? ALL_DAYS);
  const visible = useMemo(
    () => (day === ALL_DAYS ? memberLeads : memberLeads.filter((l) => l.assignedOn === day)).slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [memberLeads, day]
  );
  const periodLabel = day === ALL_DAYS ? 'Todos os dias' : `Dia ${formatDateBR(day)}`;

  const [busy, setBusy] = useState(false);
  const distributeToday = async () => {
    if (!supabase || !profile?.organization_id) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('tag_assign_daily_leads', { p_org: profile.organization_id });
    setBusy(false);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível salvar.'), 'error');
    addToast(Number(data) > 0 ? `${data} leads novos distribuídos para hoje.` : 'O lote de hoje já estava completo.', 'success');
    void queue.refetch();
  };

  const saveMember = async (m: QueueMember, patch: Partial<{ profile_id: string | null; daily_quota: number; active: boolean }>) => {
    if (!supabase) return;
    const { error } = await supabase.from('tag_lead_queue_members').update(patch).eq('id', m.id);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível salvar.'), 'error');
    void queue.refetch();
  };

  if (queue.isLoading) return <TagPage title="Meus leads"><Loading /></TagPage>;
  if (queue.error) return <TagPage title="Meus leads"><Empty>{dbErrorMessage(queue.error, 'Não foi possível carregar os leads.')}</Empty></TagPage>;
  if (!canChoose && !mine) {
    return (
      <TagPage title="Meus leads">
        <NoAccess message="Você ainda não está na fila de distribuição de leads. Fale com o consultor." />
      </TagPage>
    );
  }

  return (
    <TagPage
      title={member ? `Leads de ${member.name}` : 'Meus leads'}
      subtitle="Lista do dia para contato. Cada lead aparece para uma pessoa só. Registre aqui como foi a conversa; a venda é lançada pelo operacional."
      actions={
        <>
          {canChoose && (
            <>
              <label className="sr-only" htmlFor="fila-pessoa">Pessoa</label>
              <select id="fila-pessoa" className={`${inputClass} w-auto`} value={memberId} onChange={(e) => { setChosen(e.target.value); setDayChoice(''); }}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}{!m.active ? ' (pausado)' : ''}</option>
                ))}
              </select>
            </>
          )}
          <label className="sr-only" htmlFor="fila-dia">Dia</label>
          <select id="fila-dia" className={`${inputClass} w-auto`} value={day} onChange={(e) => setDayChoice(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>{d === today ? `Hoje (${formatDateBR(d)})` : formatDateBR(d)}</option>
            ))}
            <option value={ALL_DAYS}>Todos os dias</option>
          </select>
          <button
            type="button"
            className={btnPrimary}
            disabled={!visible.length || !member}
            onClick={() =>
              member &&
              void downloadLeadsPdf({ person: member.name, periodLabel, rows: visible }).catch(() =>
                addToast('Não foi possível gerar o PDF.', 'error')
              )
            }
          >
            <FileDown className="h-4 w-4" /> Baixar PDF
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Kpi label={day === ALL_DAYS ? 'Leads no período' : 'Leads do dia'} value={visible.length} />
        <Kpi label="Total recebido" value={memberLeads.length} hint={days.length ? `${days.length} dia(s) de distribuição` : undefined} />
        <Kpi label="Cota diária" value={member?.dailyQuota ?? 20} tone="accent" />
      </div>

      <Card title={periodLabel}>
        {visible.length === 0 ? (
          <Empty>Nenhum lead neste dia.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={thClass}>#</th>
                  <th className={thClass}>Nome</th>
                  <th className={thClass}>Telefone</th>
                  {canChoose && <th className={thClass}>Origem na planilha</th>}
                  <th className={thClass}>Dia</th>
                  <th className={thClass}>Conversa</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((l, i) => {
                  const digits = (l.phone ?? '').replace(/\D/g, '');
                  return (
                    <tr key={l.id} className="border-t border-slate-100 dark:border-white/5">
                      <td className={tdClass}>{i + 1}</td>
                      <td className={tdClass}>{l.name}</td>
                      <td className={tdClass}>
                        {digits ? (
                          <a className="inline-flex items-center gap-1 text-primary-600 hover:underline" href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">
                            <MessageCircle className="h-4 w-4" /> {formatPhoneBR(l.phone)}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      {canChoose && <td className={tdClass}>{l.origin ? <Badge>{l.origin}</Badge> : '—'}</td>}
                      <td className={tdClass}>{formatDateBR(l.assignedOn)}</td>
                      <td className={tdClass}>
                        <ConversationCell
                          lead={l}
                          last={queue.data?.conversations.get(l.contactId) ?? null}
                          onSaved={() => void queue.refetch()}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isGestor && (
        <Card
          title="Fila de distribuição"
          actions={
            <button type="button" className={btnSecondary} onClick={() => void distributeToday()} disabled={busy}>
              <Shuffle className="h-4 w-4" /> Completar o lote de hoje
            </button>
          }
        >
          <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
            Todo dia útil, às 7h, cada pessoa ativa recebe a cota de leads novos que ainda não foram de ninguém. Ligue cada nome ao usuário do CRM para o lead aparecer no painel dela.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={thClass}>Pessoa</th>
                  <th className={thClass}>Usuário do CRM</th>
                  <th className={thClass}>Cota por dia</th>
                  <th className={thClass}>Recebendo</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-t border-slate-100 dark:border-white/5">
                    <td className={tdClass}>{m.name}</td>
                    <td className={tdClass}>
                      <label className="sr-only" htmlFor={`perfil-${m.id}`}>Usuário de {m.name}</label>
                      <select
                        id={`perfil-${m.id}`}
                        className={inputClass}
                        value={m.profileId ?? ''}
                        onChange={(e) => void saveMember(m, { profile_id: e.target.value || null })}
                      >
                        <option value="">Sem usuário</option>
                        {(team.data ?? []).map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className={tdClass}>
                      <label className={labelClass} htmlFor={`cota-${m.id}`}>Leads</label>
                      <input
                        id={`cota-${m.id}`}
                        type="number"
                        min={0}
                        max={200}
                        className={`${inputClass} w-24`}
                        defaultValue={m.dailyQuota}
                        onBlur={(e) => {
                          const v = Math.max(0, Math.min(200, Number(e.target.value) || 0));
                          if (v !== m.dailyQuota) void saveMember(m, { daily_quota: v });
                        }}
                      />
                    </td>
                    <td className={tdClass}>
                      <label className="inline-flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={m.active} onChange={(e) => void saveMember(m, { active: e.target.checked })} />
                        {m.active ? 'Sim' : 'Pausado'}
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </TagPage>
  );
}

/** Registro rápido da conversa com o cliente (o vendedor não lança a venda). */
function ConversationCell({ lead, last, onSaved }: { lead: AssignedLead; last: Conversation | null; onSaved: () => void }) {
  const { profile } = useAuth();
  const { addToast } = useToast();
  const [status, setStatus] = useState<ConversationStatus>(last?.status ?? 'sem_resposta');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!supabase || !profile?.organization_id) return;
    setSaving(true);
    const { error } = await supabase.from('tag_lead_conversations').insert({
      organization_id: profile.organization_id,
      contact_id: lead.contactId,
      status,
      note: note.trim() ? note.trim().slice(0, 1000) : null,
    });
    setSaving(false);
    if (error) return addToast(dbErrorMessage(error, 'Não foi possível salvar a conversa.'), 'error');
    setNote('');
    addToast('Conversa salva.', 'success');
    onSaved();
  };

  return (
    <div className="min-w-[220px] space-y-2">
      {last && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {CONVERSATION_STATUS[last.status]} · {formatDateBR(last.createdAt)}
          {last.note ? ` · ${last.note}` : ''}
        </p>
      )}
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`conv-status-${lead.id}`}>Situação da conversa com {lead.name}</label>
        <select
          id={`conv-status-${lead.id}`}
          className={`${inputClass} w-auto`}
          value={status}
          onChange={(e) => setStatus(e.target.value as ConversationStatus)}
        >
          {(Object.keys(CONVERSATION_STATUS) as ConversationStatus[]).map((k) => (
            <option key={k} value={k}>{CONVERSATION_STATUS[k]}</option>
          ))}
        </select>
        <button type="button" className={btnSecondary} onClick={() => void save()} disabled={saving}>
          Salvar
        </button>
      </div>
      <label className="sr-only" htmlFor={`conv-note-${lead.id}`}>Anotação sobre {lead.name}</label>
      <input
        id={`conv-note-${lead.id}`}
        className={inputClass}
        placeholder="Anotação (opcional)"
        maxLength={1000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </div>
  );
}
