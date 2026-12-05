import 'server-only';
import { createStaticAdminClient } from '@/lib/supabase/staticAdminClient';

/**
 * Segredos da organização (chaves de IA, token do Telegram).
 *
 * Desde a migration 20261205120000 (TAG Etapa 3), essas colunas de
 * `organization_settings` não são legíveis por usuários autenticados:
 * a leitura acontece só aqui, no servidor, com service role.
 *
 * Regras:
 * - Chame SOMENTE depois de autenticar o usuário e resolver o organizationId
 *   a partir do perfil dele (nunca de um valor enviado pelo cliente).
 * - Nunca devolva estes valores ao cliente (no máximo mascarados).
 */
export interface OrgSecrets {
  aiGoogleKey: string | null;
  aiOpenaiKey: string | null;
  aiAnthropicKey: string | null;
  telegramBotToken: string | null;
}

const EMPTY: OrgSecrets = {
  aiGoogleKey: null,
  aiOpenaiKey: null,
  aiAnthropicKey: null,
  telegramBotToken: null,
};

export async function getOrgSecrets(organizationId: string): Promise<OrgSecrets> {
  if (!organizationId) return EMPTY;

  const { data, error } = await createStaticAdminClient()
    .from('organization_settings')
    .select('ai_google_key, ai_openai_key, ai_anthropic_key, telegram_bot_token')
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (error) {
    console.error('[orgSecrets] Falha ao ler segredos da organização:', error.message);
    return EMPTY;
  }
  if (!data) return EMPTY;

  return {
    aiGoogleKey: data.ai_google_key ?? null,
    aiOpenaiKey: data.ai_openai_key ?? null,
    aiAnthropicKey: data.ai_anthropic_key ?? null,
    telegramBotToken: data.telegram_bot_token ?? null,
  };
}
