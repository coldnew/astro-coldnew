/** Preserve web links when rich text is pasted into the plain annotation draft. */
export function annotationPasteWithLinks(plain: string, html: string) {
  if (!plain || !html.includes('<a')) return null;
  const document = new DOMParser().parseFromString(html, 'text/html');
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
