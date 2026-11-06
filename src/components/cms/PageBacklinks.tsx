import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';

type Backlink = {
  id: string;
  title: string;
  path: string;
  workspaceId: string;
  mentions: { text: string; excerpt: string; offset: number }[];
};

/** Pages that link here, with the paragraph that does so. Read-only. */
export function PageBacklinks({
  path,
  refreshKey,
  workspaceId,
  workspaceName,
  onOpen,
}: {
  path: string;
  /** Changes whenever pages may have been saved. */
  refreshKey: string;
  workspaceId: string;
  workspaceName: (id: string) => string;
  onOpen: (path: string, text: string) => void;
}) {
  const [state, setState] = useState<{
    path: string;
    backlinks: Backlink[];
    unreadable: number;
  }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-reads after saves elsewhere.
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    fetch(`/api/workspace/backlinks?path=${encodeURIComponent(path)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data && !controller.signal.aborted) setState({ path, ...data });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [path, refreshKey]);

  if (!state || state.path !== path) return null;
  const count = state.backlinks.reduce(
    (total, item) => total + item.mentions.length,
    0
  );
  if (!count && !state.unreadable) return null;
  return (
    <section className="cms-backlinks" aria-label="反向連結">
      <details>
        <summary>
          {count} 個反向連結
          {state.backlinks.length > 1 && `，來自 ${state.backlinks.length} 頁`}
        </summary>
        <ul>
          {state.backlinks.map((source) => (
            <li key={source.id}>
              <strong>
                {source.title}
                {source.workspaceId !== workspaceId && (
                  <small> · {workspaceName(source.workspaceId)}</small>
                )}
              </strong>
              {source.mentions.map((mention) => (
                <button
                  type="button"
                  key={mention.offset}
                  aria-label={`開啟 ${source.title} 的引用：${mention.excerpt}`}
                  onClick={() => onOpen(source.path, mention.text)}
                >
                  <span>{mention.excerpt}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              ))}
            </li>
          ))}
        </ul>
        {state.unreadable > 0 && (
          <p>
            另有 {state.unreadable} 頁含有此頁的連結，但 MDX
            無法解析，未列出引用位置。
          </p>
        )}
      </details>
    </section>
  );
}
