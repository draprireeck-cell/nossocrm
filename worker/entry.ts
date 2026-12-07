/**
 * Entrada do Worker no Cloudflare: o app vinext (fetch) + Cron Trigger.
 * O cron chama a rota interna dos alertas TAG (P11), protegida por CRON_SECRET.
 */
import handler from 'vinext/server/fetch-handler';

export * from 'vinext/server/fetch-handler';

type Env = { CRON_SECRET?: string } & Record<string, unknown>;
type Ctx = { waitUntil(promise: Promise<unknown>): void };
type FetchHandler = { fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> | Response };

const app = handler as unknown as FetchHandler;

const worker = {
  ...(handler as object),
  fetch: (request: Request, env: Env, ctx: Ctx) => app.fetch(request, env, ctx),
  async scheduled(_controller: unknown, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET) return;
    const request = new Request('https://cron.internal/api/cron/tag-alerts', {
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(Promise.resolve(app.fetch(request, env, ctx)).then((res) => res.text()));
  },
};

export default worker;
