// Etapa 4: assistente de primeiro uso e domínio do cliente na borda.
// Cada passo é conferido pelos próprios dados: primeiro evento, Meta testada, primeira venda, envio feito.
// O domínio próprio (t.) é melhoria opcional: o caminho padrão começa sem ele, com o script servido pelo painel
// (visitante por código diário e venda casada pela UTM, docs/hospedagem.md). Não conta nos passos obrigatórios.
import { db, sites } from '../db.js';
import { route, send, redirect, form, origin, sitePath, HttpError } from '../http.js';
import { siteCtx } from '../auth.js';
import { addHost, checkHost, removeHost, cfReady, saasTarget, HOST_RE, publicSuffix, normalizeHost, edgeUrlFor } from '../cloudflare.js';
import { hookToken } from '../sales/webhooks.js';
import { HOOK_GUIDE } from '../sales/guide.js';
import { untaggedAds, UTM_TEXT } from '../ads/utm.js';
import { clientSites } from '../clients.js';
import * as V from '../views/setup.js';

const DAY = 864e5;
export const REQUIRED = ['project', 'script', 'meta', 'checkout', 'final'];
/** Estado de cada passo, a partir do que já aconteceu no site. */
export async function setupState(site, now = Date.now()) {
  const [first, cookie, sale, sent] = await Promise.all([
    db.get('SELECT ts, host FROM events WHERE site=? ORDER BY ts LIMIT 1', [site.id]),
    db.get('SELECT ts FROM events WHERE site=? AND rid IS NOT NULL ORDER BY ts DESC LIMIT 1', [site.id]),
    db.get("SELECT ts, platform, message FROM webhook_log WHERE site=? AND ok=1 AND order_id<>'' AND platform NOT IN ('events','leads','meta-leads','leads-sheet','whatsapp') ORDER BY id DESC LIMIT 1", [site.id]),
    db.get("SELECT COUNT(*) n, MAX(sent_at) last FROM deliveries WHERE site=? AND dest='meta' AND status='sent' AND sent_at>?", [site.id, now - 7 * DAY]),
  ]);
  const domain = site.edge_status === 'active';
  const steps = {
    project: true,
    domain,
    script: !!first,
    meta: !!(site.meta_pixel && site.meta_capi_token && site.meta_checked),
    checkout: !!sale,
    // Com domínio próprio, o teste final exige o visitante com cookie _rid; sem ele, basta o evento do site.
    final: !!(sent.n && (domain ? cookie : first)),
  };
  return { steps, done: REQUIRED.filter(k => steps[k]).length, total: REQUIRED.length, first, cookie, sale, sent };
}

async function view(r, msg, err) {
  const site = r.site, o = origin(r.req), p = r.q.get('p');
  const platform = p && Object.hasOwn(HOOK_GUIDE, p) ? p : null;
  const [st, hooks, account, utm] = await Promise.all([
    setupState(site),
    // Último webhook de cada plataforma (certo ou com erro), para o assistente dizer se a URL já chegou.
    db.all('SELECT DISTINCT ON (platform) platform, ts, ok, message FROM webhook_log WHERE site=? ORDER BY platform, id DESC', [site.id]),
    db.get('SELECT 1 x FROM ad_accounts WHERE site = ANY(?::text[]) LIMIT 1', [clientSites(site).map(s => s.id)]),
    untaggedAds([site.id]),
  ]);
  send(r, err ? 400 : 200, V.setupPage(await siteCtx(r, '/setup'), {
    ...st, msg, err, cf: cfReady(), target: saasTarget(), edgeUrl: edgeUrlFor(site, o), origin: o,
    genericUrl: `${o}/hooks/${hookToken(site, 'generic')}/generic`,
    platform, hookUrl: platform && `${o}/hooks/${hookToken(site, platform)}/${platform}`, hooks: Object.fromEntries(hooks.map(h => [h.platform, h])),
    account: !!account, utm, utmText: UTM_TEXT,
  }));
}
route('GET', '/sites/:id/setup', { site: 'edit' }, r => view(r, r.q.get('ok') === 'domain' ? 'Domínio cadastrado. Agora crie o registro CNAME no seu DNS.' : null));
route('POST', '/sites/:id/setup', { site: 'edit' }, async r => {
  const f = await form(r.req), action = f.get('action'), site = r.site;
  if (action === 'domain_add') {
    const host = normalizeHost(f.get('host'));
    if (!HOST_RE.test(host) || publicSuffix(host)) return view(r, null, 'Use o domínio do seu site com t. na frente, por exemplo t.seudominio.com.br');
    // Mensagem neutra: não confirma que outra agência usa o domínio. Conflito real é resolvido pelo dono da plataforma.
    if ([...sites.values()].some(s => s.edge_host === host && s.id !== site.id)) return view(r, null, 'Não foi possível cadastrar esse domínio. Fale com o suporte do Sinqfy.');
    const used = [...sites.values()].filter(s => s.agency_id === site.agency_id && s.edge_host && s.id !== site.id).length;
    if (used >= 50) return view(r, null, 'Limite de 50 domínios por agência. Fale com o suporte para aumentar.');
    await addHost(site, host);
    return redirect(r, sitePath(site, '/setup?ok=domain'));
  }
  if (action === 'domain_check') { await checkHost(site); return redirect(r, sitePath(site, '/setup')); }
  if (action === 'domain_remove') { await removeHost(site); return redirect(r, sitePath(site, '/setup')); }
  throw new HttpError(400, 'Ação inválida.');
});

// "Está funcionando?": checklist de 10 segundos, só com o que os dados mostram (a cor é decidida em views/setup.js, healthPage).
route('GET', '/sites/:id/saude', { site: 'view' }, async r => {
  const site = r.site, now = Date.now();
  const [st, pv, lastSent, fails, hooks, account, utm] = await Promise.all([
    setupState(site, now),
    db.get("SELECT ts FROM events WHERE site=? AND name='pageview' ORDER BY date DESC, ts DESC LIMIT 1", [site.id]),
    db.get("SELECT MAX(sent_at) ts FROM deliveries WHERE site=? AND dest='meta' AND status='sent'", [site.id]),
    // Falhas da Meta nos últimos 7 dias: desistidas (failed) ou ainda tentando de novo (pending com erro).
    db.all("SELECT name, created, response FROM deliveries WHERE site=? AND dest='meta' AND created>? AND (status='failed' OR (status='pending' AND attempts>0)) ORDER BY created DESC LIMIT 3", [site.id, now - 7 * DAY]),
    db.all("SELECT DISTINCT ON (platform) platform, ts, ok, message FROM webhook_log WHERE site=? AND platform<>'whatsapp' ORDER BY platform, id DESC", [site.id]),
    db.get('SELECT 1 x FROM ad_accounts WHERE site = ANY(?::text[]) LIMIT 1', [clientSites(site).map(s => s.id)]),
    untaggedAds([site.id]),
  ]);
  send(r, 200, V.healthPage(await siteCtx(r, '/saude'), { st, now, pv, lastSent: lastSent?.ts, fails, hooks, account: !!account, utm }));
});
