'use client';

import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Mail, Play } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/query/queryKeys';
import {
  ALERT_KEYS,
  ALERT_META,
  ROLE_LABELS,
  isValidEmail,
  mergeAlertRules,
  type AlertKey,
  type AlertRole,
  type AlertRules,
} from '@/lib/tag/alerts';
import { dbErrorMessage } from '../hooks/useTagData';
import { Badge, Card, Loading, Notice, btnPrimary, btnSecondary, inputClass, labelClass } from '../components/ui';

type SettingsRow = {
  email_enabled: boolean;
  sender_email: string | null;
  sender_name: string;
  daily_hour: number;
  rules: unknown;
};

function useAlertSettings(orgId: string | null) {
  return useQuery({
    queryKey: queryKeys.tag.alertSettings(orgId),
    enabled: Boolean(supabase && orgId),
    queryFn: async (): Promise<SettingsRow | null> => {
      const { data, error } = await supabase!
        .from('tag_alert_settings')
        .select('email_enabled, sender_email, sender_name, daily_hour, rules')
        .maybeSingle();
      if (error) throw error;
      return data as SettingsRow | null;
    },
  });
}

/**
 * Configurações → Alertas (P11). Somente o gestor.
 * O e-mail remetente fica em branco até o gestor definir; sem ele, os alertas
 * aparecem apenas no sino do sistema.
 */
export function AlertSettingsSection() {
  const { profile, organizationId } = useAuth();
  const { addToast } = useToast();
  const qc = useQueryClient();
  const settings = useAlertSettings(organizationId);

  const [senderEmail, setSenderEmail] = useState('');
  const [senderName, setSenderName] = useState('CRM Tag Saúde Klinik');
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [dailyHour, setDailyHour] = useState(7);
  const [rules, setRules] = useState<AlertRules>(mergeAlertRules({}));
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setSenderEmail(s.sender_email ?? '');
    setSenderName(s.sender_name);
    setEmailEnabled(s.email_enabled);
    setDailyHour(s.daily_hour);
    setRules(mergeAlertRules(s.rules));
  }, [settings.data]);

  if (profile?.role !== 'admin') {
    return <Notice>Somente o gestor configura os alertas.</Notice>;
  }
  if (settings.isLoading) return <Loading />;

  const emailOk = senderEmail.trim() === '' || isValidEmail(senderEmail);
  const canEnableEmail = senderEmail.trim() !== '' && emailOk;

  const patch = (key: AlertKey, change: Partial<AlertRules[AlertKey]>) =>
    setRules((r) => ({ ...r, [key]: { ...r[key], ...change } }));

  const toggleRole = (key: AlertKey, field: 'to' | 'escalate_to', role: AlertRole) => {
    const current = rules[key][field] ?? [];
    patch(key, { [field]: current.includes(role) ? current.filter((x) => x !== role) : [...current, role] });
  };

  const save = async () => {
    if (!supabase || !organizationId) return;
    if (!emailOk) return addToast('E-mail remetente inválido', 'error');
    setSaving(true);
    try {
      const { error } = await supabase.from('tag_alert_settings').upsert(
        {
          organization_id: organizationId,
          sender_email: senderEmail.trim() || null,
          sender_name: senderName.trim() || 'CRM Tag Saúde Klinik',
          email_enabled: canEnableEmail && emailEnabled,
          daily_hour: dailyHour,
          rules,
        },
        { onConflict: 'organization_id' }
      );
      if (error) throw error;
      addToast('Alertas salvos', 'success');
      qc.invalidateQueries({ queryKey: queryKeys.tag.alertSettings(organizationId) });
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível salvar os alertas'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const runNow = async () => {
    if (!supabase) return;
    setRunning(true);
    try {
      const { data, error } = await supabase.rpc('tag_run_alerts_now');
      if (error) throw error;
      const n = Number(data ?? 0);
      addToast(n === 0 ? 'Nenhum alerta novo' : `${n} alerta(s) gerado(s)`, 'success');
      qc.invalidateQueries({ queryKey: ['system_notifications'] });
    } catch (err) {
      addToast(dbErrorMessage(err, 'Não foi possível verificar os alertas'), 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <Card title="Envio por e-mail" icon={Mail} bodyClassName="grid gap-4 md:grid-cols-4 items-end">
        <div className="md:col-span-2">
          <label className={labelClass} htmlFor="al-remetente">E-mail remetente</label>
          <input
            id="al-remetente"
            type="email"
            className={inputClass}
            placeholder="A definir — ex.: alertas@seudominio.com.br"
            value={senderEmail}
            onChange={(e) => setSenderEmail(e.target.value)}
            aria-invalid={!emailOk}
          />
          {!emailOk && <p className="mt-1 text-xs text-rose-600">Informe um e-mail válido.</p>}
        </div>
        <div>
          <label className={labelClass} htmlFor="al-nome">Nome do remetente</label>
          <input id="al-nome" className={inputClass} maxLength={80} value={senderName} onChange={(e) => setSenderName(e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="al-hora">Horário dos diários</label>
          <select id="al-hora" className={inputClass} value={dailyHour} onChange={(e) => setDailyHour(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{String(h).padStart(2, '0')}h (São Paulo)</option>
            ))}
          </select>
        </div>
        <label className="md:col-span-4 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={canEnableEmail && emailEnabled}
            disabled={!canEnableEmail}
            onChange={(e) => setEmailEnabled(e.target.checked)}
          />
          Enviar os alertas também por e-mail
          {!canEnableEmail && <Badge>Defina o remetente para ativar</Badge>}
        </label>
        <p className="md:col-span-4 text-xs text-slate-500">
          Sem remetente, os alertas aparecem só no sino do sistema. O domínio do remetente precisa estar verificado no serviço de envio (Resend).
        </p>
      </Card>

      <Card
        title="Eventos"
        icon={BellRing}
        bodyClassName="p-0"
        actions={
          <button type="button" className={btnSecondary} onClick={runNow} disabled={running}>
            <Play className="h-4 w-4" /> {running ? 'Verificando…' : 'Verificar agora'}
          </button>
        }
      >
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {ALERT_KEYS.map((key) => {
            const meta = ALERT_META[key];
            const rule = rules[key];
            return (
              <li key={key} className="grid gap-3 px-5 py-4 md:grid-cols-12 md:items-center">
                <label className="md:col-span-4 flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={rule.enabled} onChange={(e) => patch(key, { enabled: e.target.checked })} />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900 dark:text-white">{meta.label}</span>
                    <span className="block text-xs text-slate-500">{meta.when}</span>
                  </span>
                </label>
                <div className="md:col-span-3 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  {rule.days !== undefined && (
                    <label className="flex items-center gap-1">
                      {key === 'parcela_a_vencer' ? 'Avisar' : 'Após'}
                      <input type="number" min={1} max={90} className={`${inputClass} w-16 py-1`} value={rule.days}
                        onChange={(e) => patch(key, { days: Math.max(1, Number(e.target.value) || 1) })} aria-label={`Dias — ${meta.label}`} />
                      dias{key === 'parcela_a_vencer' ? ' antes' : ''}
                    </label>
                  )}
                  {rule.escalate_days !== undefined && (
                    <label className="flex items-center gap-1">
                      Gestor após
                      <input type="number" min={1} max={180} className={`${inputClass} w-16 py-1`} value={rule.escalate_days}
                        onChange={(e) => patch(key, { escalate_days: Math.max(1, Number(e.target.value) || 1) })} aria-label="Dias para escalonar" />
                      dias
                    </label>
                  )}
                  {rule.remind_hours !== undefined && (
                    <label className="flex items-center gap-1">
                      Lembrete após
                      <input type="number" min={1} max={168} className={`${inputClass} w-16 py-1`} value={rule.remind_hours}
                        onChange={(e) => patch(key, { remind_hours: Math.max(1, Number(e.target.value) || 1) })} aria-label="Horas para lembrete" />
                      h
                    </label>
                  )}
                </div>
                <fieldset className="md:col-span-5 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <legend className="sr-only">Destinatários — {meta.label}</legend>
                  {meta.roles.map((role) => (
                    <label key={role} className="flex items-center gap-1.5">
                      <input type="checkbox" checked={rule.to.includes(role)} onChange={() => toggleRole(key, 'to', role)} />
                      {ROLE_LABELS[role]}
                    </label>
                  ))}
                </fieldset>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="flex justify-end">
        <button type="button" className={btnPrimary} onClick={save} disabled={saving || !emailOk}>
          {saving ? 'Salvando…' : 'Salvar alertas'}
        </button>
      </div>
    </div>
  );
}
