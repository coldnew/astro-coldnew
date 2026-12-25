import {
  FileText,
  Globe,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import { flattenPageTree, type TreePage } from './page-tree';
import {
  type PagePublication,
  PUBLIC_STATES,
  PUBLICATION_LABELS,
} from './publication-status';
import { chapterName } from './SeriesView';

export type WorkspacePage = TreePage & {
  published: boolean;
  deletedAt: string;
  revision: string;
  icon?: string;
  template?: boolean;
  favorite?: boolean;
  frontmatter?: Record<string, unknown>;
};
export type PageMove = {
  path: string;
  revision: string;
  placement: 'before' | 'inside' | 'after' | 'root';
  targetPath?: string;
  targetRevision?: string;
};
type Props = {
  pages: WorkspacePage[];
  selectedPath: string;
  allPages: WorkspacePage[];
  locked: boolean;
  onMove: (move: PageMove) => Promise<boolean>;
  searching: boolean;
  manual: boolean;
  onSelect: (path: string) => Promise<void>;
  /** Hover "+" on a row: create a child page under it. */
  onAddChild?: (path: string) => void | Promise<void>;
  /** Published pages by id; others show no blog marker. */
  publication?: Record<string, PagePublication>;
  /** A diary workspace: no 每日筆記 folder around the days. */
  diary?: boolean;
  /** iPhone: swipe a row left to reveal these. */
  onFavorite?: (path: string) => void;
  onTrash?: (path: string) => void;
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
  allPages,
  locked,
  onMove,
  onAddChild,
  publication,
  diary,
  onFavorite,
  onTrash,
}: Props) {
  // iPhone: the row swiped open (like Notes), and where the current touch began.
  const [swiped, setSwiped] = useState('');
  const touch = useRef<{ x: number; y: number } | undefined>(undefined);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [draggedPath, setDraggedPath] = useState('');
  const [drop, setDrop] = useState<{
    path: string;
    placement: 'before' | 'inside' | 'after' | 'root';
  } | null>(null);
  const [movePath, setMovePath] = useState('');
  const [targetPath, setTargetPath] = useState('');
  const [placement, setPlacement] = useState<'before' | 'inside' | 'after'>(
    'inside'
  );
  const sourcePath = movePath || selectedPath;
  const source = allPages.find((page) => page.path === sourcePath);
  const active = allPages.filter((page) => !page.deletedAt);
  const activeById = new Map(active.map((page) => [page.id, page]));
  function canMove(sourcePage: WorkspacePage, parentId: string) {
    const visited = new Set([sourcePage.id]);
    let parent = parentId;
    while (parent) {
      if (visited.has(parent)) return false;
      visited.add(parent);
      parent = activeById.get(parent)?.parentId || '';
    }
    return true;
  }
  async function movePage(
    page: WorkspacePage,
    target: WorkspacePage | undefined,
    destination: PageMove['placement']
  ) {
    if (locked || page.deletedAt || target?.deletedAt) return;
    const moved = await onMove({
      path: page.path,
      revision: page.revision,
      placement: destination,
      targetPath: target?.path,
      targetRevision: target?.revision,
    });
    if (moved && target && destination === 'inside')
      setCollapsed((previous) => {
        const next = new Set(previous);
        next.delete(target.id);
        return next;
      });
  }
  function dragOver(event: DragEvent<HTMLDivElement>, target?: WorkspacePage) {
    const dragged = active.find((page) => page.path === draggedPath);
    if (
      !dragged ||
      locked ||
      searching ||
      !manual ||
      target?.path === dragged.path
    ) {
      setDrop(null);
      return;
    }
    let destination: PageMove['placement'] = 'root';
    if (target) {
      const rect = event.currentTarget.getBoundingClientRect();
      const fraction = (event.clientY - rect.top) / rect.height;
      destination =
        fraction < 0.25 ? 'before' : fraction > 0.75 ? 'after' : 'inside';
      if (
        !canMove(
          dragged,
          destination === 'inside' ? target.id : target.parentId || ''
        )
      ) {
        setDrop(null);
        return;
      }
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDrop({ path: target?.path || '', placement: destination });
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const dragged = active.find((page) => page.path === draggedPath);
    if (
      dragged &&
      drop &&
      drop.path === (event.currentTarget.dataset.pagePath || '')
    )
      void movePage(
        dragged,
        active.find((page) => page.path === drop.path),
        drop.placement
      );
    setDraggedPath('');
    setDrop(null);
  }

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
    manual,
    diary
  );
  return (
    <nav className="cms-post-list" aria-label="筆記頁面">
      {manual && !searching && (
        <div
          className={`cms-tree-root${drop?.placement === 'root' ? ' drop-inside' : ''}`}
          onDragOver={(event) => dragOver(event)}
          onDragLeave={() => setDrop(null)}
          onDrop={onDrop}
        >
          私人頁面
        </div>
      )}
      {rows.length === 0 && (
        <p className="cms-tree-empty">沒有符合條件的筆記。</p>
      )}
      {rows.map(({ page, depth, hasChildren }) => {
        // A chapter shows only its own name; the series row above it carries the rest.
        const series = rows.find(
          (row) =>
            row.page.id === page.parentId && row.page.frontmatter?.seriesSlug
        )?.page.title;
        return (
          <div
            key={page.id}
            className={`cms-tree-row${drop?.path === page.path ? ` drop-${drop.placement}` : ''}`}
            data-page-path={page.path}
            onDragOver={(event) => dragOver(event, page)}
            onDragLeave={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null
                )
              )
                setDrop(null);
            }}
            onDrop={onDrop}
            style={{ paddingLeft: Math.min(depth, 10) * 16 }}
            onTouchStart={(event) => {
              const point = event.touches[0];
              touch.current = point && { x: point.clientX, y: point.clientY };
            }}
            onTouchEnd={(event) => {
              const begun = touch.current;
              const point = event.changedTouches[0];
              touch.current = undefined;
              if (!begun || !point || !onTrash || page.deletedAt) return;
              const dx = point.clientX - begun.x;
              const dy = point.clientY - begun.y;
              if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.6)
                return;
              setSwiped(dx < 0 ? page.path : '');
            }}
            data-swiped={swiped === page.path || undefined}
          >
            <button
              type="button"
              className="cms-tree-grip"
              aria-label={`拖曳 ${page.title}`}
              title="拖曳移動；鍵盤可使用上方移動頁面表單"
              draggable={!locked && manual && !searching && !page.deletedAt}
              disabled={
                locked || !manual || searching || Boolean(page.deletedAt)
              }
              onDragStart={(event) => {
                setDraggedPath(page.path);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('application/x-mdx-page', page.path);
              }}
              onDragEnd={() => {
                setDraggedPath('');
                setDrop(null);
              }}
            >
              ⠿
            </button>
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
              onClick={() => {
                // A tap while a row is swiped open only closes it, as in Notes.
                if (swiped) return setSwiped('');
                void onSelect(page.path);
              }}
            >
              {page.icon ? (
                <span className="cms-page-icon" aria-hidden="true">
                  {page.icon}
                </span>
              ) : (
                <FileText size={16} strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>
                {series ? chapterName(page.title, series) : page.title}
              </span>
              {page.template && <small className="cms-tree-badge">範本</small>}
              {Boolean(page.frontmatter?.seriesSlug) && (
                <small className="cms-tree-badge">系列</small>
              )}
              {(() => {
                const state = publication?.[page.id]?.state;
                if (!state || !PUBLIC_STATES.has(state)) return null;
                const label = `Blog：${PUBLICATION_LABELS[state]}`;
                return (
                  <span
                    className="cms-tree-publication"
                    data-state={state}
                    role="img"
                    aria-label={label}
                    title={label}
                  >
                    <Globe size={12} aria-hidden="true" />
                  </span>
                );
              })()}
            </button>
            {onAddChild && !page.deletedAt && (
              <span className="cms-tree-actions">
                <button
                  type="button"
                  aria-label={`${page.title} 的頁面選單`}
                  title="刪除、重新命名、建立副本…"
                  onClick={(event) => {
                    // Opens the same menu as a right-click on this row.
                    const rect = event.currentTarget.getBoundingClientRect();
                    event.currentTarget.dispatchEvent(
                      new MouseEvent('contextmenu', {
                        bubbles: true,
                        cancelable: true,
                        clientX: rect.left,
                        clientY: rect.bottom + 4,
                      })
                    );
                  }}
                >
                  <MoreHorizontal size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`在 ${page.title} 下新增子頁面`}
                  title="新增子頁面"
                  onClick={() => void onAddChild(page.path)}
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
              </span>
            )}
            {swiped === page.path && (
              <span className="cms-tree-swipe-actions">
                <button
                  type="button"
                  className="more"
                  onClick={(event) => {
                    // The row's … menu: iPhone has no right-click and the button is hidden there.
                    // Opened from the row, which stays when the swipe buttons go.
                    const anchor = event.currentTarget
                      .closest('.cms-tree-row')
                      ?.querySelector('.cms-tree-page');
                    setSwiped('');
                    if (!anchor) return;
                    const rect = anchor.getBoundingClientRect();
                    anchor.dispatchEvent(
                      new MouseEvent('contextmenu', {
                        bubbles: true,
                        cancelable: true,
                        clientX: rect.left,
                        clientY: rect.bottom,
                      })
                    );
                  }}
                >
                  <MoreHorizontal size={18} aria-hidden="true" />
                  更多
                </button>
                {onFavorite && (
                  <button
                    type="button"
                    className="favorite"
                    onClick={() => {
                      setSwiped('');
                      onFavorite(page.path);
                    }}
                  >
                    <Star size={18} aria-hidden="true" />
                    {page.favorite ? '取消收藏' : '收藏'}
                  </button>
                )}
                <button
                  type="button"
                  className="trash"
                  onClick={() => {
                    setSwiped('');
                    onTrash?.(page.path);
                  }}
                >
                  <Trash2 size={18} aria-hidden="true" />
                  刪除
                </button>
              </span>
            )}
          </div>
        );
      })}
      <details className="cms-tree-move">
        <summary>移動頁面</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const target = active.find((page) => page.path === targetPath);
            if (source && (!targetPath || target))
              void movePage(source, target, target ? placement : 'root');
          }}
        >
          <label>
            要移動的頁面
            <select
              aria-label="要移動的頁面"
              value={sourcePath}
              disabled={locked}
              onChange={(event) => {
                setMovePath(event.target.value);
                setTargetPath('');
              }}
            >
              <option value="">選擇頁面…</option>
              {active.map((page) => (
                <option key={page.id} value={page.path}>
                  {page.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            目標頁面
            <select
              aria-label="目標頁面"
              value={targetPath}
              disabled={locked || !source}
              onChange={(event) => setTargetPath(event.target.value)}
            >
              <option value="">工作區根目錄</option>
              {active
                .filter(
                  (page) =>
                    source && page.id !== source.id && canMove(source, page.id)
                )
                .map((page) => (
                  <option key={page.id} value={page.path}>
                    {page.title}
                  </option>
                ))}
            </select>
          </label>
          <label>
            位置
            <select
              aria-label="移動位置"
              value={placement}
              disabled={locked || !targetPath}
              onChange={(event) =>
                setPlacement(event.target.value as typeof placement)
              }
            >
              <option value="inside">移入頁面</option>
              <option value="before">放在前面</option>
              <option value="after">放在後面</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={locked || !source || Boolean(source.deletedAt)}
          >
            確認移動
          </button>
        </form>
      </details>
      <p className="cms-tree-hint" role="status">
        {locked
          ? '請先完成儲存，再移動頁面。'
          : drop
            ? drop.placement === 'root'
              ? '放開以移回根目錄'
              : `${drop.placement === 'inside' ? '移入' : drop.placement === 'before' ? '放在前面：' : '放在後面：'}${active.find((page) => page.path === drop.path)?.title}`
            : '拖曳把手整理頁面，或使用移動表單。'}
      </p>
    </nav>
  );
}
