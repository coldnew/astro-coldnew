/** Rebuild a static reading subset. Never persist executable preview markup. */
const tags = new Set(
  'p div span section article h1 h2 h3 h4 h5 h6 blockquote pre code strong b em i u s del ul ol li table thead tbody tfoot tr th td br hr details summary figure figcaption img video audio source a sup sub mark'.split(
    ' '
  )
);
export function offlineAssetUrl(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    if (
      url.origin !== origin ||
      url.pathname !== '/api/workspace/assets' ||
      !url.searchParams.get('path')
    )
      return undefined;
    url.hash = '';
    return url.pathname + url.search;
  } catch {
    return undefined;
  }
}
export function prepareOfflineDocument(
  html: string | null,
  markdown: string,
  origin: string
) {
  const template = document.createElement('template');
  template.innerHTML = html ?? '';
  const root = document.createElement('div');
  const urls = new Set<string>();
  let omitted = 0;
  const copy = (node: Node, target: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent ?? ''));
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.localName;
    if (
      [
        'script',
        'style',
        'iframe',
        'object',
        'embed',
        'form',
        'input',
        'button',
        'svg',
        'math',
        'link',
        'meta',
        'base',
      ].includes(tag)
    ) {
      omitted++;
      return;
    }
    const next = tags.has(tag)
      ? document.createElement(tag)
      : document.createElement('div');
    for (const attr of ['alt', 'title', 'colspan', 'rowspan']) {
      const value = node.getAttribute(attr);
      if (value) next.setAttribute(attr, value);
    }
    for (const attr of tag === 'a' ? ['href'] : ['src', 'poster']) {
      const value = node.getAttribute(attr);
      if (!value) continue;
      const url = offlineAssetUrl(value, origin);
      if (url) {
        urls.add(url);
        next.setAttribute(`data-offline-${attr}`, url);
      } else {
        omitted++;
        if (tag === 'img')
          next.setAttribute(
            'alt',
            `${node.getAttribute('alt') ?? ''}（線上圖片未下載）`
          );
      }
    }
    if (tag === 'video' || tag === 'audio') next.setAttribute('controls', '');
    for (const child of node.childNodes) copy(child, next);
    target.appendChild(next);
  };
  const article = template.content.querySelector('article');
  if (article) for (const child of article.childNodes) copy(child, root);
  else {
    const pre = document.createElement('pre');
    pre.textContent = markdown;
    root.append(pre);
    omitted++;
  }
  return { html: root.innerHTML, urls: [...urls], omitted };
}
export function offlineFrame(html: string, assets: Map<string, string>) {
  // Stored data is treated as untrusted again at read time.
  const template = document.createElement('template');
  // Restore only valid local references, then sanitize the stored markup again.
  const original = document.createElement('template');
  original.innerHTML = html;
  const originalNodes = original.content.querySelectorAll(
    '[data-offline-src],[data-offline-poster],[data-offline-href]'
  );
  // Re-sanitize using ordinary src/href so stored marker attributes cannot carry code.
  for (const node of originalNodes) {
    for (const attr of ['src', 'poster', 'href']) {
      const value = node.getAttribute(`data-offline-${attr}`);
      if (value && offlineAssetUrl(value, location.origin))
        node.setAttribute(attr, value);
    }
  }
  const rebuilt = prepareOfflineDocument(
    `<article>${original.innerHTML}</article>`,
    '',
    location.origin
  );
  template.innerHTML = rebuilt.html;
  for (const node of template.content.querySelectorAll(
    '[data-offline-src],[data-offline-poster]'
  )) {
    for (const attr of ['src', 'poster']) {
      const url = node.getAttribute(`data-offline-${attr}`);
      const objectUrl = url ? assets.get(url) : undefined;
      if (objectUrl) node.setAttribute(attr, objectUrl);
      node.removeAttribute(`data-offline-${attr}`);
    }
  }
  // Links are text in the reading frame; attachments have explicit download links outside it.
  for (const node of template.content.querySelectorAll('[data-offline-href]'))
    node.removeAttribute('data-offline-href');
  return `<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob:; media-src blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>:root{color-scheme:light dark;font:16px/1.7 system-ui}body{padding:16px;overflow-wrap:anywhere}img,video{max-width:100%;height:auto}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid #8886;padding:6px}</style></head><body>${template.innerHTML}</body></html>`;
}
