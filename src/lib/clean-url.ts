/**
 * Removes tracking from a link (utm_*, fbclid, X's ?s=20&t=…, YouTube's
 * ?si=…) and keeps everything that picks the page: the path, the other
 * query parameters in their order and encoding, and the #fragment.
 * Anything that is not an http(s) URL, or has nothing to remove, comes
 * back exactly as given.
 */

/** Tracking on any site. */
const TRACKING = new Set([
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'twclid',
  'ttclid',
  'li_fat_id',
  'igshid',
  'igsh',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'oly_anon_id',
  'oly_enc_id',
  'vero_id',
  'wickedid',
  'ref_src',
  'ref_url',
  'spm_id_from',
  'vd_source',
  'share_source',
  'share_medium',
  'share_plat',
  'share_session_id',
  'share_tag',
  'share_from',
  'share_id',
]);
const TRACKING_PREFIXES = ['utm_', 'pk_', 'mtm_', 'hsa_', 'pd_rd_', 'pf_rd_'];

/** Tracking only on these sites, where the same name means nothing else. */
const SITE_TRACKING: [RegExp, string[]][] = [
  [/(^|\.)(x|twitter)\.com$/, ['s', 't', 'src', 'cn', 'refsrc']],
  [
    /(^|\.)(youtube\.com|youtu\.be)$/,
    ['si', 'pp', 'feature', 'ab_channel', 'embeds_referring_euri'],
  ],
  [/(^|\.)spotify\.com$/, ['si', 'nd', 'dl_branch']],
  [/(^|\.)instagram\.com$/, ['img_index', 'utm_source']],
  [/(^|\.)threads\.(net|com)$/, ['xmt', 'slof']],
  [/(^|\.)facebook\.com$/, ['mibextid', 'rdid', 'sfnsn']],
  [/(^|\.)tiktok\.com$/, ['is_from_webapp', 'sender_device', '_r', '_t']],
  [/(^|\.)reddit\.com$/, ['rdt', 'share_id']],
  [/(^|\.)linkedin\.com$/, ['trk', 'trackingId', 'lipi', 'midToken', 'midSig']],
  [/(^|\.)medium\.com$/, ['source']],
  [/(^|\.)bilibili\.com$/, ['from_spmid', 'unique_k', 'timestamp']],
  [/(^|\.)amazon\.[a-z.]+$/, ['ref_', 'content-id', 'psc']],
];

function isTracking(name: string, host: string) {
  if (TRACKING.has(name)) return true;
  if (TRACKING_PREFIXES.some((prefix) => name.startsWith(prefix))) return true;
  return SITE_TRACKING.some(
    ([site, names]) => site.test(host) && names.includes(name)
  );
}

export function cleanUrl(value: string): string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return value;
  const queryAt = value.indexOf('?');
  if (queryAt < 0) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  const host = url.hostname.toLowerCase();
  const hashAt = value.indexOf('#', queryAt);
  const query = value.slice(queryAt + 1, hashAt < 0 ? undefined : hashAt);
  const kept = query.split('&').filter((part) => {
    if (!part) return false;
    const raw = part.split('=')[0].replace(/\+/g, ' ');
    let name = raw;
    try {
      name = decodeURIComponent(raw);
    } catch {
      /* A malformed name is kept as written. */
    }
    // HTML-escaped separators (&amp;) from embeds count as plain ones.
    return !isTracking(name.replace(/^amp;/, ''), host);
  });
  const rest = kept.map((part) =>
    part.startsWith('amp;') ? part.slice(4) : part
  );
  if (rest.join('&') === query) return value;
  return (
    value.slice(0, queryAt) +
    (rest.length ? `?${rest.join('&')}` : '') +
    (hashAt < 0 ? '' : value.slice(hashAt))
  );
}

/** Cleans every http(s) address written in a piece of text. */
export function cleanUrlsInText(text: string): string {
  if (!text.includes('http')) return text;
  // Chinese punctuation and full-width spaces end an address.
  return text.replace(
    /https?:\/\/[^\s<>"'`。，、；：！？（）「」『』《》【】\u3000]+/gi,
    (match) => {
      // Sentence punctuation after a bare address is not part of it.
      const trail = /[.,;:!?)\]}。，、；：！？）」』]+$/.exec(match)?.[0] ?? '';
      const address = trail ? match.slice(0, -trail.length) : match;
      return cleanUrl(address) + trail;
    }
  );
}
