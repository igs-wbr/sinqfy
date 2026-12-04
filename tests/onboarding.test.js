// Etapa 4: agências isoladas, domínio do cliente pelo Cloudflare for SaaS, teste da Meta e assistente (5 passos + domínio opcional).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, CHROME } from './helpers.js';

// Cloudflare e Meta simuladas; o resto do fetch é real (servidor local).
const cfCalls = [];
let cfHost = null, metaOk = true;
const routes = []; // rotas do Worker na zona
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  if (u.host === 'api.cloudflare.com') {
    cfCalls.push({ method: opts.method, path: u.pathname, auth: opts.headers?.authorization, body: opts.body && JSON.parse(opts.body) });
    if (u.pathname.includes('/workers/routes')) {
      if (opts.method === 'POST') routes.push({ id: 'r' + routes.length, ...JSON.parse(opts.body) });
      if (opts.method === 'DELETE') routes.splice(routes.findIndex(r => u.pathname.endsWith(r.id)), 1);
      return json({ success: true, result: opts.method === 'GET' ? routes : {} });
    }
    if (opts.method === 'POST') { cfHost = { id: 'ch_1', hostname: JSON.parse(opts.body).hostname, status: 'pending', ssl: { status: 'pending_validation' } }; return json({ success: true, result: cfHost }); }
    if (opts.method === 'GET') return json({ success: true, result: cfHost });
    if (opts.method === 'DELETE') { cfHost = null; return json({ success: true, result: { id: 'ch_1' } }); }
  }
  if (u.host === 'graph.facebook.com') {
    if (!metaOk) return json({ error: { message: 'Invalid OAuth access token' } }, 400);
    return json({ id: u.pathname.split('/').pop(), name: 'Pixel da Loja', auth: opts.headers?.authorization });
  }
  return realFetch(url, opts);
};

process.env.CF_API_TOKEN = 'cf-token'; process.env.CF_ZONE_ID = 'zona1'; process.env.CF_SAAS_TARGET = 'edge.rastro.dev';
const { req, login, close, base } = await boot();
const { db } = await import('../src/db.js');
after(close);

const owner = await login();
await req('/sites', { cookie: owner, form: { id: 'loja', name: 'Loja', timezone: 'America/Sao_Paulo', currency: 'BRL' } });

test('agências: a outra agência não vê nem mexe em nada da primeira', async () => {
  const created = await req('/agencies', { cookie: owner, form: { name: 'Agência B', email: 'dono@b.dev' } });
  assert.equal(created.status, 200);
  const link = /\/invite\/([\w-]+)/.exec(created.text)?.[1];
  assert.ok(link, 'convite do dono da nova agência');
  assert.equal((await req(`/invite/${link}`, { form: { password: 'senha-da-b-123', confirm: 'senha-da-b-123' } })).status, 303);
  const b = await login('dono@b.dev', 'senha-da-b-123');

  assert.equal((await req('/sites/loja', { cookie: b })).status, 404, 'site de outra agência');
  assert.equal((await req('/sites/loja/settings', { cookie: b, form: { action: 'share_on' } })).status, 404);
  assert.ok(!(await req('/sites', { cookie: b })).text.includes('>Loja<'), 'lista de sites só da agência');
  assert.equal((await req('/agencies', { cookie: b })).status, 404, 'só o dono da plataforma cria agências');

  assert.equal((await req('/sites', { cookie: b, form: { id: 'loja-b', name: 'Loja B', timezone: 'UTC', currency: 'BRL' } })).status, 303);
  assert.equal((await req('/sites/loja-b', { cookie: owner })).status, 404, 'e o contrário também');
  const team = await req('/team', { cookie: b });
  assert.ok(team.text.includes('dono@b.dev') && !team.text.includes('admin@test.dev'), 'equipe só da agência');
  const ownerId = (await db.get("SELECT id FROM users WHERE email='admin@test.dev'")).id;
  assert.equal((await req(`/team/${ownerId}/delete`, { cookie: b, form: {} })).status, 404, 'não apaga gente de outra agência');
  // Dono da agência 1 (sem ser dono da plataforma) não mexe na conta do dono da plataforma
  assert.equal((await req('/team', { cookie: owner, form: { email: 'socio@a.dev', role: 'admin' } })).status, 200);
  const sid = (await db.get("SELECT id FROM users WHERE email='socio@a.dev'")).id;
  const inv = await req(`/team/${sid}/link`, { cookie: owner, form: {} });
  const t = /\/invite\/([\w-]+)/.exec(inv.text)[1];
  await req(`/invite/${t}`, { form: { password: 'senha-socio-123', confirm: 'senha-socio-123' } });
  const socio = await login('socio@a.dev', 'senha-socio-123');
  for (const path of [`/team/${ownerId}/link`, `/team/${ownerId}`, `/team/${ownerId}/delete`]) assert.equal((await req(path, { cookie: socio, form: { role: 'viewer' } })).status, 403, path);
  assert.equal((await req('/team', { cookie: b, form: [['email', 'gestor@b.dev'], ['role', 'editor'], ['sites', 'loja'], ['sites', 'loja-b']] })).status, 200);
  const g = await db.get("SELECT id FROM users WHERE email='gestor@b.dev'");
  assert.deepEqual((await db.all('SELECT site_id FROM user_sites WHERE user_id=?', [g.id])).map(x => x.site_id), ['loja-b'], 'não libera site de outra agência');
  assert.ok(team.text.includes('Dono'), 'papéis com os nomes novos');
});

test('domínio: cadastra na Cloudflare, mostra o CNAME, confere e vira o endereço do snippet', async () => {
  assert.equal((await req('/sites/loja/setup', { cookie: owner, form: { action: 'domain_add', host: 'loja' } })).status, 400, 'precisa ser um domínio');
  const { normalizeHost } = await import('../src/cloudflare.js');
  assert.deepEqual(['loja.com.br', 'https://www.loja.com.br/x', 'T.Loja.com.br'].map(normalizeHost), ['t.loja.com.br', 't.loja.com.br', 't.loja.com.br'], 'só o domínio: o t. entra sozinho');
  assert.equal((await req('/sites/loja/setup', { cookie: owner, form: { action: 'domain_add', host: 'https://t.loja.com.br/' } })).status, 303);
  const post = cfCalls.find(c => c.method === 'POST' && c.path.endsWith('/custom_hostnames'));
  assert.deepEqual([post.path, post.auth, post.body.hostname, post.body.ssl.method], ['/client/v4/zones/zona1/custom_hostnames', 'Bearer cf-token', 't.loja.com.br', 'http']);
  let s = await db.get("SELECT edge_host, edge_status, domains FROM sites WHERE id='loja'");
  assert.deepEqual([s.edge_host, s.edge_status, s.domains], ['t.loja.com.br', 'dns', 'loja.com.br'], 'domínio raiz liberado nos domínios do site');
  const page = await req('/sites/loja/setup', { cookie: owner });
  assert.ok(page.text.includes('edge.rastro.dev') && page.text.includes('Aguardando o CNAME'));

  cfHost = { ...cfHost, status: 'active', ssl: { status: 'active' } };
  assert.equal((await req('/sites/loja/setup', { cookie: owner, form: { action: 'domain_check' } })).status, 303);
  assert.equal((await db.get("SELECT edge_status FROM sites WHERE id='loja'")).edge_status, 'active');
  assert.ok((await req('/sites/loja/integrations', { cookie: owner })).text.includes('https://t.loja.com.br/s.js'), 'snippet usa o domínio do cliente');
  await req('/sites', { cookie: owner, form: { id: 'outra', name: 'Outra', timezone: 'UTC', currency: 'BRL' } });
  assert.equal((await req('/sites/outra/setup', { cookie: owner, form: { action: 'domain_add', host: 't.loja.com.br' } })).status, 400, 'domínio em uso');
  assert.equal((await req('/sites/outra/setup', { cookie: owner, form: { action: 'domain_add', host: 't.com.br' } })).status, 400, 'sufixo público');
  cfCalls.length = 0;
  assert.equal((await req('/sites/outra/setup', { cookie: owner, form: { action: 'domain_add', host: 't.outra.com' } })).status, 303);
  assert.equal((await req('/sites/outra/setup', { cookie: owner, form: { action: 'domain_add', host: 't.outra2.com' } })).status, 303);
  assert.ok(cfCalls.some(c => c.method === 'DELETE' && c.path.includes('/custom_hostnames/')), 'trocar de domínio apaga o anterior na Cloudflare');
  assert.deepEqual(routes.map(r => [r.pattern, r.script]).sort(), [['t.loja.com.br/*', 'trackify'], ['t.outra2.com/*', 'trackify']], 'uma rota por domínio de cliente, nunca */*; a do domínio trocado sai');
  // site excluído: fila e domínio somem, e o id não volta a ser usado
  assert.equal((await req('/sites/outra/delete', { cookie: owner, form: { confirm: 'outra' } })).status, 303);
  assert.deepEqual(routes.map(r => r.pattern), ['t.loja.com.br/*'], 'site excluído leva a rota junto');
  assert.equal((await req('/sites', { cookie: owner, form: { id: 'outra', name: 'De novo', timezone: 'UTC', currency: 'BRL' } })).status, 400);
});

test('Meta: testar conexão confere o pixel com o token (no cabeçalho, não na URL)', async () => {
  const back = { back: 'setup' };
  assert.equal((await req('/sites/loja/integrations', { cookie: owner, form: { ...back, action: 'capi', pixel: '555010', capi_token: 'TOKEN-CAPI' } })).location, '/sites/loja/setup');
  metaOk = false;
  assert.equal((await req('/sites/loja/integrations', { cookie: owner, form: { ...back, action: 'meta_test' } })).location, '/sites/loja/setup?meta=erro');
  assert.equal((await db.get("SELECT meta_checked FROM sites WHERE id='loja'")).meta_checked, null);
  metaOk = true;
  assert.equal((await req('/sites/loja/integrations', { cookie: owner, form: { ...back, action: 'meta_test' } })).status, 303);
  const s = await db.get("SELECT meta_checked, meta_pixel_name FROM sites WHERE id='loja'");
  assert.ok(s.meta_checked > 0 && s.meta_pixel_name === 'Pixel da Loja');
  await req('/sites/loja/integrations', { cookie: owner, form: { action: 'capi', pixel: '555010', capi_token: 'OUTRO-TOKEN' } });
  assert.equal((await db.get("SELECT meta_checked FROM sites WHERE id='loja'")).meta_checked, null, 'token novo precisa de teste novo');
  await req('/sites/loja/integrations', { cookie: owner, form: { action: 'meta_test' } });
});

test('assistente: cada passo fica pronto com o que acontece de verdade', async () => {
  // Plano de setup simples, fase 1 (aprovada pelo dono em 01/12): o domínio t. deixou de ser passo obrigatório e não conta.
  const done = async () => Number(/(\d) de 5 passos prontos|Tudo certo/.exec((await req('/sites/loja/setup', { cookie: owner })).text)?.[1] ?? 5);
  assert.equal(await done(), 2, 'projeto e Meta (o domínio ativo não conta: é opcional)');
  await fetch(base + '/e', { method: 'POST', body: JSON.stringify({ s: 'loja', u: 'https://www.loja.com.br/', i: 'evt_onb00001' }),
    headers: { 'user-agent': CHROME, 'x-edge-secret': 'segredo-da-borda', 'x-rastro-rid': 'RidOnboarding0000000001', 'x-rastro-ip': '198.51.100.3' } });
  assert.equal(await done(), 3, 'script');
  const W = await import('../src/sales/webhooks.js'), DB = await import('../src/db.js');
  await fetch(`${base}/hooks/${W.hookToken(DB.sites.get('loja'), 'generic')}/generic`, { method: 'POST', body: JSON.stringify({ order_id: 'O1', status: 'paid', amount: 10, email: 'c@d.ef' }) });
  assert.equal(await done(), 4, 'plataforma de venda');
  const D = await import('../src/dispatch.js');
  await D.dispatch();
  assert.ok((await req('/sites/loja/setup', { cookie: owner })).text.includes('Tudo certo'), 'teste final com envio aceito pela Meta');
});

test('sem domínio próprio: o caminho padrão chega ao fim, com o script do painel e o assistente de webhook', async () => {
  await req('/sites', { cookie: owner, form: { id: 'simples', name: 'Simples', timezone: 'America/Sao_Paulo', currency: 'BRL' } });
  let page = (await req('/sites/simples/setup', { cookie: owner })).text;
  assert.ok(page.includes('1 de 5 passos prontos'), 'só o projeto pronto, sem pedir domínio');
  assert.ok(page.includes('Domínio próprio (opcional)') && page.includes('Opcional, quando quiser'), 'domínio aparece como melhoria');
  assert.ok(page.includes(`${base}/s.js`) || /src="[^"]+\/s\.js"/.test(page), 'snippet sai do painel');
  assert.ok(page.includes('Conecte a conta de anúncios'), 'sem conta de anúncios, o detector de UTM explica o que falta');

  // assistente de webhook: plataforma escolhida mostra URL, onde cadastrar, eventos e se já chegou
  const W = await import('../src/sales/webhooks.js'), DB = await import('../src/db.js');
  const url = `${base}/hooks/${W.hookToken(DB.sites.get('simples'), 'kiwify')}/kiwify`;
  page = (await req('/sites/simples/setup?p=kiwify', { cookie: owner })).text;
  assert.ok(page.includes(url) && page.includes('Apps → Webhooks → Criar') && page.includes('Ainda não chegou nenhum webhook da Kiwify'));
  assert.ok(!(await req('/sites/simples/setup?p=__proto__', { cookie: owner })).text.includes('/__proto__'), 'plataforma fora da lista é ignorada');
  await DB.db.run("INSERT INTO webhook_log(site, ts, platform, order_id, status, ok, message) VALUES ('simples', ?, 'kiwify', 'K1', 'paid', 0, 'assinatura inválida')", [Date.now()]);
  assert.ok((await req('/sites/simples/setup?p=kiwify', { cookie: owner })).text.includes('mas deu erro: assinatura inválida'), 'erro do último webhook aparece no assistente');

  await req('/sites/simples/integrations', { cookie: owner, form: { action: 'capi', pixel: '555011', capi_token: 'TOKEN-S' } });
  await req('/sites/simples/integrations', { cookie: owner, form: { action: 'meta_test' } });
  await fetch(base + '/e', { method: 'POST', body: JSON.stringify({ s: 'simples', u: 'https://simples.com.br/?utm_source=FB&utm_content=Ad|123', i: 'evt_simp0001' }), headers: { 'user-agent': CHROME } });
  await fetch(`${base}/hooks/${W.hookToken(DB.sites.get('simples'), 'generic')}/generic`, { method: 'POST', body: JSON.stringify({ order_id: 'S1', status: 'paid', amount: 10, email: 'c@d.ef' }) });
  const { setupState } = await import('../src/routes/setup.js');
  const st0 = await setupState(DB.sites.get('simples'));
  assert.deepEqual([st0.steps.domain, st0.steps.script, st0.steps.meta, st0.steps.checkout], [false, true, true, true], JSON.stringify(st0.steps));
  const D = await import('../src/dispatch.js');
  await D.dispatch();
  const st = await setupState(DB.sites.get('simples'));
  assert.ok(st.steps.final && st.done === 5 && !st.cookie, 'teste final sem cookie _rid quando não há domínio próprio');
  assert.ok((await req('/sites/simples/setup', { cookie: owner })).text.includes('Tudo certo'));
});

test('Está funcionando?: vermelho no site vazio, verde com visita, envio aceito e venda', async () => {
  await req('/sites', { cookie: owner, form: { id: 'saude', name: 'Saúde', timezone: 'America/Sao_Paulo', currency: 'BRL' } });
  const level = (page, title) => new RegExp(`data-level="([a-z]+)"><div class="row between"><b>${title}`).exec(page)?.[1];
  let page = (await req('/sites/saude/saude', { cookie: owner })).text;
  assert.ok(page.includes('<span class="t">Está funcionando?</span>'), 'título e item no menu');
  assert.deepEqual(['Script no site', 'Domínio próprio', 'Meta', 'Vendas e leads', 'UTM nos anúncios'].map(t => level(page, t)), ['bad', 'off', 'bad', 'bad', 'off']);
  assert.ok(page.includes('3 itens não estão funcionando') && page.includes('/sites/saude/setup') && !page.includes('Modo de teste da Meta'));

  const W = await import('../src/sales/webhooks.js'), DB = await import('../src/db.js'), D = await import('../src/dispatch.js');
  await req('/sites/saude/integrations', { cookie: owner, form: { action: 'capi', pixel: '555012', capi_token: 'TOKEN-SAUDE', test_code: 'TEST123' } });
  assert.equal((await req('/sites/saude/integrations', { cookie: owner, form: { action: 'meta_test', back: 'saude' } })).location, '/sites/saude/saude', 'botão de teste volta para a tela');
  await fetch(base + '/e', { method: 'POST', body: JSON.stringify({ s: 'saude', u: 'https://saude.com.br/', i: 'evt_saude001' }), headers: { 'user-agent': CHROME } });
  await fetch(`${base}/hooks/${W.hookToken(DB.sites.get('saude'), 'generic')}/generic`, { method: 'POST', body: JSON.stringify({ order_id: 'H1', status: 'paid', amount: 10, email: 'c@d.ef' }) });
  await D.dispatch();
  page = (await req('/sites/saude/saude', { cookie: owner })).text;
  assert.deepEqual(['Script no site', 'Meta', 'Vendas e leads', 'Modo de teste da Meta'].map(t => level(page, t)), ['ok', 'ok', 'ok', 'warn']);
  assert.ok(page.includes('Último envio aceito pela Meta') && page.includes('1 pede atenção') && !page.includes('c@d.ef'), 'sem PII na tela');
  assert.ok((await req('/sites/saude/setup', { cookie: owner })).text.includes('href="/sites/saude/saude"'), 'link no fim do assistente');
});
