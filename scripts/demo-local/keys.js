/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) */
/**
 * Gera chaves NOVAS e aleatórias para o Supabase local de demonstração.
 * Saída no formato KEY=valor (para `source`). Nada disso vale fora deste computador.
 */
const crypto = require('crypto');

const secret = crypto.randomBytes(32).toString('hex');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (role) => {
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ iss: 'supabase-demo-local', role, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365 });
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};

console.log(`DEMO_JWT_SECRET=${secret}`);
console.log(`DEMO_ANON_KEY=${sign('anon')}`);
console.log(`DEMO_SERVICE_KEY=${sign('service_role')}`);
console.log(`DEMO_DB_PASSWORD=${crypto.randomBytes(16).toString('hex')}`);
