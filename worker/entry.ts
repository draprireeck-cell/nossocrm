/**
 * Entrada do Worker no Cloudflare: o app vinext (fetch) + Cron Trigger.
 * O cron chama a rota interna dos alertas TAG (P11), protegida por CRON_SECRET.
 *
 * Arquivos estáticos: o normal é o binding ASSETS (Workers Static Assets).
 * Quando o Worker é publicado sem ele (STATIC_SOURCE=supabase), os arquivos
 * vêm da RPC public.get_static_asset no Supabase, com cache na borda.
 */
import handler from 'vinext/server/fetch-handler';

export * from 'vinext/server/fetch-handler';

type AssetsBinding = { fetch(request: Request): Promise<Response> };
type Env = {
  CRON_SECRET?: string;
  ASSETS?: AssetsBinding;
  STATIC_SOURCE?: string;
  STATIC_SUPABASE_URL?: string;
  STATIC_SUPABASE_KEY?: string;
} & Record<string, unknown>;
type Ctx = { waitUntil(promise: Promise<unknown>): void };
type FetchHandler = { fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> | Response };

const app = handler as unknown as FetchHandler;

const FILE_PATH = /\.[a-z0-9]{1,8}$/i;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function loadStaticFromSupabase(path: string, env: Env): Promise<Response | null> {
  const res = await fetch(`${env.STATIC_SUPABASE_URL}/rest/v1/rpc/get_static_asset`, {
    method: 'POST',
    headers: {
      apikey: env.STATIC_SUPABASE_KEY ?? '',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ p_path: path }),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ content_type: string; body_b64: string }>;
  const row = rows[0];
  if (!row) return null;
  const immutable = path.startsWith('/_next/static/');
  return new Response(base64ToBytes(row.body_b64) as unknown as BodyInit, {
    headers: {
      'content-type': row.content_type,
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    },
  });
}

function supabaseAssets(env: Env, ctx: Ctx): AssetsBinding {
  return {
    async fetch(request: Request) {
      const url = new URL(request.url);
      const cache = (caches as unknown as { default: Cache }).default;
      const key = new Request(url.toString(), { method: 'GET' });
      const hit = await cache.match(key);
      if (hit) return hit;
      const res = await loadStaticFromSupabase(decodeURIComponent(url.pathname), env);
      if (!res) return new Response('Not found', { status: 404 });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    },
  };
}

async function handleFetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
  if (env.ASSETS || env.STATIC_SOURCE !== 'supabase') return app.fetch(request, env, ctx);

  const assets = supabaseAssets(env, ctx);
  const url = new URL(request.url);
  if ((request.method === 'GET' || request.method === 'HEAD') && FILE_PATH.test(url.pathname) && !url.pathname.startsWith('/api/')) {
    const res = await assets.fetch(request);
    if (res.status !== 404) return res;
  }
  return app.fetch(request, { ...env, ASSETS: assets }, ctx);
}

const worker = {
  ...(handler as object),
  fetch: handleFetch,
  async scheduled(_controller: unknown, env: Env, ctx: Ctx) {
    if (!env.CRON_SECRET) return;
    const request = new Request('https://cron.internal/api/cron/tag-alerts', {
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(Promise.resolve(handleFetch(request, env, ctx)).then((res) => res.text()));
  },
};

export default worker;
