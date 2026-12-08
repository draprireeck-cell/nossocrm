// Publicação alternativa no Cloudflare (sem Workers Static Assets): envia os
// arquivos estáticos para public.static_assets e o Worker via API.
// Uso: node worker/deploy-supabase-assets.mjs assets && node worker/deploy-supabase-assets.mjs worker
// Requer o build (npx vite build) e as credenciais injetadas pelo proxy do ambiente.
import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const A='ee5e5eab79fe256fe84bc04f975f1a03', REF='fwgheoxvkhrojhiibzpo', NAME='crm-tag-klinik';
const OUT='/home/user/nossocrm/.cloudflare/output/v1/workers/default';
const SB='https://api.supabase.com/v1/projects/'+REF, CF='https://api.cloudflare.com/client/v4/accounts/'+A;
const H={Authorization:'Bearer x'};
async function sql(query){const r=await fetch(SB+'/database/query',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify({query})});const t=await r.text();if(!r.ok)throw new Error('sql '+r.status+' '+t.slice(0,400));return JSON.parse(t);}
const step=process.argv[2];
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>{const p=path.join(d,e.name);return e.isDirectory()?walk(p):[p];});
const CT={js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',svg:'image/svg+xml',woff2:'font/woff2',ico:'image/x-icon',png:'image/png',txt:'text/plain'};
if(step==='assets'){
  const base=OUT+'/assets'; const build=fs.readFileSync('/home/user/nossocrm/dist/server/BUILD_ID','utf8').trim();
  const files=walk(base).map(p=>'/'+path.relative(base,p)).filter(p=>!p.startsWith('/.vite')&&!['/_headers','/.assetsignore'].includes(p));
  let batch=[],size=0,n=0;
  const flush=async()=>{if(!batch.length)return;await sql('insert into public.static_assets(path,content_type,body_b64,build_id) values '+batch.join(',')+' on conflict (path) do update set content_type=excluded.content_type, body_b64=excluded.body_b64, build_id=excluded.build_id, updated_at=now()');n+=batch.length;batch=[];size=0;};
  const q=s=>"'"+s.replace(/'/g,"''")+"'";
  for(const f of files){const b64=fs.readFileSync(base+f).toString('base64');const ext=f.split('.').pop();batch.push(`(${q(f)},${q(CT[ext]||'application/octet-stream')},${q(b64)},${q(build)})`);size+=b64.length;if(size>1500000)await flush();}
  await flush(); console.log('assets uploaded',n);
}
if(step==='worker'){
  const keys=await (await fetch(SB+'/api-keys?reveal=true',{headers:H})).json();
  const secret=(keys.find?.(k=>k.type==='secret'&&!k.disabled)||keys.find?.(k=>k.name==='service_role'))?.api_key;
  if(!secret) throw new Error('no secret key: '+JSON.stringify(keys).slice(0,200));
  const sfile=process.env.CRON_SECRET_FILE||'.cron_secret'; if(!fs.existsSync(sfile))fs.writeFileSync(sfile,crypto.randomBytes(24).toString('hex'));
  const cron=fs.readFileSync(sfile,'utf8');
  const pub='sb_publishable_vy2pTkyZeBDk8547cTKNDw_VUh_N3af', url='https://'+REF+'.supabase.co';
  const bindings=[
    {type:'plain_text',name:'STATIC_SOURCE',text:'supabase'},
    {type:'plain_text',name:'STATIC_SUPABASE_URL',text:url},
    {type:'plain_text',name:'STATIC_SUPABASE_KEY',text:pub},
    {type:'plain_text',name:'NEXT_PUBLIC_SUPABASE_URL',text:url},
    {type:'plain_text',name:'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',text:pub},
    {type:'plain_text',name:'NEXT_PUBLIC_APP_URL',text:'https://'+NAME+'.tagklinik.workers.dev'},
    {type:'secret_text',name:'SUPABASE_SECRET_KEY',text:secret},
    {type:'secret_text',name:'CRON_SECRET',text:cron},
  ];
  const meta={main_module:'index.js',compatibility_date:'2026-12-07',compatibility_flags:['nodejs_compat'],bindings,observability:{enabled:true}};
  const fd=new FormData(); fd.append('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  const base=OUT+'/bundle'; let n=0;
  for(const p of walk(base)){const rel=path.relative(base,p); if(!rel.endsWith('.js'))continue; fd.append(rel,new Blob([fs.readFileSync(p)],{type:'application/javascript+module'}),rel);n++;}
  const r=await fetch(CF+'/workers/scripts/'+NAME,{method:'PUT',headers:H,body:fd}); const t=await r.text();
  console.log('upload',r.status,n,t.slice(0,600));
  if(!r.ok)process.exit(1);
  const s=await fetch(CF+'/workers/scripts/'+NAME+'/subdomain',{method:'POST',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify({enabled:true})}); console.log('subdomain',s.status);
  const c=await fetch(CF+'/workers/scripts/'+NAME+'/schedules',{method:'PUT',headers:{...H,'Content-Type':'application/json'},body:JSON.stringify([{cron:'*/15 * * * *'}])}); console.log('cron',c.status,(await c.text()).slice(0,200));
}
