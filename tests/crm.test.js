// Etapa 5: dados pessoais cifrados, captura de leads (formulário, webhook, Lead Ads), quadro com evento offline,
// venda casada pelo e-mail do lead e exclusão a pedido do titular.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, createHmac } from 'node:crypto';
import { boot, CHROME } from './helpers.js';

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (u.host === 'graph.facebook.com') {
    const json = o => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.pathname.endsWith('/9876543210')) return json({ id: '9876543210', created_time: '2026-11-14T12:00:00+0000', ad_id: '333', adset_id: '222', campaign_id: '111', campaign_name: 'Lead Ads BF',
      field_data: [{ name: 'full_name', values: ['Maria Lead'] }, { name: 'email', values: ['Maria@Exemplo.com'] }, { name: 'phone_number', values: ['+55 11 97777-6666'] }] });
    return json({ events_received: 1 });
  }
  return realFetch(url, opts);
};

const { req, login, close, base } = await boot();
const DB = await import('../src/db.js'), { db } = DB;
const P = await import('../src/pii.js');
const W = await import('../src/sales/webhooks.js');
after(close);

const admin = await login();
await req('/sites', { cookie: admin, form: { id: 'crm', name: 'CRM', timezone: 'America/Sao_Paulo', currency: 'BRL' } });
await req('/sites/crm/integrations', { cookie: admin, form: { action: 'capi', pixel: '555020', capi_token: 'TOK' } });
const sha = v => createHash('sha256').update(v).digest('hex');
const RID = 'CrmVisitante0000000001';
const edge = { 'x-edge-secret': 'segredo-da-borda', 'x-rastro-rid': RID, 'x-rastro-fbp': 'fb.1.1763080000000.1111111111', 'x-rastro-fbc': 'fb.1.1763080000000.IwAR-crm', 'x-rastro-ip': '198.51.100.30' };
const beacon = body => fetch(base + '/e', { method: 'POST', body: JSON.stringify({ s: 'crm', ...body }), headers: { 'user-agent': CHROME, ...edge } });
const hook = (p, body, h = {}) => fetch(`${base}/hooks/${W.hookToken(DB.sites.get('crm'), p)}/${p}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json', ...h } });
const contact = email => db.get('SELECT * FROM contacts WHERE site=? AND email_hash=?', ['crm', P.hashEmail(email)]);

test('dados pessoais: cifra, decifra, detecta adulteração e normaliza para o hash', () => {
  const box = P.seal('Joana Silva');
  assert.ok(box.startsWith('v1.') && !box.includes('Joana'));
  assert.equal(P.open(box), 'Joana Silva');
  const parts = box.split('.'), data = Buffer.from(parts[3], 'base64url'); data[0] ^= 1; parts[3] = data.toString('base64url'); // troca 1 bit de verdade (mexer no fim do base64 pode cair em bits descartados)
  assert.equal(P.open(parts.join('.')), null, 'dado adulterado não abre');
  assert.equal(P.normPhone('(11) 98888-7777'), '5511988887777');
  assert.equal(P.metaEmail(' Ana@X.com '), sha('ana@x.com'));
  assert.equal(P.hashEmail('ana@x.com'), P.hashEmail(' ANA@x.com'), 'índice cego normalizado');
  assert.notEqual(P.hashPhone('11988887777'), sha('5511988887777'), 'índice cego não é o SHA-256 puro (que se quebra por força bruta)');
  assert.equal(P.maskEmail('joana@gmail.com'), 'j***@g***.com');
});

test('snippet: formulário com e-mail ou telefone vira Lead com os dados; sem consentimento, sem dados', () => {
  const src = readFileSync(new URL('../public/s.js', import.meta.url), 'utf8');
  const run = consent => {
    const beacons = [], on = {}, store = {};
    vm.runInNewContext(src, {
      document: { currentScript: { src: 'https://t.loja.dev/s.js', dataset: { site: 'crm', ...(consent && { consent }) } }, referrer: '', cookie: '', addEventListener: (t, fn) => (on[t] = fn) },
      window: { addEventListener() {} }, location: { href: 'https://loja.dev/', pathname: '/', search: '', host: 'loja.dev', hostname: 'loja.dev' }, history: { pushState() {} },
      screen: { width: 1280 }, localStorage: store, URL, URLSearchParams, JSON, navigator: { sendBeacon: (u, b) => beacons.push(JSON.parse(b)) },
    });
    const field = (type, name, value) => ({ type, name, value });
    const formEl = { dataset: {}, elements: [field('text', 'nome', 'Joana'), field('email', 'campo1', 'joana@x.com'), field('tel', 'whats', '11999990000'), field('hidden', 'email_oculto', 'h@h.com'), field('text', 'hotel', 'Ibis')] };
    on.submit({ target: formEl });
    on.submit({ target: { dataset: {}, elements: [field('text', 'busca', 'tênis')] } });
    on.submit({ target: { dataset: {}, elements: [field('email', 'email', 'login@x.com'), field('password', 'senha', 'x')] } });
    on.submit({ target: { dataset: { rastroIgnore: '' }, elements: [field('email', 'email', 'nao@x.com')] } });
    return beacons;
  };
  const b = run();
  assert.equal(b.length, 2, 'pageview + lead; sem e-mail nem telefone, login ou marcado com data-rastro-ignore não gera nada');
  assert.deepEqual([b[1].n, b[1].l], ['Lead', { n: 'Joana', e: 'joana@x.com', p: '11999990000' }]);
  const c = run('required');
  assert.equal(c[1].l, undefined, 'sem consentimento os dados não saem do navegador');
  assert.ok(Buffer.byteLength(readFileSync(new URL('../public/s.js', import.meta.url))) < 4096);
});

test('formulário do site: contato cifrado no CRM com clique e campanha; o evento não guarda dado pessoal', async () => {
  await beacon({ u: 'https://loja.dev/?utm_source=FB&utm_medium=LAL%7C22&utm_campaign=BF%7C11&utm_content=AD%7C33&fbclid=IwAR-crm', i: 'evt_crm000001' });
  await beacon({ n: 'Lead', u: 'https://loja.dev/obrigado', i: 'evt_crm000002', l: { n: 'Joana Silva', e: 'Joana@Exemplo.com', p: '(11) 98888-7777' } });
  const c = await contact('joana@exemplo.com');
  assert.ok(c, 'contato criado');
  assert.deepEqual([c.rid, c.fbc, c.source, c.utm_campaign, c.campaign_key, c.adset_key, c.ad_key, c.phone_hash], [RID, edge['x-rastro-fbc'], 'site', 'BF|11', '11', '22', '33', P.hashPhone('5511988887777')]);
  const dump = JSON.stringify([await db.all("SELECT * FROM contacts WHERE site='crm'"), await db.all("SELECT * FROM events WHERE site='crm'"), await db.all('SELECT * FROM crm_log')]);
  assert.ok(!/joana@exemplo|Joana Silva|98888/i.test(dump), 'nada em texto puro no banco');
  assert.equal((await db.get('SELECT name FROM stages WHERE id=?', [c.stage_id])).name, 'Novo');
});

test('eventos do site para a Meta: o Lead leva e-mail, telefone e nome em hash; depois dele, os eventos do mesmo rid também', async () => {
  const ud = async id => JSON.parse((await db.get("SELECT payload FROM deliveries WHERE site='crm' AND dest='meta' AND event_id=?", [id])).payload).user_data;
  assert.equal((await ud('evt_crm000001')).em, undefined, 'antes do lead, anônimo');
  const lead = await ud('evt_crm000002');
  assert.deepEqual([lead.em, lead.ph, lead.fn, lead.ln], [[sha('joana@exemplo.com')], [sha('5511988887777')], [sha('joana')], [sha('silva')]]);
  await beacon({ n: 'InitiateCheckout', u: 'https://loja.dev/checkout', i: 'evt_crm000003' });
  const ic = await ud('evt_crm000003');
  assert.deepEqual([ic.em, ic.ph, ic.fn, ic.external_id], [[sha('joana@exemplo.com')], [sha('5511988887777')], [sha('joana')], [sha(RID)]], 'contato achado pelo rid');
});

test('webhook de leads e Lead Ads da Meta (verificação, assinatura e busca do lead)', async () => {
  assert.equal((await hook('leads', { name: 'Pedro', email: 'pedro@x.com', utm_campaign: 'Webinar|44' })).status, 200);
  assert.equal((await hook('leads', { email: 'pedro@x.com', phone: '21977776666' })).status, 200);
  const p = await contact('pedro@x.com');
  assert.deepEqual([p.source, p.campaign_key, p.phone_hash], ['webhook', '44', P.hashPhone('5521977776666')], 'segundo envio completa o mesmo contato');
  const lead = JSON.parse((await db.get(`SELECT payload FROM deliveries WHERE event_id='crm-${p.id}-lead'`)).payload);
  assert.deepEqual([lead.event_name, lead.action_source, lead.user_data.em[0], lead.custom_data.event_source], ['Lead', 'system_generated', sha('pedro@x.com'), 'crm']);
  assert.equal((await hook('leads', { name: 'Sem contato' })).status, 400);

  const t = W.hookToken(DB.sites.get('crm'), 'meta-leads');
  const verify = await fetch(`${base}/hooks/${t}/meta-leads?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=12345`);
  assert.deepEqual([verify.status, await verify.text()], [200, '12345']);
  assert.equal((await fetch(`${base}/hooks/${t}/meta-leads?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1`)).status, 403);
  await req('/sites/crm/crm/meta-leads', { cookie: admin, form: { page_token: 'PAGE-TOKEN', app_secret: 'APPSECRET' } });
  const body = JSON.stringify({ object: 'page', entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: '9876543210', ad_id: '333' } }] }] });
  assert.equal((await hook('meta-leads', body)).status, 401, 'sem assinatura');
  assert.equal((await hook('meta-leads', body, { 'x-hub-signature-256': 'sha256=' + createHmac('sha256', 'APPSECRET').update(body).digest('hex') })).status, 200);
  const m = await contact('maria@exemplo.com');
  assert.deepEqual([m.source, m.lead_id, m.campaign_key, m.adset_key, m.ad_key, m.utm_campaign], ['meta_lead', '9876543210', '111', '222', '333', 'Lead Ads BF']);
});

test('quadro: mover para coluna com evento manda conversão offline com hash e lead_id, uma vez só', async () => {
  const m = await contact('maria@exemplo.com');
  const qual = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Qualificado'");
  assert.equal((await req('/sites/crm/crm/move', { cookie: admin, form: { contact: m.id, stage: qual.id } })).status, 303);
  await req('/sites/crm/crm/move', { cookie: admin, form: { contact: m.id, stage: (await db.get("SELECT id FROM stages WHERE site='crm' AND name='Novo'")).id } });
  await req('/sites/crm/crm/move', { cookie: admin, form: { contact: m.id, stage: qual.id, js: '1' } });
  const rows = await db.all('SELECT payload FROM deliveries WHERE event_id=?', [`crm-${m.id}-${qual.id}`]);
  assert.equal(rows.length, 1, 'voltar e entrar de novo não duplica');
  const ev = JSON.parse(rows[0].payload);
  assert.deepEqual([ev.event_name, ev.action_source, ev.user_data.lead_id, ev.user_data.em[0]], ['QualifiedLead', 'system_generated', 9876543210, sha('maria@exemplo.com')]);
  const logs = await db.all('SELECT text FROM crm_log WHERE contact_id=?', [m.id]);
  assert.ok(logs.some(l => l.text.includes('QualifiedLead na fila da Meta')));
});

test('venda sem rid casa com o lead pelo e-mail, herda o clique e leva o contato para Ganhou sem duplicar', async () => {
  const sale = { event: 'PURCHASE_APPROVED', data: { buyer: { email: 'JOANA@exemplo.com' }, purchase: { transaction: 'HCRM1', price: { value: 497 }, order_date: Date.now() } } };
  assert.equal((await hook('hotmart', sale)).status, 200);
  const s = await db.get("SELECT match_rule, campaign_key, rid FROM sales WHERE order_id='HCRM1'");
  assert.deepEqual([s.match_rule, s.campaign_key, s.rid], ['email', '11', RID]);
  const ev = JSON.parse((await db.get("SELECT payload FROM deliveries WHERE event_id='hotmart-HCRM1'")).payload);
  assert.deepEqual([ev.action_source, ev.user_data.fbc], ['website', edge['x-rastro-fbc']], 'compra com o clique do lead');
  const c = await contact('joana@exemplo.com');
  assert.equal((await db.get('SELECT kind FROM stages WHERE id=?', [c.stage_id])).kind, 'won');
  assert.equal(c.value, 497);
  assert.equal((await db.get("SELECT COUNT(*) n FROM deliveries WHERE event_id LIKE 'crm-' || ? || '-%'", [c.id])).n, 0, 'sem Purchase duplicado pelo CRM');
});

test('telas, colunas e exclusão a pedido do titular', async () => {
  for (const p of ['/sites/crm/crm', '/sites/crm/contacts', '/sites/crm/crm/stages']) assert.equal((await req(p, { cookie: admin })).status, 200, p);
  const j = await contact('joana@exemplo.com');
  const page = await req(`/sites/crm/contacts/${j.id}`, { cookie: admin });
  assert.ok(page.text.includes('joana@exemplo.com') && page.text.includes('Movido para'), 'ficha mostra o e-mail aberto e o histórico');
  assert.ok((await req('/sites/crm/contacts?q=joana', { cookie: admin })).text.includes('j***@e***.com'), 'lista com máscara e busca');
  assert.equal((await req('/sites/crm/contacts/999999', { cookie: admin })).status, 404);

  const cols = await db.all("SELECT * FROM stages WHERE site='crm' ORDER BY position");
  const form = { action: 'save' };
  for (const c of cols) Object.assign(form, { [`name_${c.id}`]: c.name, [`event_${c.id}`]: c.event_name || '', [`kind_${c.id}`]: c.kind, [`pos_${c.id}`]: String(c.position) });
  assert.equal((await req('/sites/crm/crm/stages', { cookie: admin, form: { ...form, [`event_${cols[1].id}`]: 'Agendou reunião' } })).location, '/sites/crm/crm/stages?erro=dados');
  assert.equal((await req('/sites/crm/crm/stages', { cookie: admin, form: { ...form, [`event_${cols[1].id}`]: 'Schedule' } })).location, '/sites/crm/crm/stages');
  assert.equal((await db.get('SELECT event_name FROM stages WHERE id=?', [cols[1].id])).event_name, 'Schedule');
  await req('/sites/crm/crm/stages', { cookie: admin, form: { action: 'add', name: 'Pós-venda' } });
  const pos = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Pós-venda'");
  assert.equal((await req('/sites/crm/crm/stages', { cookie: admin, form: { action: 'delete', stage: pos.id } })).location, '/sites/crm/crm/stages');
  assert.equal((await req('/sites/crm/crm/stages', { cookie: admin, form: { action: 'delete', stage: j.stage_id } })).location, '/sites/crm/crm/stages?erro=ocupada');

  assert.equal((await req(`/sites/crm/contacts/${j.id}`, { cookie: admin, form: { action: 'erase', confirm: 'sim' } })).status, 400);
  assert.equal((await req(`/sites/crm/contacts/${j.id}`, { cookie: admin, form: { action: 'erase', confirm: 'EXCLUIR' } })).status, 303);
  assert.equal(await contact('joana@exemplo.com'), undefined);
  assert.equal((await db.get('SELECT COUNT(*) n FROM crm_log WHERE contact_id=?', [j.id])).n, 0);
  assert.ok((await db.all("SELECT action FROM audit_log WHERE site='crm'")).some(a => /excluído a pedido do titular/.test(a.action)));
  assert.ok((await db.all("SELECT action FROM audit_log WHERE site='crm'")).some(a => /ficha do contato \d+ aberta/.test(a.action)), 'abertura da ficha registrada');
  assert.equal((await hook('leads', { email: 'joana@exemplo.com' })).status, 400, 'titular excluído não volta pelo webhook');
  assert.equal(await contact('joana@exemplo.com'), undefined);
  assert.equal((await db.get("SELECT COUNT(*) n FROM events WHERE site='crm' AND rid=?", [RID])).n, 0, 'eventos desligados do titular');
});

test('planilha do Lead Ads: lote cria os contatos ligados ao anúncio, status move e avisa a Meta, reenvio não duplica', async () => {
  const rows = [
    { id: 'l:1200000000000001', created_time: '2026-12-01T10:00:00-03:00', ad_id: 'ag:333', adset_id: 'as:222', campaign_id: 'c:111', campaign_name: 'Form BF',
      full_name: 'Ana Planilha', email: 'ana.planilha@x.com', phone_number: 'p:+5511966665555', is_organic: 'false', status: ' QUALIFICADO' },
    { id: 'l:12345678901234567', 'Full Name': 'Bruno Planilha', 'E-mail': 'bruno.planilha@x.com', status: 'Reunião marcada' },
  ];
  const send = async body => { const res = await hook('leads-sheet', body); return [res.status, await res.json()]; };
  assert.deepEqual(await send({ rows }), [200, { ok: true, created: 2, updated: 0, moved: 1, unknown_status: ['Reunião marcada'] }]);
  const ana = await contact('ana.planilha@x.com'), qual = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Qualificado'");
  assert.deepEqual([ana.source, ana.lead_id, ana.campaign_key, ana.adset_key, ana.ad_key, ana.utm_campaign, ana.phone_hash, ana.stage_id],
    ['planilha', '1200000000000001', '111', '222', '333', 'Form BF', P.hashPhone('5511966665555'), qual.id]);
  const ev = JSON.parse((await db.get('SELECT payload FROM deliveries WHERE event_id=?', [`crm-${ana.id}-${qual.id}`])).payload);
  assert.deepEqual([ev.event_name, ev.action_source, ev.user_data.lead_id, ev.custom_data.event_source, ev.custom_data.lead_event_source],
    ['QualifiedLead', 'system_generated', 1200000000000001, 'crm', 'Sinqfy']);
  const bruno = await contact('bruno.planilha@x.com');
  assert.equal(bruno.lead_id, '12345678901234567');
  const lead = JSON.parse((await db.get(`SELECT payload FROM deliveries WHERE event_id='crm-${bruno.id}-lead'`)).payload);
  assert.equal(lead.user_data.lead_id, '12345678901234567', '17 dígitos sem perder precisão');

  const count = async () => [(await db.get("SELECT COUNT(*) n FROM contacts WHERE site='crm' AND source='planilha'")).n, (await db.get("SELECT COUNT(*) n FROM deliveries WHERE site='crm'")).n];
  const before = await count();
  assert.deepEqual(await send({ rows }), [200, { ok: true, created: 0, updated: 2, moved: 0, unknown_status: ['Reunião marcada'] }]);
  assert.deepEqual(await count(), before, 'reenvio não duplica contato nem evento');
  const log = await db.get("SELECT message FROM webhook_log WHERE site='crm' AND platform='leads-sheet' ORDER BY id DESC LIMIT 1");
  assert.ok(log.message.startsWith('Planilha: 0 novos') && !/Ana |Bruno|@|5511/.test(log.message), 'log sem dado pessoal');

  assert.equal((await send({ rows: Array(201).fill({}) }))[0], 400);
  assert.equal((await fetch(`${base}/hooks/token-errado/leads-sheet`, { method: 'POST', body: JSON.stringify({ rows }) })).status, 404);
  assert.equal((await fetch(`${base}/hooks/${W.hookToken(DB.sites.get('crm'), 'leads')}/leads-sheet`, { method: 'POST', body: JSON.stringify({ rows }) })).status, 404, 'token de outro destino');

  const page = await req('/sites/crm/crm/stages', { cookie: admin });
  assert.ok(page.text.includes(`/hooks/${W.hookToken(DB.sites.get('crm'), 'leads-sheet')}/leads-sheet`) && page.text.includes('function instalar()') && page.text.includes('<code>Qualificado</code>'));
});

test('webhook de leads com stage: move o contato achado por e-mail ou lead_id (aviso de troca de etapa de outro CRM)', async () => {
  const stage = async name => (await db.get("SELECT id FROM stages WHERE site='crm' AND name=?", [name])).id;
  const res = await hook('leads', { email: 'pedro@x.com', stage: 'proposta' });
  assert.deepEqual([res.status, await res.json()], [200, { ok: true, moved: true }]);
  assert.equal((await contact('pedro@x.com')).stage_id, await stage('Proposta'));
  assert.deepEqual(await (await hook('leads', { lead_id: 'l:12345678901234567', status: 'Perdeu' })).json(), { ok: true, moved: true });
  assert.equal((await contact('bruno.planilha@x.com')).stage_id, await stage('Perdeu'));
  assert.deepEqual(await (await hook('leads', { email: 'pedro@x.com', stage: 'Inexistente' })).json(), { ok: true, moved: false, unknown_stage: 'Inexistente' });
  assert.equal((await db.get("SELECT COUNT(*) n FROM contacts WHERE site='crm' AND lead_id='12345678901234567'")).n, 1, 'sem contato duplicado pelo lead_id');
});

test('lead_id como número JSON acima de 2^53 não vira contato com ID arredondado', async () => {
  const res = await hook('leads', '{"email":"num.lead@x.com","lead_id":98765432109876543}');
  assert.equal(res.status, 200);
  assert.equal((await contact('num.lead@x.com')).lead_id, null);
  assert.equal((await hook('leads', '{"lead_id":98765432109876543}')).status, 400, 'só o ID arredondado não cria contato');
  assert.equal((await db.get("SELECT COUNT(*) n FROM contacts WHERE site='crm' AND lead_id LIKE '987654321098765%'")).n, 0);
});

test('titular apagado não volta pelo lead_id', async () => {
  assert.equal((await hook('leads', { lead_id: '55500000000001' })).status, 200);
  const c = await db.get("SELECT id FROM contacts WHERE site='crm' AND lead_id='55500000000001'");
  assert.equal((await req(`/sites/crm/contacts/${c.id}`, { cookie: admin, form: { action: 'erase', confirm: 'EXCLUIR' } })).status, 303);
  const bidx = await db.get("SELECT bidx FROM erased WHERE site='crm' AND bidx LIKE 'lid:%'");
  assert.ok(bidx && !bidx.bidx.includes('55500000000001'), 'lead_id guardado só em hash');
  const before = (await db.get("SELECT COUNT(*) n FROM deliveries WHERE site='crm'")).n;
  assert.equal((await hook('leads', { lead_id: 'l:55500000000001' })).status, 400);
  assert.equal((await db.get("SELECT COUNT(*) n FROM contacts WHERE site='crm' AND lead_id='55500000000001'")).n, 0);
  assert.equal((await db.get("SELECT COUNT(*) n FROM deliveries WHERE site='crm'")).n, before, 'nenhum evento na fila');
});

test('Apps Script da planilha: não manda ID que perdeu dígitos, chave sem e-mail em texto e segue se o controle não couber', async () => {
  const page = (await req('/sites/crm/crm/stages', { cookie: admin })).text;
  const src = /<code>([^<]*function instalar\(\)[^<]*)<\/code>/.exec(page)[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
  const dados = [['id', 'email', 'campaign_id', 'status'], [12345678901234567, 'num@x.com', 120000000000000, ''], ['', 'sem.id@x.com', '', '']];
  const run = setProperties => {
    const sent = [], warns = [];
    vm.runInNewContext(src + '\nsinqfyEnviar();', {
      SpreadsheetApp: { getActive: () => ({ getSheets: () => [{ getDataRange: () => ({ getValues: () => dados }) }] }) },
      PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({}), setProperties }) },
      UrlFetchApp: { fetch: (url, o) => { sent.push(...JSON.parse(o.payload).rows); return { getResponseCode: () => 200, getContentText: () => '' }; } },
      Utilities: { DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' }, computeDigest: (a, v) => createHash(a).update(v).digest(), base64Encode: b => Buffer.from(b).toString('base64') },
      console: { warn: m => warns.push(m) },
    });
    return { sent, warns };
  };
  let saved = {};
  const { sent } = run(p => { saved = p; });
  assert.deepEqual(sent, [{ email: 'num@x.com', campaign_id: '120000000000000' }, { email: 'sem.id@x.com' }]);
  assert.equal(Object.keys(saved).length, 2);
  assert.ok(Object.keys(saved).every(k => k.startsWith('h:') && !k.includes('@')), 'chave sem e-mail em texto');
  const { warns } = run(() => { throw new Error('Cota excedida'); });
  assert.ok(warns.length === 1 && warns[0].includes('Cota excedida'), 'falha do setProperties vai para o log e o script segue');
});

test('planilha com o cabeçalho real da Meta: nome_completo, perguntas do formulário e lead_status movem o contato', async () => {
  const row = { id: 'l:1300000000000001', created_time: '2026-12-04T09:00:00-03:00', ad_id: 'ag:120200000000011', ad_name: 'AD 01', adset_id: 'as:120200000000012', adset_name: 'CJ',
    campaign_id: 'c:120200000000013', campaign_name: 'REURB | LEADS', form_id: 'f:1', form_name: 'Form', is_organic: 'false', platform: 'fb',
    'qual_é_o_seu_perfil_profissional?': 'Engenheiro', nome_completo: 'Carla Reurb', phone_number: 'p:+5562988887777', email: 'carla.reurb@x.com', lead_status: 'Qualificado' };
  const res = await hook('leads-sheet', { rows: [row] });
  assert.deepEqual([res.status, await res.json()], [200, { ok: true, created: 1, updated: 0, moved: 1, unknown_status: [] }]);
  const c = await contact('carla.reurb@x.com'), qual = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Qualificado'");
  assert.deepEqual([c.lead_id, c.campaign_key, c.ad_key, c.stage_id, !!c.name_enc || !!c.name], ['1300000000000001', '120200000000013', '120200000000011', qual.id, true]);
});

test('planilha: lead antigo entra no CRM sem Lead para a Meta; recente sai com a data do formulário; etapa de lead antigo sai', async () => {
  const day = 864e5, old = new Date(Date.now() - 30 * day).toISOString(), recent = new Date(Date.now() - 36e5);
  const res = await hook('leads-sheet', { rows: [
    { id: 'l:1400000000000001', created_time: old, email: 'antigo.planilha@x.com' },
    { id: 'l:1400000000000002', created_time: recent.toISOString(), email: 'recente.planilha@x.com' }] });
  assert.equal((await res.json()).created, 2);
  const antigo = await contact('antigo.planilha@x.com'), recente = await contact('recente.planilha@x.com');
  assert.equal(await db.get(`SELECT 1 FROM deliveries WHERE event_id='crm-${antigo.id}-lead'`), undefined, 'lead de 30 dias não vira Lead na Meta');
  const ev = JSON.parse((await db.get(`SELECT payload FROM deliveries WHERE event_id='crm-${recente.id}-lead'`)).payload);
  assert.equal(ev.event_time, Math.floor(recent.getTime() / 1000), 'Lead com a data do formulário');
  await hook('leads-sheet', { rows: [{ id: 'l:1400000000000001', created_time: old, email: 'antigo.planilha@x.com', lead_status: 'Qualificado' }] });
  const qual = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Qualificado'");
  assert.ok(await db.get(`SELECT 1 FROM deliveries WHERE event_id='crm-${antigo.id}-${qual.id}'`), 'etapa do lead antigo vai para a Meta');
});

test('planilha: a partir de 10 lotes no minuto responde 429', async () => {
  const n = (await db.get("SELECT COUNT(*) n FROM webhook_log WHERE site='crm' AND platform='leads-sheet' AND ts>?", [Date.now() - 60e3])).n;
  for (let i = n; i < 10; i++) assert.equal((await hook('leads-sheet', { rows: [] })).status, 200);
  assert.equal((await hook('leads-sheet', { rows: [] })).status, 429);
});

test('papel Comercial: só CRM, Contatos e Conversas dos sites liberados; move e cadastra, sem colunas nem exclusão', async () => {
  assert.match((await req('/team', { cookie: admin })).text, /<option value="sales">Comercial<\/option>/, 'papel no convite');
  assert.equal((await req('/team', { cookie: admin, form: [['email', 'vendas@a.dev'], ['role', 'sales'], ['sites', 'crm']] })).status, 200);
  const uid = (await db.get("SELECT id FROM users WHERE email='vendas@a.dev'")).id;
  const t = /\/invite\/([\w-]+)/.exec((await req(`/team/${uid}/link`, { cookie: admin, form: {} })).text)[1];
  await req(`/invite/${t}`, { form: { password: 'senha-vendas-123', confirm: 'senha-vendas-123' } });
  const vendas = await login('vendas@a.dev', 'senha-vendas-123');

  assert.equal((await req('/sites/crm', { cookie: vendas })).location, '/sites/crm/crm', 'resumo leva ao CRM');
  const board = await req('/sites/crm/crm', { cookie: vendas });
  assert.equal(board.status, 200);
  assert.match(board.text, /action="\/sites\/crm\/crm\/new"/, 'cadastra lead');
  assert.doesNotMatch(board.text, /\/crm\/stages|href="\/sites\/crm\/(campaigns|orders|traffic|settings|integrations|events)"/, 'menu só com as telas do comercial');
  for (const p of ['/campaigns', '/orders', '/traffic', '/events', '/settings', '/integrations', '/crm/stages', '/whatsapp', '/audiences', '/saude'])
    assert.equal((await req('/sites/crm' + p, { cookie: vendas })).status, 404, p);
  assert.equal((await req('/sites/crm/crm/stages', { cookie: vendas, form: { action: 'add', name: 'Invadida' } })).status, 404);

  assert.equal((await req('/sites/crm/crm/new', { cookie: vendas, form: { name: 'Lead do Comercial', email: 'comercial-lead@exemplo.com', value: '1500' } })).status, 303);
  const c = await contact('comercial-lead@exemplo.com');
  const won = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Ganhou'");
  assert.equal((await req('/sites/crm/crm/move', { cookie: vendas, form: { contact: String(c.id), stage: String(won.id) } })).status, 303);
  assert.equal((await db.get('SELECT stage_id FROM contacts WHERE id=?', [c.id])).stage_id, won.id);
  const ficha = await req(`/sites/crm/contacts/${c.id}`, { cookie: vendas });
  assert.equal(ficha.status, 200);
  assert.ok(ficha.text.includes('comercial-lead@exemplo.com') && !ficha.text.includes('Excluir dados'), 'vê o contato, sem exclusão');
  assert.equal((await req(`/sites/crm/contacts/${c.id}`, { cookie: vendas, form: { action: 'erase', confirm: 'EXCLUIR' } })).status, 403);
  assert.ok(await contact('comercial-lead@exemplo.com'), 'contato continua');
  assert.equal((await req('/team', { cookie: vendas })).status, 403, 'sem equipe');
});

test('valor da venda: digitado em reais ao mover para Ganhou vai no Purchase; ficha abre o WhatsApp do contato', async () => {
  const { parseValue } = await import('../src/routes/crm.js');
  assert.deepEqual(['1.500,00', 'R$ 1.500', '1500,5', '1500.50', '', 'abc'].map(parseValue), [1500, 1500, 1500.5, 1500.5, null, NaN]);
  assert.equal((await req('/sites/crm/crm/new', { cookie: admin, form: { name: 'Venda Valor', email: 'venda-valor@exemplo.com', phone: '(21) 97654-3210', value: '' } })).status, 303);
  const c = await contact('venda-valor@exemplo.com');
  const won = await db.get("SELECT id FROM stages WHERE site='crm' AND event_name='Purchase'");
  const board = (await req('/sites/crm/crm', { cookie: admin })).text;
  assert.match(board, new RegExp(`data-stage="${won.id}" data-purchase="1"`), 'coluna de venda marcada para pedir o valor');
  assert.match(board, /<dialog class="valdlg"/);
  assert.equal((await req('/sites/crm/crm/move', { cookie: admin, form: { contact: String(c.id), stage: String(won.id), value: 'abc' } })).status, 400);
  assert.equal((await req('/sites/crm/crm/move', { cookie: admin, form: { contact: String(c.id), stage: String(won.id), value: '2.350,90' } })).status, 303);
  assert.equal((await contact('venda-valor@exemplo.com')).value, 2350.9);
  const ev = JSON.parse((await db.get("SELECT payload FROM deliveries WHERE site='crm' AND event_id=?", [`crm-${c.id}-${won.id}`])).payload);
  assert.deepEqual([ev.event_name, ev.custom_data.value, ev.custom_data.currency], ['Purchase', 2350.9, 'BRL']);
  assert.match((await req(`/sites/crm/contacts/${c.id}`, { cookie: admin })).text, /href="https:\/\/wa\.me\/5521976543210"/);
});

test('lead novo: etiqueta Novo no card até alguém do time atender; cadastro à mão já nasce atendido', async () => {
  assert.equal((await hook('leads', { email: 'novo-lead@exemplo.com', name: 'Lead Novo' })).status, 200);
  const c = await contact('novo-lead@exemplo.com');
  assert.equal(c.attended, null, 'chegou pelo webhook: não atendido');
  const card = async () => ((await req('/sites/crm/crm', { cookie: admin })).text.split('</article>').find(a => a.includes(`data-id="${c.id}"`)) || '').includes('class="tag new"');
  assert.equal(await card(), true, 'card com Novo');
  assert.match((await req(`/sites/crm/contacts/${c.id}`, { cookie: admin })).text, /Marcar como atendido/);
  assert.equal(await card(), true, 'só abrir a ficha não atende');
  assert.equal((await req(`/sites/crm/contacts/${c.id}`, { cookie: admin, form: { action: 'attend' } })).status, 303);
  assert.equal(await card(), false, 'botão atende');
  assert.equal((await hook('leads', { email: 'novo-2@exemplo.com' })).status, 200);
  const c2 = await contact('novo-2@exemplo.com'), st = await db.get("SELECT id FROM stages WHERE site='crm' AND name='Em conversa'");
  await req('/sites/crm/crm/move', { cookie: admin, form: { contact: String(c2.id), stage: String(st.id), js: '1' } });
  assert.ok((await contact('novo-2@exemplo.com')).attended > 0, 'mover o card atende');
  await req('/sites/crm/crm/new', { cookie: admin, form: { name: 'À mão', email: 'a-mao@exemplo.com' } });
  assert.ok((await contact('a-mao@exemplo.com')).attended > 0, 'cadastro à mão já atendido');
});

test('ficha: respostas do formulário da planilha (cifradas), botão de e-mail e e-mail fora da ofuscação da Cloudflare', async () => {
  const row = { id: 'l:1300000000000077', created_time: new Date().toISOString(), form_name: 'Form', ad_name: 'AD 01', platform: 'fb', nome_completo: 'Rita Reurb', email: 'rita.reurb@x.com',
    'qual_é_o_seu_perfil_profissional?': 'engenheiro(a)_/_arquiteto(a)', 'quantos_núcleos_você_atende?': 'mais_de_10' };
  await db.run("DELETE FROM webhook_log WHERE site='crm' AND platform='leads-sheet'"); // o teste anterior esgota os 10 lotes do minuto
  assert.equal((await hook('leads-sheet', { rows: [row] })).status, 200);
  const c = await contact('rita.reurb@x.com');
  assert.ok(c.answers_enc && !c.answers_enc.includes('engenheiro'), 'respostas só cifradas');
  assert.deepEqual(JSON.parse(P.open(c.answers_enc)), [['qual_é_o_seu_perfil_profissional?', 'engenheiro(a)_/_arquiteto(a)'], ['quantos_núcleos_você_atende?', 'mais_de_10']], 'colunas da Meta ficam de fora');
  const page = (await req(`/sites/crm/contacts/${c.id}`, { cookie: admin })).text;
  assert.match(page, /<dt>Qual é o seu perfil profissional\?<\/dt><dd>engenheiro\(a\) \/ arquiteto\(a\)<\/dd>/);
  assert.match(page, /<dt>Quantos núcleos você atende\?<\/dt><dd>mais de 10<\/dd>/);
  assert.match(page, /href="mailto:rita\.reurb@x\.com"/);
  assert.match(page, /<body[^>]*><!--email_off-->[\s\S]*mailto:rita[\s\S]*<!--\/email_off-->/);
  assert.equal((await db.get('SELECT COUNT(*) n FROM crm_log WHERE contact_id=? AND text LIKE ?', [c.id, '%engenheiro%'])).n, 0, 'resposta não vai para o histórico');
});
