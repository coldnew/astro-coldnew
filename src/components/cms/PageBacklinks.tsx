import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageTransactions } from './PageTransactions';

type Unlinked = {
  id: string;
  title: string;
  path: string;
  revision: string;
  workspaceId: string;
  offset: number;
  text: string;
  excerpt: string;
};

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
  const [unlinked, setUnlinked] = useState<{
    path: string;
    targetId: string;
    mentions: Unlinked[];
  }>();
  const [linking, setLinking] = useState('');
  const [failure, setFailure] = useState('');
  const loadUnlinked = (signal?: AbortSignal) =>
    fetch(`/api/workspace/mentions?path=${encodeURIComponent(path)}`, {
      signal,
      cache: 'no-store',
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data && !signal?.aborted) setUnlinked({ path, ...data });
      })
      .catch(() => {});
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-reads after saves elsewhere.
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void loadUnlinked(controller.signal);
    return () => controller.abort();
  }, [path, refreshKey]);
  /** Turns a plain mention in another page into a link to this page. */
  const link = async (mention: Unlinked) => {
    if (!unlinked) return;
    setLinking(mention.id);
    setFailure('');
    try {
      const response = await fetch('/api/workspace/mentions/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: mention.path,
          revision: mention.revision,
          offset: mention.offset,
          text: mention.text,
          targetId: unlinked.targetId,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '無法建立連結');
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLinking('');
      void loadUnlinked();
    }
  };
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

  // The note's own transactions show with its backlinks (or alone).
  const finance = (
    <PageTransactions
      path={path}
      refreshKey={refreshKey}
      workspaceId={workspaceId}
    />
  );
  if (!state || state.path !== path) return finance;
  const count = state.backlinks.reduce(
    (total, item) => total + item.mentions.length,
    0
  );
  const plain = unlinked?.path === path ? unlinked.mentions : [];
  if (!count && !state.unreadable && !plain.length) return finance;
  return (
    <>
      <section className="cms-backlinks" aria-label="反向連結">
        {plain.length > 0 && (
          <details className="cms-unlinked">
            <summary>{plain.length} 個未連結的提及</summary>
            <ul>
              {plain.map((mention) => (
                <li key={mention.id}>
                  <strong>
                    {mention.title}
                    {mention.workspaceId !== workspaceId && (
                      <small> · {workspaceName(mention.workspaceId)}</small>
                    )}
                  </strong>
                  <div className="cms-unlinked-row">
                    <button
                      type="button"
                      aria-label={`開啟 ${mention.title}：${mention.excerpt}`}
                      onClick={() => onOpen(mention.path, mention.text)}
                    >
                      <span>{mention.excerpt}</span>
                    </button>
                    <button
                      type="button"
                      className="cms-unlinked-link"
                      disabled={linking === mention.id}
                      aria-label={`在 ${mention.title} 中連結到此頁`}
                      onClick={() => void link(mention)}
                    >
                      連結
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {failure && <p role="alert">{failure}</p>}
          </details>
        )}
        {(count > 0 || state.unreadable > 0) && (
          <details>
            <summary>
              {count} 個反向連結
              {state.backlinks.length > 1 &&
                `，來自 ${state.backlinks.length} 頁`}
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
        )}
      </section>
      {finance}
    </>
  );
}
