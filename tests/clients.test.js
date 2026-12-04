// Cliente com vários sites (um por funil): gasto dividido pela regra de campanha, visão somada sem pedido duplicado.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, kv } from './helpers.js';

// Conta de anúncios simulada: uma campanha da Black e uma da esteira, um dia de gasto cada.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = new URL(String(url));
  if (u.host !== 'graph.facebook.com') return realFetch(url, opts);
  const json = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
  const p = u.pathname.replace(/^\/v[\d.]+\/act_77777/, ''), day = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); // dia no fuso do site (como a Meta devolve), não em UTC: das 21h à meia-noite eles diferem
  if (p === '') return json({ name: 'CA Jean', currency: 'BRL' });
  if (p === '/campaigns') return json({ data: [{ id: 'cb', name: 'SPEC | VENDAS | BLACK997 | CBO', effective_status: 'ACTIVE' }, { id: 'ce', name: 'SPEC | VENDAS | ESCALA 01', effective_status: 'ACTIVE' }] });
  if (p === '/adsets') return json({ data: [{ id: 'sb', name: 'BK01', campaign_id: 'cb', effective_status: 'ACTIVE' }, { id: 'se', name: 'E01', campaign_id: 'ce', effective_status: 'ACTIVE' }] });
  if (p === '/ads') return json({ data: [{ id: 'ab', name: 'BK-005', adset_id: 'sb', effective_status: 'ACTIVE' }, { id: 'ae', name: 'E-1', adset_id: 'se', effective_status: 'ACTIVE' }] });
  if (p === '/insights') return json({ data: [
    { date_start: day, campaign_id: 'cb', campaign_name: 'SPEC | VENDAS | BLACK997 | CBO', adset_id: 'sb', ad_id: 'ab', spend: '100', impressions: '1000', clicks: '10' },
    { date_start: day, campaign_id: 'ce', campaign_name: 'SPEC | VENDAS | ESCALA 01', adset_id: 'se', ad_id: 'ae', spend: '300', impressions: '3000', clicks: '30' }] });
  return json({ error: { message: 'rota não simulada ' + p } });
};

const { req, login, close } = await boot();
const DB = await import('../src/db.js'), { db } = DB;
const W = await import('../src/sales/webhooks.js');
after(close);
const admin = await login();
const save = (id, client, rule = '') => req(`/sites/${id}/settings`, { cookie: admin, form: { action: 'save', name: id.toUpperCase(), timezone: 'America/Sao_Paulo', currency: 'BRL', tax_rate: '0', client, spend_rule: rule } });
const sale = (site, tx, value, product) => req(`/hooks/${W.hookToken(DB.sites.get(site), 'hotmart')}/hotmart`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify({
  event: 'PURCHASE_APPROVED', data: { product: { name: product }, purchase: { transaction: tx, order_date: Date.now(), price: { value } } } }) });

test('gasto de cada campanha vai para o site do funil; visão do cliente soma sem duplicar pedido', async () => {
  for (const id of ['ahsd', 'black', 'outro']) await req('/sites', { cookie: admin, form: { id, name: id, timezone: 'America/Sao_Paulo', currency: 'BRL' } });
  await save('ahsd', 'Jean'); await save('black', 'Jean', 'BLACK997, black 2026'); await save('outro', 'Outra cliente', 'ESCALA');
  assert.equal(DB.sites.get('black').spend_rule, 'BLACK997, black 2026');
  const added = await req('/sites/ahsd/integrations', { cookie: admin, form: { action: 'meta_add', account_id: 'act_77777', token: 'T' } });
  assert.equal(added.status, 303, /class="notice[^"]*"[^>]*>([^<]*)/.exec(added.text)?.[1]);

  const spend = async site => Number((await db.get('SELECT COALESCE(SUM(spend),0) s FROM ad_spend WHERE site=?', [site])).s);
  assert.deepEqual([await spend('ahsd'), await spend('black'), await spend('outro')], [300, 100, 0], 'regra de outro cliente não pega a campanha');
  assert.ok(await db.get("SELECT 1 FROM ad_entities WHERE site='black' AND level='ad' AND id='ab'"), 'anúncio da Black vai junto com a campanha');

  // Regra apagada: a ressincronização devolve o gasto ao site da conta, sem duplicar.
  await save('black', 'Jean', '');
  const acc = await db.get("SELECT * FROM ad_accounts WHERE site='ahsd'");
  assert.equal(acc.last_sync, null, 'mudar a regra pede ressincronização completa');
  await (await import('../src/ads/meta.js')).syncMeta(acc);
  assert.deepEqual([await spend('ahsd'), await spend('black')], [400, 0]);
  await save('black', 'Jean', 'BLACK997');
  await (await import('../src/ads/meta.js')).syncMeta(await db.get("SELECT * FROM ad_accounts WHERE site='ahsd'"));
  assert.deepEqual([await spend('ahsd'), await spend('black')], [300, 100]);

  // A mesma venda da Black chega aos dois sites (webhook da Hotmart nos dois); a do Spectra só no AHSD.
  await sale('ahsd', 'HP1', 997, 'BLACK AHSD'); await sale('black', 'HP1', 997, 'BLACK AHSD'); await sale('ahsd', 'HP2', 47, 'Spectra');
  const page = await req('/sites/~jean', { cookie: admin });
  assert.equal(page.status, 200);
  assert.match(kv(page.text, 'paid'), /^2$/, 'pedido repetido conta uma vez');
  assert.match(kv(page.text, 'spend'), /400/);
  assert.match(page.text, /Funis do cliente/);
  assert.match(page.text, /<details class="sub" open><summary>Jean<span class="chev">[\s\S]*?href="\/sites\/~jean" class="on"[^>]*>Todos os funis<\/a>[\s\S]*?>AHSD<\/a>[\s\S]*?>BLACK<\/a><\/details>/, 'cliente é um submenu com a visão somada e os sites');
  assert.match(page.text, /<details class="sub"><summary>Outra cliente[\s\S]*?>OUTRO<\/a><\/details>/, 'cliente com um site só: submenu sem visão somada');
  assert.match(page.text, /href="\/sites\/~jean\/campaigns/);
  assert.doesNotMatch(page.text, /href="\/sites\/~jean\/(events|integrations|settings)/, 'menu só com as telas que somam');
  assert.match(kv((await req('/sites/black', { cookie: admin })).text, 'spend'), /100/, 'painel da Black tem o gasto da campanha dela');

  const camps = await req('/sites/~jean/campaigns', { cookie: admin });
  assert.equal(camps.status, 200);
  assert.match(camps.text, /BLACK997/); assert.match(camps.text, /ESCALA 01/);
  assert.equal((await req('/sites/~jean/orders', { cookie: admin })).status, 200);
  for (const p of ['/events', '/integrations', '/settings']) assert.equal((await req('/sites/~jean' + p, { cookie: admin })).status, 404, p);
  assert.equal((await req('/sites/~outra-cliente', { cookie: admin })).status, 404, 'cliente com um site só não tem visão somada');
});

test('visão somada só abre para quem vê 2 ou mais sites do cliente (sem plano desde a 1.5.0)', async () => {
  assert.equal((await req('/team', { cookie: admin, form: [['email', 'leitor@a.dev'], ['role', 'viewer'], ['sites', 'black']] })).status, 200);
  const uid = (await db.get("SELECT id FROM users WHERE email='leitor@a.dev'")).id;
  const t = /\/invite\/([\w-]+)/.exec((await req(`/team/${uid}/link`, { cookie: admin, form: {} })).text)[1];
  await req(`/invite/${t}`, { form: { password: 'senha-leitor-123', confirm: 'senha-leitor-123' } });
  const leitor = await login('leitor@a.dev', 'senha-leitor-123');
  assert.equal((await req('/sites/black', { cookie: leitor })).status, 200);
  assert.equal((await req('/sites/~jean', { cookie: leitor })).status, 404, 'vê 1 site do cliente: sem visão somada');
  assert.equal((await req('/sites/~jean/campaigns', { cookie: leitor })).status, 404);
});

test('novo site entra num cliente existente ou num novo', async () => {
  assert.match((await req('/sites', { cookie: admin })).text, /<optgroup label="Cliente existente"><option value="Jean">Jean<\/option><option value="Outra cliente">/);
  const make = form => req('/sites', { cookie: admin, form: { name: form.id, timezone: 'America/Sao_Paulo', currency: 'BRL', ...form } });
  assert.equal((await make({ id: 'jean3', client: 'Jean' })).status, 303);
  assert.equal((await make({ id: 'novo1', client: '__new', client_new: ' Agentise ' })).status, 303);
  assert.equal((await make({ id: 'novo2', client: '__new', client_new: '' })).status, 400);
  assert.equal((await make({ id: 'novo3', client: 'Inventado' })).status, 400);
  assert.equal((await make({ id: 'solto' })).status, 303);
  assert.deepEqual(['jean3', 'novo1', 'solto'].map(id => DB.sites.get(id).client), ['Jean', 'Agentise', '']);
});

test('Dono do cliente vê e altera todos os sites do cliente, inclusive os novos, e nada além', async () => {
  // Dono marca o cliente; site solto e cliente inventado não entram.
  assert.equal((await req('/team', { cookie: admin, form: [['email', 'dono@a.dev'], ['role', 'owner'], ['sites', '~jean'], ['sites', 'outro'], ['sites', '~inventado']] })).status, 200);
  const uid = (await db.get("SELECT id FROM users WHERE email='dono@a.dev'")).id;
  assert.deepEqual((await db.all('SELECT site_id FROM user_sites WHERE user_id=?', [uid])).map(x => x.site_id), ['~jean']);
  const t = /\/invite\/([\w-]+)/.exec((await req(`/team/${uid}/link`, { cookie: admin, form: {} })).text)[1];
  await req(`/invite/${t}`, { form: { password: 'senha-dono-1234', confirm: 'senha-dono-1234' } });
  const dono = await login('dono@a.dev', 'senha-dono-1234');

  for (const id of ['ahsd', 'black', 'jean3']) assert.equal((await req(`/sites/${id}`, { cookie: dono })).status, 200, id);
  assert.equal((await req('/sites/outro', { cookie: dono })).status, 404, 'site de outro cliente');
  assert.equal((await req('/sites/~jean/campaigns', { cookie: dono })).status, 200, 'visão somada do cliente');
  assert.equal((await req('/sites/black/integrations', { cookie: dono })).status, 200, 'configura');
  assert.equal((await save('black', 'Jean', 'BLACK997').then(() => req('/sites/black/settings', { cookie: dono, form: { action: 'share_on' } }))).status, 303);
  for (const p of ['/team', '/sites']) assert.equal((await req(p, { cookie: dono })).status, 403, p);
  assert.equal((await req('/sites/black/delete', { cookie: dono, form: { confirm: 'black' } })).status, 403, 'não apaga site');

  await req('/sites', { cookie: admin, form: { id: 'jean4', name: 'jean4', timezone: 'America/Sao_Paulo', currency: 'BRL', client: 'Jean' } });
  assert.equal((await req('/sites/jean4', { cookie: dono })).status, 200, 'site novo do cliente entra sozinho');

  // Trocar para Gestor apaga os clientes e passa a valer site a site.
  await req(`/team/${uid}`, { cookie: admin, form: [['role', 'editor'], ['sites', 'black'], ['sites', '~jean']] });
  assert.deepEqual((await db.all('SELECT site_id FROM user_sites WHERE user_id=?', [uid])).map(x => x.site_id), ['black']);
  assert.equal((await req('/sites/ahsd', { cookie: dono })).status, 404);

  const team = (await req('/team', { cookie: admin })).text;
  assert.match(team, /<option value="owner">Dono<\/option>/);
  assert.match(team, /<option value="admin">Admin<\/option>/);
  assert.match(team, /value="~jean"[^>]*>Jean <small class="muted">\(4 sites\)/);
});
