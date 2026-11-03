import { useEffect, useState } from 'react';
import { flattenPageTree, type TreePage } from './page-tree';

export type WorkspacePage = TreePage & {
  published: boolean;
  deletedAt: string;
  revision: string;
};
type Props = {
  pages: WorkspacePage[];
  selectedPath: string;
  searching: boolean;
  manual: boolean;
  onSelect: (path: string) => Promise<void>;
};
function readCollapsed(): Set<string> {
  try {
    const value = JSON.parse(
      localStorage.getItem('cms-collapsed-pages') ?? '[]'
    );
    return new Set(
      Array.isArray(value)
        ? value.filter((id): id is string => typeof id === 'string')
        : []
    );
  } catch {
    return new Set();
  }
}
export function PageTree({
  pages,
  selectedPath,
  searching,
  manual,
  onSelect,
}: Props) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useEffect(() => {
    try {
      localStorage.setItem(
        'cms-collapsed-pages',
        JSON.stringify([...collapsed])
      );
    } catch {
      /* Tree remains usable when storage is unavailable. */
    }
  }, [collapsed]);
  const rows = flattenPageTree(
    pages,
    searching ? new Set() : collapsed,
    manual
  );
  return (
    <nav className="cms-post-list" aria-label="筆記頁面">
      {rows.length === 0 && (
        <p className="cms-tree-empty">沒有符合條件的筆記。</p>
      )}
      {rows.map(({ page, depth, hasChildren }) => (
        <div
          key={page.id}
          className="cms-tree-row"
          style={{ paddingLeft: Math.min(depth, 10) * 16 }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="cms-tree-toggle"
              aria-label={`${collapsed.has(page.id) && !searching ? '展開' : '收合'} ${page.title}`}
              aria-expanded={searching || !collapsed.has(page.id)}
              disabled={searching}
              onClick={() =>
                setCollapsed((previous) => {
                  const next = new Set(previous);
                  if (next.has(page.id)) next.delete(page.id);
                  else next.add(page.id);
                  return next;
                })
              }
            >
              {collapsed.has(page.id) && !searching ? '▸' : '▾'}
            </button>
          ) : (
            <span className="cms-tree-spacer" aria-hidden="true" />
          )}
          <button
            type="button"
            className={`cms-tree-page${page.path === selectedPath ? ' active' : ''}`}
            aria-current={page.path === selectedPath ? 'page' : undefined}
            onClick={() => void onSelect(page.path)}
          >
            <span>{page.title}</span>
            <small>{page.path}</small>
            <em>
              {page.deletedAt ? '垃圾桶' : page.published ? '公開' : '私人'}
            </em>
          </button>
        </div>
      ))}
    </nav>
  );
}
