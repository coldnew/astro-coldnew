type LinkedCopy = { plain: string; html: string; copiedAt: number };
let recentLinkedCopy: LinkedCopy | undefined;

/** Browsers may keep plain text but drop HTML when copying from the editor. */
export function rememberLinkedCopy(plain: string, html: string) {
  recentLinkedCopy = { plain, html, copiedAt: Date.now() };
}

/** Preserve web links when rich text is pasted into the plain annotation draft. */
export function annotationPasteWithLinks(plain: string, html: string) {
  if (!plain) return null;
  const source = html.includes('<a')
    ? html
    : recentLinkedCopy?.plain === plain &&
        Date.now() - recentLinkedCopy.copiedAt < 60_000
      ? recentLinkedCopy.html
      : '';
  if (!source) return null;
  const document = new DOMParser().parseFromString(source, 'text/html');
  let cursor = 0;
  let result = '';
  let linked = false;
  for (const anchor of document.querySelectorAll('a[href]')) {
    const label = anchor.textContent?.trim() ?? '';
    const raw = anchor.getAttribute('href') ?? '';
    if (
      !label ||
      label.includes('[') ||
      label.includes(']') ||
      label.includes('\n')
    )
      continue;
    let href: string;
    try {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname)
        continue;
      href = url.href.replaceAll(')', '%29');
    } catch {
      continue;
    }
    const index = plain.indexOf(label, cursor);
    if (index < 0) continue;
    result += `${plain.slice(cursor, index)}[${label}](${href})`;
    cursor = index + label.length;
    linked = true;
  }
  return linked ? result + plain.slice(cursor) : null;
}
