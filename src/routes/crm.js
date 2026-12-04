// Etapa 5: CRM (quadro, contatos, ficha, colunas) e entrada de leads por webhook e pelo Lead Ads da Meta.
// Importado antes de routes/sales.js: as rotas /hooks/:token/leads e /meta-leads precisam vir antes da genérica.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, env, sites, loadSites } from '../db.js';
import { route, send, redirect, form, readBody, origin, sitePath, HttpError } from '../http.js';
import { siteCtx } from '../auth.js';
import { stages, upsertContact, moveContact, reveal, eraseContact, metaCrmEvent, log, SOURCES, stageByName, attend } from '../crm.js';
import { enqueue, metaReady } from '../dispatch.js';
import { hookToken, adKey, secretsOf } from '../sales/webhooks.js';
import { piiReady, seal, open } from '../pii.js';
import { claimCode } from '../whatsapp.js';
import * as V from '../views/crm.js';

const siteByHook = (token, platform) => {
  const t = Buffer.from(String(token));
  return [...sites.values()].find(s => { if (!s.webhook_token) return false; const w = Buffer.from(hookToken(s, platform)); return w.length === t.length && timingSafeEqual(w, t); });
};
const contactOf = async (r, id) => {
  const c = await db.get('SELECT * FROM contacts WHERE id=? AND site=?', [Number(id) || 0, r.site.id]);
  if (!c) throw new HttpError(404, 'Contato não encontrado.');
  return c;
};
const need = () => { if (!piiReady()) throw new HttpError(503, 'O CRM precisa da chave DATA_KEY configurada no servidor.'); };

// ---------- quadro ----------
route('GET', '/sites/:id/crm', { site: 'view', module: 'crm', sales: true }, async r => {
  need();
  const [cols, rows] = await Promise.all([stages(r.site.id), db.all('SELECT * FROM contacts WHERE site=? ORDER BY stage_since DESC LIMIT 1000', [r.site.id])]);
  send(r, 200, V.boardPage(await siteCtx(r, '/crm'), cols, rows.map(reveal), r.q.get('erro')));
});
// Valor digitado no padrão brasileiro: "1.500,00", "1500,5", "1.500" (milhar) ou "1500.50". null = vazio; NaN = inválido.
export const parseValue = v => {
  const s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
};
route('POST', '/sites/:id/crm/move', { site: 'edit', module: 'crm', sales: true }, async r => {
  const f = await form(r.req), c = await contactOf(r, f.get('contact')), v = parseValue(f.get('value'));
  await attend(r.site, c.id);
  // Valor antes de mover: o Purchase da coluna de venda leva o valor.
  if (v != null) {
    if (!(v >= 0 && v < 1e9)) throw new HttpError(400, 'Valor inválido.');
    if (v !== c.value) {
      await db.run('UPDATE contacts SET value=?, updated=? WHERE id=?', [v, Date.now(), c.id]);
      await log(r.site.id, c.id, `Valor alterado para ${v} (${r.user.email})`);
      c.value = v;
    }
  }
  await moveContact(r.site, c, Number(f.get('stage')) || 0, { by: r.user.email });
  if (f.get('js') === '1') return r.res.writeHead(204).end(); // arrastar e soltar
  redirect(r, f.get('back') === 'contact' ? sitePath(r.site, `/contacts/${c.id}`) : sitePath(r.site, '/crm'));
});
route('POST', '/sites/:id/crm/new', { site: 'edit', module: 'crm', sales: true }, async r => {
  need();
  const f = await form(r.req);
  const { contact } = await upsertContact(r.site, { name: f.get('name'), email: f.get('email'), phone: f.get('phone'), value: parseValue(f.get('value')) || 0, source: 'manual', note: `Cadastrado por ${r.user.email}` });
  if (!contact) return redirect(r, sitePath(r.site, '/crm?erro=dados'));
  await attend(r.site, contact.id); // cadastrado à mão: já está sendo atendido
  redirect(r, sitePath(r.site, `/contacts/${contact.id}`));
});

// ---------- contatos ----------
route('GET', '/sites/:id/contacts', { site: 'view', module: 'crm', sales: true }, async r => {
  need();
  // ponytail: busca decifrando até 2000 contatos em memória; índice de busca cifrado se o CRM passar disso
  const q = (r.q.get('q') || '').trim().toLowerCase().slice(0, 100);
  const [cols, rows] = await Promise.all([stages(r.site.id), db.all('SELECT * FROM contacts WHERE site=? ORDER BY updated DESC LIMIT 2000', [r.site.id])]);
  const list = rows.map(reveal).filter(c => !q || [c.name, c.email, c.phone].some(v => v && v.toLowerCase().includes(q))).slice(0, 200);
  send(r, 200, V.contactsPage(await siteCtx(r, '/contacts'), cols, list, q));
});
route('GET', '/sites/:id/contacts/:cid', { site: 'view', sales: true }, async r => {
  need();
  const c = reveal(await contactOf(r, r.params.cid));
  c.answers = c.answers_enc ? JSON.parse(open(c.answers_enc) || '[]') : [];
  await db.run('INSERT INTO audit_log(site, ts, actor, action) VALUES (?,?,?,?)', [r.site.id, Date.now(), r.user.email, `ficha do contato ${c.id} aberta`]);
  const [cols, logs, events] = await Promise.all([stages(r.site.id),
    db.all('SELECT ts, text FROM crm_log WHERE contact_id=? AND site=? ORDER BY ts DESC LIMIT 100', [c.id, r.site.id]),
    c.rid ? db.all('SELECT ts, name, path, utm_campaign, channel FROM events WHERE site=? AND rid=? ORDER BY ts DESC LIMIT 50', [r.site.id, c.rid]) : []]);
  send(r, 200, V.contactPage(await siteCtx(r, '/contacts'), c, cols, logs, events));
});
route('POST', '/sites/:id/contacts/:cid', { site: 'edit', sales: true }, async r => {
  const f = await form(r.req), c = await contactOf(r, r.params.cid), action = f.get('action');
  if (action === 'attend') await attend(r.site, c.id);
  else if (action === 'code') {
    await attend(r.site, c.id);
    const click = await claimCode(r.site, c, (f.get('code') || '').trim().replace(/[\[\]\s]/g, ''));
    if (!click) return redirect(r, sitePath(r.site, `/contacts/${c.id}?erro=codigo`));
  } else if (action === 'erase') {
    if (r.user.role === 'sales') throw new HttpError(403, 'Só Admin, Dono ou Gestor excluem os dados de um contato.');
    if (f.get('confirm') !== 'EXCLUIR') throw new HttpError(400, 'Digite EXCLUIR para confirmar.');
    await eraseContact(r.site, c.id, r.user.email);
    return redirect(r, sitePath(r.site, '/contacts?ok=excluido'));
  } else throw new HttpError(400, 'Ação inválida.');
  redirect(r, sitePath(r.site, `/contacts/${c.id}`));
});

// ---------- colunas ----------
const EVENT_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
route('GET', '/sites/:id/crm/stages', { site: 'edit', module: 'crm' }, async r => {
  const cols = await stages(r.site.id);
  const counts = new Map((await db.all('SELECT stage_id, COUNT(*) n FROM contacts WHERE site=? GROUP BY stage_id', [r.site.id])).map(x => [x.stage_id, x.n]));
  const o = origin(r.req), urls = { leads: `${o}/hooks/${hookToken(r.site, 'leads')}/leads`, metaLeads: `${o}/hooks/${hookToken(r.site, 'meta-leads')}/meta-leads`,
    leadsSheet: `${o}/hooks/${hookToken(r.site, 'leads-sheet')}/leads-sheet` };
  send(r, 200, V.stagesPage(await siteCtx(r, '/crm'), cols, counts, r.q.get('erro'), urls));
});
route('POST', '/sites/:id/crm/stages', { site: 'edit', module: 'crm' }, async r => {
  const f = await form(r.req), action = f.get('action'), cols = await stages(r.site.id), back = e => redirect(r, sitePath(r.site, `/crm/stages${e ? `?erro=${e}` : ''}`));
  if (action === 'save') {
    const stmts = [];
    for (const c of cols) {
      const name = (f.get(`name_${c.id}`) || '').trim().slice(0, 40), ev = (f.get(`event_${c.id}`) || '').trim(), kind = f.get(`kind_${c.id}`);
      const pos = Number(f.get(`pos_${c.id}`));
      if (!name || (ev && !EVENT_RE.test(ev)) || !['open', 'won', 'lost'].includes(kind) || !Number.isInteger(pos)) return back('dados');
      stmts.push(['UPDATE stages SET name=?, event_name=?, kind=?, position=? WHERE id=? AND site=?', [name, ev || null, kind, pos, c.id, r.site.id]]);
    }
    try { await db.batch(stmts); } catch { return back('nome'); } // nome repetido
    return back();
  }
  if (action === 'add') {
    const name = (f.get('name') || '').trim().slice(0, 40);
    if (!name) return back('dados');
    try { await db.run('INSERT INTO stages(site, name, position, kind) VALUES (?,?,?,?)', [r.site.id, name, cols.length, 'open']); } catch { return back('nome'); }
    return back();
  }
  if (action === 'delete') {
    const id = Number(f.get('stage')) || 0;
    if (cols.length <= 2) return back('minimo');
    if ((await db.get('SELECT COUNT(*) n FROM contacts WHERE site=? AND stage_id=?', [r.site.id, id])).n) return back('ocupada');
    await db.run('DELETE FROM stages WHERE id=? AND site=?', [id, r.site.id]);
    return back();
  }
  throw new HttpError(400, 'Ação inválida.');
});

// ---------- Lead Ads da Meta: token da página para buscar os dados do lead ----------
route('POST', '/sites/:id/crm/meta-leads', { site: 'edit', module: 'crm' }, async r => {
  const f = await form(r.req), token = (f.get('page_token') || '').trim(), secret = (f.get('app_secret') || '').trim();
  if (token) await db.run('UPDATE sites SET meta_page_token=? WHERE id=?', [token === '-' ? null : seal(token.slice(0, 500)), r.site.id]); // cifrado como os contatos
  const leads = (f.get('leads_secret') || '').trim();
  if (secret || leads) {
    const cur = secretsOf(r.site);
    for (const [k, v] of [['meta-leads', secret], ['leads', leads]]) if (v === '-') delete cur[k]; else if (v) cur[k] = v.slice(0, 200);
    await db.run('UPDATE sites SET hook_secrets=? WHERE id=?', [JSON.stringify(cur), r.site.id]);
  }
  await loadSites();
  redirect(r, sitePath(r.site, '/crm/stages'));
});

// ---------- entrada de leads (público; token por destino na URL) ----------
const jsonOr = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
const hookLog = (site, platform, order, ok, message, now = Date.now()) => db.batch([
  ['INSERT INTO webhook_log(site, ts, platform, order_id, status, ok, message) VALUES (?,?,?,?,?,?,?)', [site, now, platform, order, '', ok, message]],
  ['DELETE FROM webhook_log WHERE site=? AND id NOT IN (SELECT id FROM webhook_log WHERE site=? ORDER BY id DESC LIMIT 50)', [site, site]]]);
const tooMany = async (site, source) => (await db.get('SELECT COUNT(*) n FROM contacts WHERE site=? AND source=? AND created>?', [site, source, Date.now() - 60e3])).n >= 60;
const hmacOk = (secret, raw, header, prefix = '') => {
  const want = Buffer.from(prefix + createHmac('sha256', secret).update(raw).digest('hex')), got = Buffer.from(String(header || ''));
  return want.length === got.length && timingSafeEqual(want, got);
};
/**
 * Lead que chega de fora: contato no CRM e, se a Meta estiver configurada, um Lead offline (uma vez por contato).
 * Retorna { contact, created } ou null. `quiet`: sem linha no log (o lote da planilha grava uma linha só).
 * `leadAt`: quando o lead nasceu (planilha). O Lead sai com essa data; com mais de 7 dias não sai (a Conversions API recusa
 * e a Meta já contou o lead no formulário), mas o contato entra no CRM e as etapas seguintes saem normalmente.
 */
const LEAD_MAX_AGE = 7 * 864e5 - 36e5; // 7 dias menos 1 h de folga para a fila
async function inboundLead(site, d, platform, now = Date.now(), quiet = false, leadAt = now) {
  const { contact, created } = await upsertContact(site, d, now);
  if (!contact) return null;
  if (created && metaReady(site) && now - leadAt <= LEAD_MAX_AGE) {
    const ev = metaCrmEvent(site, contact, { id: 'lead', event_name: 'Lead' }, Math.min(leadAt, now));
    if (ev) await enqueue(site.id, 'meta', ev.event_id, 'Lead', ev, now);
  }
  if (!quiet) await hookLog(site.id, platform, `lead-${contact.id}`, 1, created ? 'Novo lead no CRM' : 'Lead já existia: dados completados', now);
  return { contact, created };
}
// IDs da Meta: só dígitos. Na planilha do Lead Ads vêm com prefixo (l:lead, c:campanha, as:conjunto, ag:anúncio).
const metaId = v => /^(?:[a-z]{1,2}:)?(\d{1,30})$/i.exec(String(v ?? '').trim())?.[1] || '';
// Número JSON acima de 2^53 já chegou arredondado: melhor sem lead_id do que com o ID de outra pessoa.
const leadIdOf = v => { if (typeof v === 'number' && !Number.isSafeInteger(v)) return null; const id = metaId(v); return id.length >= 5 ? id : null; };
/** `stage`/`status` com o nome de uma coluna: move o contato (a coluna com evento avisa a Meta). 'moved', 'same', 'unknown' ou null sem status. */
async function toStage(site, cols, contact, name, by, now = Date.now()) {
  if (!String(name ?? '').trim()) return null;
  const st = stageByName(cols, name);
  if (!st) return 'unknown';
  return await moveContact(site, contact, st.id, { by, now }) ? 'moved' : 'same';
}

// Formato próprio: { name, email, phone, rid, value, utm_source, utm_campaign, utm_medium, utm_content } (Elementor, RD, n8n, Make).
// Com `stage` (ou `status`) = nome da coluna, move o contato achado por `lead_id`, e-mail ou telefone: serve para o aviso de troca de etapa de qualquer CRM.
route('POST', '/hooks/:token/leads', { auth: false }, async r => {
  const site = siteByHook(r.params.token, 'leads');
  const raw = await readBody(r.req, 64 * 1024);
  if (!site || !piiReady()) return r.res.writeHead(404, { 'content-type': 'application/json' }).end('{"ok":false}');
  const secret = secretsOf(site).leads; // com segredo: cabeçalho X-Rastro-Signature = sha256=HMAC-SHA256 do corpo
  if (secret && !hmacOk(secret, raw, r.req.headers['x-rastro-signature'], 'sha256=')) return r.res.writeHead(401, { 'content-type': 'application/json' }).end('{"ok":false}');
  if (await tooMany(site.id, 'webhook')) return r.res.writeHead(429, { 'content-type': 'application/json' }).end('{"ok":false}');
  const b = jsonOr(raw, null) || Object.fromEntries(new URLSearchParams(raw));
  const lead = await inboundLead(site, { name: b.name || b.nome, email: b.email, phone: b.phone || b.telefone || b.whatsapp, rid: /^[\w-]{22}$/.test(b.rid || '') ? b.rid : null,
    lead_id: leadIdOf(b.lead_id), value: b.value, source: 'webhook', utm: { source: b.utm_source, campaign: b.utm_campaign },
    campaign_key: adKey(b.utm_campaign), adset_key: adKey(b.utm_medium), ad_key: adKey(b.utm_content) }, 'leads');
  const stage = b.stage ?? b.status;
  const moved = lead && String(stage ?? '').trim() ? await toStage(site, await stages(site.id), lead.contact, stage, 'webhook de leads') : null;
  r.res.writeHead(lead ? 200 : 400, { 'content-type': 'application/json' })
    .end(JSON.stringify({ ok: !!lead, ...(moved && { moved: moved === 'moved' }), ...(moved === 'unknown' && { unknown_stage: String(b.stage ?? b.status).slice(0, 40) }) }));
});

// Lead Ads pela planilha (grátis, sem app da Meta): a integração nativa da Meta grava cada lead numa planilha Google e o
// Apps Script de CRM > Colunas e entradas manda as linhas novas ou alteradas: { rows: [{ id, campaign_id, ..., status }] }, até 200.
// `status` com o nome de uma coluna move o contato. Reenviar a mesma linha não duplica contato nem evento.
const keyOf = k => String(k).trim().toLowerCase().replace(/[\s-]+/g, '_');
// Colunas da Meta que não são pergunta do formulário; o resto vira resposta na ficha do contato.
const SHEET_FIELDS = new Set(['id', 'lead_id', 'created_time', 'ad_id', 'ad_name', 'adset_id', 'adset_name', 'campaign_id', 'campaign_name', 'form_id', 'form_name', 'is_organic', 'platform',
  'full_name', 'nome_completo', 'nome', 'name', 'first_name', 'last_name', 'email', 'e_mail', 'phone_number', 'telefone', 'phone', 'whatsapp', 'status', 'lead_status', 'inbox_url']);
const answersOf = v => Object.entries(v).filter(([k, x]) => x && !SHEET_FIELDS.has(k)).slice(0, 40).map(([k, x]) => [k.slice(0, 160), x.slice(0, 500)]);
// created_time da Meta. Sem a coluna, vale agora; data ilegível conta como antiga (melhor não mandar Lead do que mandar com a data errada).
const leadTime = (v, now) => { if (!v) return now; const t = Date.parse(v); return Number.isFinite(t) ? Math.min(t, now) : 0; };
route('POST', '/hooks/:token/leads-sheet', { auth: false }, async r => {
  const site = siteByHook(r.params.token, 'leads-sheet'), raw = await readBody(r.req, 256 * 1024);
  const reply = (status, body) => r.res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  if (!site || !piiReady()) return reply(404, { ok: false });
  // Cada lote grava uma linha no webhook_log: 10 lotes por minuto bastam para o gatilho de 5 min do Apps Script.
  if ((await db.get("SELECT COUNT(*) n FROM webhook_log WHERE site=? AND platform='leads-sheet' AND ts>?", [site.id, Date.now() - 60e3])).n >= 10) return reply(429, { ok: false });
  const rows = jsonOr(raw, {})?.rows;
  if (!Array.isArray(rows) || rows.length > 200) return reply(400, { ok: false, error: 'Envie { rows: [...] } com até 200 linhas' });
  if (await tooMany(site.id, 'planilha')) return reply(429, { ok: false });
  const now = Date.now(), cols = await stages(site.id), out = { ok: true, created: 0, updated: 0, moved: 0, unknown_status: [] };
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const v = Object.fromEntries(Object.entries(row).map(([k, x]) => [keyOf(k), String(x ?? '').trim()]));
    const pick = (...names) => names.map(n => (Object.hasOwn(v, n) ? v[n] : '')).find(Boolean) || '';
    const lead = await inboundLead(site, { lead_id: leadIdOf(pick('id', 'lead_id')), name: pick('full_name', 'nome_completo', 'nome', 'name', 'first_name'),
      email: pick('email', 'e_mail'), phone: pick('phone_number', 'telefone', 'phone', 'whatsapp'), source: 'planilha', utm: { source: 'facebook', campaign: pick('campaign_name').slice(0, 200) },
      campaign_key: metaId(pick('campaign_id')), adset_key: metaId(pick('adset_id')), ad_key: metaId(pick('ad_id')) }, 'leads-sheet', now, true, leadTime(pick('created_time'), now));
    if (!lead) continue;
    out[lead.created ? 'created' : 'updated']++;
    const answers = answersOf(v); // dado pessoal: só cifrado, nunca em log
    if (answers.length) await db.run('UPDATE contacts SET answers_enc=? WHERE id=?', [seal(JSON.stringify(answers)), lead.contact.id]);
    const status = pick('status', 'lead_status'), st = await toStage(site, cols, lead.contact, status, 'planilha', now);
    if (st === 'moved') out.moved++;
    else if (st === 'unknown' && out.unknown_status.length < 20 && !out.unknown_status.includes(status.slice(0, 40))) out.unknown_status.push(status.slice(0, 40));
  }
  await hookLog(site.id, 'leads-sheet', 'planilha', 1, `Planilha: ${out.created} novos, ${out.updated} já existiam, ${out.moved} movidos${out.unknown_status.length ? `, ${out.unknown_status.length} status sem coluna` : ''}`, now);
  reply(200, out);
});

// Lead Ads da Meta: verificação da assinatura do webhook (GET) e aviso de lead novo (POST, busca os dados na Graph API).
route('GET', '/hooks/:token/meta-leads', { auth: false }, async r => {
  const site = siteByHook(r.params.token, 'meta-leads');
  const ok = site && r.q.get('hub.mode') === 'subscribe' && r.q.get('hub.verify_token') === r.params.token;
  r.res.writeHead(ok ? 200 : 403, { 'content-type': 'text/plain' }).end(ok ? String(r.q.get('hub.challenge') || '').slice(0, 200) : 'forbidden');
});
route('POST', '/hooks/:token/meta-leads', { auth: false }, async r => {
  const site = siteByHook(r.params.token, 'meta-leads'), raw = await readBody(r.req, 256 * 1024);
  if (!site || !piiReady()) return r.res.writeHead(404).end();
  const secret = secretsOf(site)['meta-leads'], pageToken = open(site.meta_page_token);
  // Sem a chave do app, ninguém prova que o aviso veio da Meta: o Lead Ads só funciona com ela configurada.
  if (!secret || !hmacOk(secret, raw, r.req.headers['x-hub-signature-256'], 'sha256=')) return r.res.writeHead(401).end();
  const changes = (jsonOr(raw, {}).entry || []).flatMap(e => e.changes || []).filter(c => c.field === 'leadgen').slice(0, 10);
  await Promise.all(changes.map(async ({ value: v }) => {
    if (!pageToken || !/^\d{5,30}$/.test(String(v?.leadgen_id || ''))) return;
    try {
      const res = await fetch(`https://graph.facebook.com/${env.META_API_VERSION || 'v23.0'}/${v.leadgen_id}?fields=field_data,created_time,ad_id,adset_id,campaign_id,campaign_name`,
        { headers: { authorization: `Bearer ${pageToken}` }, signal: AbortSignal.timeout(10e3) });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error?.message || `HTTP ${res.status}`);
      const field = (...names) => (j.field_data || []).find(x => names.includes(String(x.name).toLowerCase()))?.values?.[0];
      await inboundLead(site, { lead_id: v.leadgen_id, name: field('full_name', 'nome_completo', 'first_name', 'nome'), email: field('email', 'e-mail'),
        phone: field('phone_number', 'telefone', 'whatsapp'), source: 'meta_lead', utm: { source: 'facebook', campaign: j.campaign_name || '' },
        campaign_key: String(j.campaign_id || v.campaign_id || ''), adset_key: String(j.adset_id || v.adgroup_id || ''), ad_key: String(j.ad_id || v.ad_id || '') }, 'meta-leads');
    } catch (e) { await hookLog(site.id, 'meta-leads', String(v.leadgen_id), 0, `Lead Ads: ${String(e.message).slice(0, 200)}`); }
  }));
  r.res.writeHead(200).end('ok');
});
