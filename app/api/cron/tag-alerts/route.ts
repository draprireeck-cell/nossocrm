import { createStaticAdminClient } from '@/lib/supabase/server';
import { buildAlertEmail } from '@/lib/tag/alerts';

export const maxDuration = 60;

function json<T>(body: T, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

const MAX_ATTEMPTS = 3;
const BATCH = 50;

type PendingRow = {
  id: string;
  organization_id: string;
  title: string;
  message: string;
  link: string | null;
  email_attempts: number;
  created_at: string;
  recipient: { email: string | null } | null;
};

/**
 * GET /api/cron/tag-alerts — despachante de e-mails dos alertas TAG (P11).
 *
 * 1. Roda o motor de alertas (idempotente; o pg_cron também roda a cada 15 min).
 * 2. Envia por e-mail os alertas pendentes das organizações com remetente
 *    configurado em Configurações → Alertas (via Resend: RESEND_API_KEY).
 *
 * Protegido por CRON_SECRET (Bearer). Agendado pelo Cron Trigger do Cloudflare.
 */
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get('Authorization') !== `Bearer ${cronSecret}`) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const admin = createStaticAdminClient();
  const run = await admin.rpc('tag_run_alerts_now');
  const generated = run.error ? 0 : Number(run.data ?? 0);

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return json({ generated, sent: 0, skipped: 'RESEND_API_KEY não configurada' });
  }

  const { data: settings, error: settingsError } = await admin
    .from('tag_alert_settings')
    .select('organization_id, sender_email, sender_name')
    .eq('email_enabled', true)
    .not('sender_email', 'is', null);
  if (settingsError) return json({ generated, error: 'Falha ao ler configurações' }, 200);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let sent = 0;
  let failed = 0;

  for (const s of settings ?? []) {
    // Alertas antigos (sem remetente na época) não são enviados em lote depois.
    await admin
      .from('tag_notifications')
      .update({ email_status: 'erro', email_error: 'Expirado (mais de 24h sem envio)' })
      .eq('organization_id', s.organization_id)
      .eq('email_status', 'pendente')
      .lt('created_at', cutoff);

    const { data: pending } = await admin
      .from('tag_notifications')
      .select('id, organization_id, title, message, link, email_attempts, created_at, recipient:profiles!tag_notifications_recipient_id_fkey(email)')
      .eq('organization_id', s.organization_id)
      .eq('email_status', 'pendente')
      .order('created_at', { ascending: true })
      .limit(BATCH);

    for (const n of (pending ?? []) as unknown as PendingRow[]) {
      const to = n.recipient?.email;
      if (!to) {
        await admin.from('tag_notifications').update({ email_status: 'nao_enviar' }).eq('id', n.id);
        continue;
      }
      const mail = buildAlertEmail({
        title: n.title,
        message: n.message,
        link: n.link,
        appUrl,
        senderName: s.sender_name,
      });
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: `${s.sender_name} <${s.sender_email}>`,
            to: [to],
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
          }),
        });
        if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
        await admin
          .from('tag_notifications')
          .update({ email_status: 'enviado', emailed_at: new Date().toISOString(), email_error: null })
          .eq('id', n.id);
        sent += 1;
      } catch (err) {
        const attempts = n.email_attempts + 1;
        await admin
          .from('tag_notifications')
          .update({
            email_attempts: attempts,
            email_status: attempts >= MAX_ATTEMPTS ? 'erro' : 'pendente',
            email_error: err instanceof Error ? err.message.slice(0, 300) : 'Falha no envio',
          })
          .eq('id', n.id);
        failed += 1;
      }
    }
  }

  return json({ generated, sent, failed });
}
