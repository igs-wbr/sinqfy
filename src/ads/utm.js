// Detector de anúncio sem UTM: lê os Parâmetros de URL do criativo (creative.url_tags, gravados por syncMeta) e aponta
// os anúncios ativos em que a venda não conseguiria chegar ao anúncio. Só leitura: o texto é colado pela pessoa na Meta (ADR 0004).
import { db } from '../db.js';

/** Texto recomendado para Rastreamento → Parâmetros de URL (o mesmo do guia do iniciante). */
export const UTM_TEXT = 'utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}';

// A venda chega ao anúncio pela chave de utm_content: o id depois do último "|", ou o valor inteiro (src/sales/stats.js, keyOf).
const keyOk = (v, macro, id) => { const k = String(v || '').split('::')[0].trim(), last = k.includes('|') ? k.slice(k.lastIndexOf('|') + 1).trim() : k; return last === macro || (!!id && last === id); };

/**
 * Motivo para o anúncio não casar com a venda, ou null se os parâmetros servem.
 * `tags`: creative.url_tags (null = ainda não lido, sem conclusão). `ad`: { id, campaign } com os ids reais, aceitos no lugar das macros.
 */
export function utmProblem(tags, ad = {}) {
  if (tags == null) return null;
  if (!String(tags).trim()) return 'sem parâmetros de URL';
  const q = new URLSearchParams(String(tags).replace(/^\?/, ''));
  if (!q.get('utm_content')) return 'sem utm_content';
  if (!keyOk(q.get('utm_content'), '{{ad.id}}', ad.id)) return 'utm_content sem o id do anúncio';
  if (!q.get('utm_campaign')) return 'sem utm_campaign';
  if (!keyOk(q.get('utm_campaign'), '{{campaign.id}}', ad.campaign)) return 'utm_campaign sem o id da campanha';
  return null;
}

/** Anúncios ativos do site (ou dos sites do cliente) com problema na UTM. `checked` = quantos ativos já têm os parâmetros lidos. */
export async function untaggedAds(siteIds) {
  const rows = await db.all(`SELECT a.id, a.name, a.url_tags, c.id campaign, c.name campaign_name FROM ad_entities a
    LEFT JOIN ad_entities s ON s.site=a.site AND s.platform='meta' AND s.level='adset' AND s.id=a.parent
    LEFT JOIN ad_entities c ON c.site=a.site AND c.platform='meta' AND c.level='campaign' AND c.id=s.parent
    WHERE a.site = ANY(?::text[]) AND a.platform='meta' AND a.level='ad' AND a.status='ACTIVE' ORDER BY lower(a.name), a.id`, [siteIds]);
  const checked = rows.filter(r => r.url_tags != null);
  return { active: rows.length, checked: checked.length, bad: checked.map(r => ({ ...r, problem: utmProblem(r.url_tags, r) })).filter(r => r.problem) };
}
