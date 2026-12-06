/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) */
/**
 * Gateway HTTP local do ambiente de demonstração (faz o papel do Kong do Supabase).
 *
 *   /auth/v1    -> GoTrue     (127.0.0.1:9999)
 *   /rest/v1    -> PostgREST  (127.0.0.1:3001)
 *   /storage/v1 -> Storage    (STORAGE_HOST:5000, IP do container na rede Docker)
 *
 * Só escuta em 127.0.0.1. Não use fora do ambiente local.
 */
const http = require('http');

const PORT = Number(process.env.DEMO_GATEWAY_PORT || 54321);
const STORAGE_HOST = process.env.STORAGE_HOST || '127.0.0.1';
const routes = [
  ['/auth/v1', '127.0.0.1', 9999],
  ['/rest/v1', '127.0.0.1', 3001],
  ['/storage/v1', STORAGE_HOST, 5000],
];

http
  .createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, X-Total-Count');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    const route = routes.find(([prefix]) => req.url.startsWith(prefix));
    if (!route) {
      res.writeHead(404, { 'content-type': 'application/json' });
      return res.end('{}');
    }
    const headers = { ...req.headers };
    if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
    const upstream = http.request(
      { host: route[1], port: route[2], path: req.url.slice(route[0].length) || '/', method: req.method, headers },
      (u) => {
        const h = { ...u.headers };
        delete h['access-control-allow-origin'];
        res.writeHead(u.statusCode || 502, h);
        u.pipe(res);
      },
    );
    upstream.on('error', (e) => {
      res.writeHead(502);
      res.end(String(e));
    });
    req.pipe(upstream);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`gateway demo em http://localhost:${PORT}`));
