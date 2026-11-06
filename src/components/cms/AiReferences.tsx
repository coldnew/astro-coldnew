import { useEffect, useRef, useState } from 'react';
import { aiRequest } from './ServerSettings';

export type AiNoteOption = {
  id: string;
  path: string;
  title: string;
  workspaceId: string;
  workspaceName: string;
};
export type AiReference = AiNoteOption & { revision: string; markdown: string };

export function AiReferences({
  notes,
  workspaceId,
  sources,
  onChange,
  frozen,
  open,
  query,
  onQuery,
  onClose,
  onBusy,
  onAdded,
}: {
  notes: AiNoteOption[];
  workspaceId: string;
  sources: AiReference[];
  onChange: (sources: AiReference[]) => void;
  frozen: boolean;
  open: boolean;
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  onAdded: (title: string) => void;
}) {
  const [allWorkspaces, setAllWorkspaces] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
      onBusy(false);
    },
    [onBusy]
  );
  useEffect(() => {
    if (open) {
      search.current?.focus();
      search.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [open]);
  const candidates = notes
    .filter(
      (note) =>
        (allWorkspaces || note.workspaceId === workspaceId) &&
        !sources.some((source) => source.id === note.id) &&
        note.title
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
    )
    .slice(0, 20);
  const add = async (note: AiNoteOption) => {
    if (loading || frozen || sources.length >= 5) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    onBusy(true);
    setError('');
    try {
      const { post } = await aiRequest<{
        post: {
          id: string;
          path: string;
          workspaceId: string;
          revision: string;
          markdown: string;
          frontmatter: Record<string, unknown>;
        };
      }>(
        `page?path=${encodeURIComponent(note.path)}`,
        undefined,
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (
        post.id !== note.id ||
        post.workspaceId !== note.workspaceId ||
        post.frontmatter.deletedAt
      )
        throw new Error('這篇筆記已變更或移至垃圾桶，請重新開啟助手。');
      onChange([
        ...sources,
        {
          ...note,
          path: post.path,
          workspaceId: post.workspaceId,
          title: String(post.frontmatter.title || post.path),
          revision: post.revision,
          markdown: post.markdown,
        },
      ]);
      onAdded(String(post.frontmatter.title || post.path));
      onClose();
    } catch (error) {
      if (!controller.signal.aborted)
        setError(error instanceof Error ? error.message : String(error));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        onBusy(false);
      }
    }
  };
  return (
    <div className="notes-ai-references">
      {sources.length > 0 && (
        <div role="group" aria-label="已加入的參考筆記">
          <p>
            唯讀參考 · {sources.length}/5{frozen ? ' · 本次對話已固定來源' : ''}
          </p>
          {sources.map((source) => (
            <div key={source.id} className="notes-ai-reference">
              <details>
                <summary>
                  {source.workspaceName} / {source.title}
                </summary>
                <pre>{source.markdown}</pre>
                <a
                  href={`/app?workspace=${encodeURIComponent(source.workspaceId)}&path=${encodeURIComponent(source.path)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  開啟原筆記
                </a>
              </details>
              {!frozen && (
                <button
                  type="button"
                  disabled={loading}
                  aria-label={`移除引用 ${source.title}`}
                  onClick={() =>
                    onChange(sources.filter((item) => item.id !== source.id))
                  }
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {open && !frozen && (
        <section
          aria-label="引用筆記搜尋"
          className="notes-ai-reference-picker"
        >
          <div className="notes-ai-header-actions">
            <strong>加入參考筆記</strong>
            <button
              type="button"
              onClick={() => {
                pending.current?.abort();
                setLoading(false);
                onBusy(false);
                onClose();
              }}
            >
              關閉搜尋
            </button>
          </div>
          <label>
            搜尋筆記標題
            <input
              ref={search}
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              aria-label="搜尋引用筆記"
              disabled={loading}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  onClose();
                }
                if (event.key === 'Enter' && candidates[0]) {
                  event.preventDefault();
                  void add(candidates[0]);
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  event.currentTarget
                    .closest('section')
                    ?.querySelector<HTMLButtonElement>(
                      'li button:not(:disabled)'
                    )
                    ?.focus();
                }
              }}
            />
          </label>
          <label className="notes-ai-reference-scope">
            <input
              type="checkbox"
              checked={allWorkspaces}
              onChange={(event) => setAllWorkspaces(event.target.checked)}
              disabled={loading}
            />
            包含其他工作區
          </label>
          <ul
            aria-label="可引用的筆記"
            onKeyDown={(event) => {
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  'button:not(:disabled)'
                )
              );
              const index = buttons.indexOf(
                document.activeElement as HTMLButtonElement
              );
              if (event.key === 'Escape') {
                event.stopPropagation();
                onClose();
              }
              if (
                !buttons.length ||
                !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : (index +
                        (event.key === 'ArrowDown' ? 1 : -1) +
                        buttons.length) %
                      buttons.length;
              buttons[next]?.focus();
            }}
          >
            {candidates.map((note) => (
              <li key={note.id}>
                <button
                  type="button"
                  disabled={loading || sources.length >= 5}
                  onClick={() => void add(note)}
                >
                  <span>{note.title}</span>
                  <small>{note.workspaceName}</small>
                </button>
              </li>
            ))}
          </ul>
          {!candidates.length && <p>沒有符合的筆記。</p>}
          {sources.length >= 5 && <p>最多引用 5 篇；請先移除部分來源。</p>}
          {loading && <p role="status">讀取筆記快照…</p>}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </div>
  );
}
