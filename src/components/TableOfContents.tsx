export type TocItem = { depth: number; text: string; slug: string };

/** Parses the build-time `items` prop; bad data shows an empty list, never throws. */
export function tocItems(value: unknown): TocItem[] {
  let list: unknown = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(list)
    ? list.filter(
        (item): item is TocItem =>
          item &&
          typeof item.depth === 'number' &&
          typeof item.text === 'string' &&
          typeof item.slug === 'string'
      )
    : [];
}

/**
 * `<TableOfContents />`: links to the page's headings. On the Blog the
 * headings are filled in at build time; the editor passes its own list and
 * an `onSelect` to scroll instead of navigating.
 */
export function TableOfContents({
  title = '目錄',
  depth = '3',
  items,
  onSelect,
}: {
  title?: string;
  depth?: string | number;
  items?: unknown;
  onSelect?: (item: TocItem, index: number) => void;
}) {
  const deepest = Math.min(Math.max(Number(depth) || 3, 1), 6);
  const list = tocItems(items).filter((item) => item.depth <= deepest);
  const top = Math.min(...list.map((item) => item.depth));
  return (
    <nav className="toc-block not-prose" aria-label={title || '目錄'}>
      {title && <p className="toc-block-title">{title}</p>}
      {list.length ? (
        <ol>
          {list.map((item, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: headings may repeat; the list is rebuilt, not reordered
              key={`${item.slug}-${index}`}
              style={{ paddingLeft: `${(item.depth - top) * 1.1}em` }}
            >
              <a
                href={`#${item.slug}`}
                onClick={
                  onSelect
                    ? (event) => {
                        event.preventDefault();
                        onSelect(item, index);
                      }
                    : undefined
                }
              >
                {item.text}
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="toc-block-empty">加入標題後，這裡會列出目錄。</p>
      )}
    </nav>
  );
}
