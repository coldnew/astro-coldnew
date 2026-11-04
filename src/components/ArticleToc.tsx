export type TocItem = {
  id: string;
  title: string;
  depth: number;
  url: string;
};

function TocLinks({ items }: { items: TocItem[] }) {
  const baseDepth = Math.min(...items.map((item) => item.depth));
  return (
    <ul className="docs-toc-list">
      {items.map((item) => {
        const level = item.depth - baseDepth;
        return (
          <li
            key={item.id}
            data-heading-level={item.depth}
            data-toc-level={level}
            style={{ paddingInlineStart: Math.min(level, 3) * 12 }}
          >
            <a href={item.url} className="docs-toc-link">
              {item.title}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function Toc({
  items,
  compact = false,
}: {
  items: TocItem[];
  compact?: boolean;
}) {
  if (items.length === 0) return null;
  if (compact)
    return (
      <details className="docs-toc-compact">
        <summary>本頁目錄</summary>
        <nav aria-label="文章目錄（展開）">
          <TocLinks items={items} />
        </nav>
      </details>
    );
  return (
    <nav
      aria-label="文章目錄"
      className="docs-toc sticky top-14 max-h-[calc(100vh-3.5rem)] shrink-0 overflow-y-auto"
    >
      <p className="docs-toc-title">本頁目錄</p>
      <TocLinks items={items} />
    </nav>
  );
}
