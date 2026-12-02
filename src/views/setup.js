// Assistente de primeiro uso: 5 passos obrigatórios, cada um conferido pelos dados do site (src/routes/setup.js),
// mais o domínio próprio (t.) como melhoria opcional no fim.
import { html, raw, layout, pageHead, notice, icon } from './ui.js';
import { PLATFORMS } from '../sales/webhooks.js';
import { HOOK_GUIDE, GUIDE_KEYS } from '../sales/guide.js';

const STATUS = { dns: 'Aguardando o CNAME no seu DNS', ssl: 'DNS ok, emitindo o certificado SSL', active: 'Ativo', error: 'Erro', manual: 'Cadastrado (configuração manual)' };
const when = (ctx, ts) => ts ? new Date(ts).toLocaleString('pt-BR', { timeZone: ctx.site.timezone, dateStyle: 'short', timeStyle: 'short' }) : '';

function step(n, title, ok, body, { open = false, optional = false } = {}) {
  return html`<details class="card step${ok ? ' ok' : ''}"${open ? raw(' open') : ''}><summary><span class="num" aria-hidden="true">${ok ? icon('check', 16) : n}</span><span class="st"><b>${title}</b><small>${ok ? 'Pronto' : optional ? 'Opcional, quando quiser' : 'Pendente'}</small></span></summary><div class="body">${body}</div></details>`;
}

// Assistente do webhook: escolhe a plataforma, mostra a URL, onde colar, que eventos marcar e se já chegou algo dela.
function hookWizard(ctx, d, base) {
  const k = d.platform, h = k && d.hooks[k], g = k && HOOK_GUIDE[k];
  return html`<nav class="seg" aria-label="Plataforma de venda" style="flex-wrap:wrap">${GUIDE_KEYS.map(p => html`<a href="${base}/setup?p=${p}#venda"${p === k ? raw(' aria-current="true" class="on"') : ''}>${PLATFORMS[p]}</a>`)}</nav>
${k ? html`<ol class="hook-steps">
<li>Copie a URL do Sinqfy para a ${PLATFORMS[k]}:<pre class="code"><code>${d.hookUrl}</code></pre></li>
<li>Cadastre em <b>${g.where}</b>.</li>
<li>Marque os eventos: ${g.events}.</li>
${g.secret ? html`<li>Recomendado: copie o segredo (<b>${g.secret}</b>) e salve em <a href="${base}/integrations#plataformas">Integrações → Segredos de assinatura</a>. Assim ninguém inventa venda.</li>` : ''}
<li>Faça um pedido de teste (ou use o botão de teste da plataforma) e clique em <b>Conferir</b>.</li></ol>
${h ? h.ok ? html`<p class="okline">${icon('check', 16)}<span>Webhook da ${PLATFORMS[k]} recebido em ${when(ctx, h.ts)}: ${h.message}.</span></p>`
  : notice(`Chegou um webhook da ${PLATFORMS[k]} em ${when(ctx, h.ts)}, mas deu erro: ${h.message}. Erro 401: o segredo salvo não confere com o da plataforma.`, true)
  : html`<p class="muted">Ainda não chegou nenhum webhook da ${PLATFORMS[k]}.</p>`}
<a class="btn" href="${base}/setup?p=${k}#venda">${icon('refresh-cw', 16)} Conferir</a>`
  : html`<p class="muted">Escolha a plataforma onde você vende. Outra plataforma, planilha ou webhook personalizado: <a href="${base}/integrations">Integrações</a>.</p>`}`;
}

// Detector de anúncio sem UTM (somente leitura): lista os ativos cuja UTM não deixa a venda chegar ao anúncio.
function utmCard(d, base) {
  if (!d.account) return html`<p class="muted">Conecte a conta de anúncios em <a href="${base}/integrations">Integrações → Meta Ads</a> para o Sinqfy conferir sozinho quais anúncios estão sem UTM.</p>`;
  const u = d.utm;
  if (!u.checked) return html`<p class="muted">${u.active ? 'Os parâmetros de URL dos anúncios ainda não foram lidos: aparecem depois da próxima sincronização com a Meta.' : 'Nenhum anúncio ativo na conta conectada.'}</p>`;
  return u.bad.length ? html`${notice(`${u.bad.length} de ${u.checked} anúncios ativos estão sem a UTM certa: as vendas deles não chegam ao anúncio.`, true)}
<div class="tw"><table class="data txt"><thead><tr><th>Anúncio</th><th>Campanha</th><th>Problema</th></tr></thead><tbody>${u.bad.slice(0, 50).map(a => html`<tr><td>${a.name || a.id}</td><td>${a.campaign_name || '-'}</td><td>${a.problem}</td></tr>`)}</tbody></table></div>
${u.bad.length > 50 ? html`<p class="muted">Mostrando 50 de ${u.bad.length}.</p>` : ''}
<p class="muted">No Gerenciador de Anúncios, selecione esses anúncios, edite em massa e cole em <b>Rastreamento → Parâmetros de URL</b>:</p><pre class="code"><code>${d.utmText}</code></pre>
<p class="muted">O Sinqfy só lê os anúncios; quem altera é você. Link com a UTM escrita no próprio endereço do site não é conferido aqui.</p>`
    : html`<p class="okline">${icon('check', 16)}<span>Os ${u.checked} anúncios ativos lidos têm a UTM certa.</span></p>`;
}

export function setupPage(ctx, d) {
  const s = ctx.site, base = `/sites/${encodeURIComponent(s.id)}`, st = d.steps;
  const order = ['project', 'script', 'meta', 'checkout', 'final'], next = order.find(k => !st[k]);
  const pct = Math.round(d.done / d.total * 100);
  // Exemplo com o domínio do próprio site (Configurações), para a pessoa ver o formato certo já com o domínio dela.
  const hostExample = `t.${String(s.domains || '').split(',')[0].trim().replace(/^www\./, '') || 'seudominio.com.br'}`;
  const snippet = `<script defer data-site="${s.id}" src="${d.edgeUrl}/s.js"></script>`;
  const back = html`<input type="hidden" name="back" value="setup">`;

  return layout(ctx, `Primeiros passos · ${s.name}`, html`
${pageHead(`${s.name} · Primeiros passos`, raw(`Deixe o rastreamento <em>pronto</em> em ${d.total} passos`), d.done === d.total ? 'Tudo certo: o site está rastreando e enviando para a Meta.' : `${d.done} de ${d.total} passos prontos. Esta tela confere sozinha a cada 30 segundos.`)}
${notice(d.msg)}${notice(d.err, true)}${ctx.q.get('meta') === 'erro' ? notice('A Meta recusou o pixel ou o token. Confira se o token é da Conversions API deste pixel.', true) : ''}
<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${d.total}" aria-valuenow="${d.done}" aria-label="Passos prontos"><i style="width:${pct}%"></i></div>
<div class="steps-list">
${step(1, 'Projeto', st.project, html`<p>Nome <b>${s.name}</b>, fuso ${s.timezone}, moeda ${s.currency}.</p><a class="btn" href="${base}/settings">Alterar em Configurações</a>`, { open: next === 'project' })}

${step(2, 'Script no site', st.script, html`
<p class="muted">Cole no <code>&lt;head&gt;</code> de todas as páginas (WordPress: plugin de cabeçalho ou o tema; Elementor: Código personalizado; Google Tag Manager: tag HTML personalizada em todas as páginas).</p>
<pre class="code"><code>${snippet}</code></pre>
${d.first ? html`<p class="okline">${icon('check', 16)}<span>Primeiro evento recebido em ${when(ctx, d.first.ts)}${d.first.host ? ` de ${d.first.host}` : ''}.</span></p>` : html`<p class="muted">Depois de colar, abra o site numa aba: o passo fica pronto sozinho.</p>`}`, { open: next === 'script' })}

${step(3, 'Meta: pixel e Conversions API', st.meta, html`
<p class="muted">No Gerenciador de Eventos da Meta: escolha o pixel (conjunto de dados), copie o ID e, em Configurações, Conversions API, gere um token de acesso.</p>
<form method="post" action="${base}/integrations" class="stack">${back}<input type="hidden" name="action" value="capi">
<div class="fields"><label class="f">ID do pixel<input name="pixel" value="${s.meta_pixel || ''}" pattern="[0-9]{5,25}" required></label>
<label class="f">Token da Conversions API<input name="capi_token" type="password" autocomplete="off" placeholder="${s.meta_capi_token ? '•••••• (mantido)' : ''}"></label></div>
<div class="row"><button${next === 'meta' && !(s.meta_pixel && s.meta_capi_token) ? raw(' class="primary"') : ''}>Salvar</button>${s.meta_pixel && s.meta_capi_token ? html`<button form="meta-test"${next === 'meta' ? raw(' class="primary"') : ''}>Testar conexão</button>` : ''}</div></form>
<form method="post" action="${base}/integrations" id="meta-test" hidden>${back}<input type="hidden" name="action" value="meta_test"></form>
${st.meta ? html`<p class="okline">${icon('check', 16)}<span>Pixel ${s.meta_pixel_name ? html`<b>${s.meta_pixel_name}</b> ` : ''}conectado (conferido em ${when(ctx, s.meta_checked)}).</span></p>` : ''}`, { open: next === 'meta' })}

<div id="venda"></div>${step(4, 'Plataforma de venda', st.checkout, html`
${hookWizard(ctx, d, base)}
${d.sale ? html`<p class="okline">${icon('check', 16)}<span>Última venda recebida em ${when(ctx, d.sale.ts)}: ${d.sale.message}.</span></p>` : d.platform ? '' : html`<p class="muted">Faça um pedido de teste (ou use o botão de teste da plataforma): o passo fica pronto quando a venda chegar.</p>`}`, { open: next === 'checkout' || !!d.platform })}

${step(5, 'Teste final', st.final, html`
<p class="muted">Pronto quando o site mandou eventos${st.domain ? ' de um visitante com cookie do seu domínio' : ''} e a Meta confirmou o recebimento de pelo menos um envio do servidor.</p>
<ul class="setup-checks">${st.domain ? html`<li class="${d.cookie ? 'ok' : ''}">${d.cookie ? icon('check', 16) : icon('x', 16)}<span>Visitante com cookie <code>_rid</code>${d.cookie ? ` (último em ${when(ctx, d.cookie.ts)})` : ': abra o site numa aba anônima'}</span></li>`
  : html`<li class="${d.first ? 'ok' : ''}">${d.first ? icon('check', 16) : icon('x', 16)}<span>Eventos do site${d.first ? ' recebidos' : ': precisa do passo 2'}</span></li>`}
<li class="${d.sent.n ? 'ok' : ''}">${d.sent.n ? icon('check', 16) : icon('x', 16)}<span>Envios aceitos pela Meta nos últimos 7 dias: ${d.sent.n}</span></li></ul>
<a class="btn" href="${base}/events">Ver eventos ao vivo</a>`, { open: next === 'final' })}
</div>
<h2 style="margin-top:24px">Para medir melhor</h2>
<div class="steps-list">
<section class="card step"><div class="body"><h3 style="margin-top:0">UTM nos anúncios</h3>${utmCard(d, base)}</div></section>
${step('+', 'Domínio próprio (opcional)', st.domain, html`
<p class="muted">Não precisa para começar: sem ele o script vem do painel, o visitante é contado por um código diário e a venda casa com o anúncio pela UTM. Quando quiser mais precisão, crie um subdomínio <code>t.</code> do seu site apontado para o Sinqfy: os cookies passam a ser do seu domínio, duram 400 dias (inclusive no Safari) e a venda casa pelo clique.</p>
${s.edge_host ? html`<p><b>${s.edge_host}</b> · <span class="tag ${s.edge_status === 'active' ? 'ok' : s.edge_status === 'error' ? 'bad' : 'warn'}">${STATUS[s.edge_status] || s.edge_status}</span></p>
${s.edge_error ? notice(`Cloudflare: ${s.edge_error}`, true) : ''}
${s.edge_status !== 'active' ? html`<p>No painel do seu domínio (Registro.br, Hostinger, Cloudflare, GoDaddy), crie este registro:</p>
<div class="tw"><table class="data txt"><thead><tr><th>Tipo</th><th>Nome</th><th>Destino</th></tr></thead><tbody><tr><td>CNAME</td><td><code>t</code></td><td><code>${d.target}</code></td></tr></tbody></table></div>
<p class="muted">A propagação leva de minutos a algumas horas.${d.cf ? '' : ' A integração automática com a Cloudflare não está configurada nesta instalação: o suporte do Sinqfy ativa o domínio para você.'}</p>` : ''}
<div class="row"><form method="post" action="${base}/setup"><input type="hidden" name="action" value="domain_check"><button>${icon('refresh-cw', 16)} Verificar agora</button></form>
<form method="post" action="${base}/setup"><input type="hidden" name="action" value="domain_remove"><button class="link danger">Trocar domínio</button></form></div>`
    : html`<form method="post" action="${base}/setup" class="row"><input type="hidden" name="action" value="domain_add">
<label class="f" style="flex:1">Subdomínio<span>O domínio do seu site com <code>t.</code> na frente, ex.: <code>${hostExample}</code>. Se digitar só o domínio, o <code>t.</code> entra sozinho.</span><input name="host" required placeholder="${hostExample}" title="Exemplo: ${hostExample}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button style="align-self:end">Cadastrar</button></form>`}`, { open: !!s.edge_host && !st.domain, optional: true })}
</div>
<script nonce="${ctx.nonce}">(function(){var dirty=false;document.addEventListener('input',function(){dirty=true});setInterval(function(){if(dirty||document.hidden||document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;location.reload()},30000)})()</script>`);
}
