/* eslint-disable @typescript-eslint/no-require-imports -- script Node (CommonJS) */
/**
 * Dados 100% FICTÍCIOS para o Supabase LOCAL de demonstração.
 *
 * - Nenhum nome, CRM, telefone ou e-mail real: tudo inventado (domínios .demo/.test).
 * - Nenhum dado clínico de paciente.
 * - Recusa rodar se a URL não for localhost.
 *
 * Uso (feito pelo up.sh): node seed.js  (lê DEMO_* do ambiente)
 */
const { execFileSync } = require('child_process');

const URL_BASE = process.env.DEMO_SUPABASE_URL || 'http://localhost:54321';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(URL_BASE)) {
  console.error(`Recusado: ${URL_BASE} não é local.`);
  process.exit(2);
}
const SERVICE = process.env.DEMO_SERVICE_KEY;
const DB = process.env.DEMO_DB_CONTAINER || 'tagdemo-db';
const PASSWORD = process.env.DEMO_USER_PASSWORD || 'TagDemo#2026';
if (!SERVICE) {
  console.error('DEMO_SERVICE_KEY ausente (rode pelo up.sh).');
  process.exit(2);
}

const sql = (q) =>
  execFileSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-h', 'localhost', '-v', 'ON_ERROR_STOP=1', '-qtA'], { input: q })
    .toString()
    .trim();
const esc = (s) => String(s).replace(/'/g, "''");

const ORG = '0a000000-0000-4000-8000-000000000001';
const BOARD = '0b000000-0000-4000-8000-000000000001';
const sid = (i) => `0c000000-0000-4000-8000-00000000000${i}`;
const cid = (i) => `0d000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
const did = (i) => `0e000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
const days = (n) => `now() + interval '${n} days'`;

async function main() {
  if (sql(`select count(*) from organizations where id='${ORG}'`) !== '0') {
    console.log('Dados de demonstração já existem; nada a fazer.');
    return;
  }
  sql(`insert into organizations(id,name) values ('${ORG}','TAG Klinik (demonstração)');`);

  const users = [
    ['gestor@tag.demo', 'Gestora Demo', 'admin', 'gestor'],
    ['ana.vendas@tag.demo', 'Ana Vendas', 'vendedor', 'ana'],
    ['bruno.vendas@tag.demo', 'Bruno Vendas', 'vendedor', 'bruno'],
    ['secretaria@tag.demo', 'Clara Secretária', 'secretaria', 'sec'],
  ];
  const id = {};
  for (const [email, name, role, key] of users) {
    const r = await fetch(`${URL_BASE}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, email_confirm: true, role: 'authenticated', user_metadata: { name, role, organization_id: ORG } }),
    });
    const j = await r.json();
    if (!j.id) throw new Error(`${email}: ${JSON.stringify(j)}`);
    id[key] = j.id;
  }
  const { gestor: G, ana: A, bruno: B, sec: S } = id;

  const stages = ['Contato', 'Agendamento', 'Reunião', 'Proposta enviada', 'Intenção assinada', 'Pagamento', 'Contrato'];
  let q = `insert into boards(id,name,is_default,organization_id,owner_id,position) values ('${BOARD}','Venda de cotas',true,'${ORG}','${G}',0);\n`;
  stages.forEach((s, i) => {
    q += `insert into board_stages(id,board_id,name,label,"order",organization_id,color) values ('${sid(i)}','${BOARD}','${s}','${s}',${i},'${ORG}','bg-teal-500');\n`;
  });
  q += `update boards set won_stage_id='${sid(6)}' where id='${BOARD}';\n`;

  // [nome, especialidade, CRM fictício, UF, vendedor, criado há N dias, CRM conferido]
  const contacts = [
    ['Dra. Helena Prado', 'Dermatologia', '40001', 'SP', A, -40, true],
    ['Dr. Otávio Lins', 'Cardiologia', '40002', 'SP', A, -35, true],
    ['Dra. Marina Teles', 'Endocrinologia', '40003', 'RJ', A, -28, false],
    ['Dr. Caio Rezende', 'Ortopedia', '40004', 'SP', B, -25, true],
    ['Dra. Lívia Amaral', 'Ginecologia', '40005', 'MG', B, -20, true],
    ['Dr. Renato Faria', 'Clínica médica', '40006', 'SP', B, -18, false],
    ['Dra. Bianca Nery', 'Nutrologia', '40007', 'PR', A, -12, true],
    ['Dr. Fábio Couto', 'Gastroenterologia', '40008', 'SP', B, -9, true],
    ['Dra. Sofia Ramalho', 'Neurologia', '40009', 'SP', null, -4, false],
    ['Dr. Igor Valente', 'Anestesiologia', '40010', 'RJ', null, -2, false],
    ['Dra. Paula Siqueira', 'Pediatria', '40011', 'SP', A, -60, true],
    ['Dr. Marcos Tavares', 'Urologia', '40012', 'SC', B, -70, true],
  ];
  contacts.forEach(([name, spec, crm, uf, owner, ago, ok], i) => {
    q += `insert into contacts(id,name,phone,email,status,stage,organization_id,owner_id,profession_kind,profession,crm_number,crm_uf,crm_validated_at,crm_validated_by,created_at,source) values ('${cid(i)}','${esc(name)}','(11) 90000-00${String(i).padStart(2, '0')}','medico${i + 1}@exemplo.test','ACTIVE','LEAD','${ORG}',${owner ? `'${owner}'` : 'null'},'medico','${esc(spec)}','${crm}','${uf}',${ok ? 'now()' : 'null'},${ok ? `'${G}'` : 'null'},${days(ago)},'Indicação');\n`;
  });

  // [contato, etapa, valor, probabilidade, vendedor, última mudança, resultado, fechado há, motivo da perda]
  const deals = [
    [0, 3, 180000, 50, A, -3], [1, 2, 150000, 30, A, -20], [2, 1, 120000, 20, A, -5], [3, 4, 240000, 75, B, -2],
    [4, 3, 200000, 50, B, -16], [5, 0, 90000, 10, B, -1], [6, 5, 160000, 90, A, -1], [7, 2, 130000, 30, B, -4],
    [10, 6, 220000, 100, A, -5, 'won', -5], [11, 6, 180000, 100, B, -38, 'won', -38], [3, 6, 150000, 100, B, -65, 'won', -65],
    [5, 2, 110000, 0, B, -15, 'lost', -15, 'Preço: acima do orçamento'], [2, 3, 140000, 0, A, -50, 'lost', -50, 'Momento: adiou investimento'],
  ];
  const units = ['TAG Paulista', 'TAG Jardins', 'TAG Moema'];
  deals.forEach(([c, s, value, prob, owner, changed, result, closed, reason], i) => {
    q += `insert into deals(id,title,value,probability,board_id,stage_id,status,contact_id,owner_id,organization_id,priority,last_stage_change_date,created_at,is_won,is_lost,closed_at,loss_reason) values ('${did(i)}','${esc(`Cota ${units[i % 3]} · ${contacts[c][0]}`)}',${value},${prob},'${BOARD}','${sid(s)}','${sid(s)}','${cid(c)}','${owner}','${ORG}','medium',${days(changed)},${days(changed - 10)},${result === 'won'},${result === 'lost'},${closed !== undefined ? days(closed) : 'null'},${reason ? `'${esc(reason)}'` : 'null'});\n`;
  });

  // [negócio, tipo, título, daqui a N dias, concluída, vendedor]
  const acts = [
    [0, 'CALL', 'Retornar ligação sobre a proposta', -2, false, A],
    [1, 'MEETING', 'Reunião presencial na unidade', 1, false, A],
    [3, 'TASK', 'Enviar minuta do contrato de intenção', 0, true, B],
    [4, 'CALL', 'Confirmar interesse após proposta', -1, false, B],
    [6, 'TASK', 'Conferir comprovante de pagamento', 0, false, A],
    [7, 'MEETING', 'Apresentação on-line do modelo de cotas', 2, false, B],
    [2, 'CALL', 'Agendar visita', -3, true, A],
    [5, 'EMAIL', 'Enviar material institucional', -1, true, B],
  ];
  acts.forEach(([d, type, title, when, done, owner]) => {
    q += `insert into activities(title,type,date,completed,deal_id,contact_id,owner_id,organization_id) values ('${esc(title)}','${type}',${days(when)},${done},'${did(d)}','${cid(deals[d][0])}','${owner}','${ORG}');\n`;
  });

  q += `insert into lead_transfer_requests(organization_id,contact_id,to_owner_id,requested_by,kind,reason,status) values ('${ORG}','${cid(8)}','${A}','${S}','request','Lead novo vindo de indicação; Ana atende a região.','pending');\n`;
  sql(q);
  console.log('Dados fictícios criados: 4 usuários, 12 médicos, 13 negócios, 8 atividades, 1 pedido de transferência.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
