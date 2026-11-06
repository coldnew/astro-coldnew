import { History, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { foldDiff, lineDiff } from './line-diff';

type Version = { id: string; savedAt: string; title: string; size: number };

const when = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Private page versions with a diff against the current text. */
export function HistoryPanel({
  path,
  current,
  busy,
  onRestore,
  onClose,
}: {
  path: string;
  current: string;
  /** Unsaved edits or a save in progress: restoring is refused meanwhile. */
  busy: boolean;
  onRestore: (versionId: string) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<Version[]>();
  const [selected, setSelected] = useState('');
  const [content, setContent] = useState<{ id: string; markdown: string }>();
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/workspace/history?path=${encodeURIComponent(path)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => response.json())
      .then((data) => {
        setVersions(data.versions ?? []);
        if (data.versions?.[0]) setSelected(data.versions[0].id);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(String(cause));
      });
    return () => controller.abort();
  }, [path]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    fetch(
      `/api/workspace/history/version?path=${encodeURIComponent(path)}&id=${encodeURIComponent(selected)}`,
      { signal: controller.signal, cache: 'no-store' }
    )
      .then((response) => response.json())
      .then((data) =>
        setContent({ id: selected, markdown: data.version.markdown })
      )
      .catch((cause) => {
        if (!controller.signal.aborted) setError(String(cause));
      });
    return () => controller.abort();
  }, [path, selected]);
  const diff = useMemo(
    () =>
      content?.id === selected
        ? foldDiff(lineDiff(current, content.markdown))
        : [],
    [content, current, selected]
  );
  const unchanged = diff.every(
    (line) => line.kind === 'same' || line.kind === 'fold'
  );
  return (
    <dialog
      ref={dialog}
      className="cms-history"
      aria-labelledby="history-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id="history-title">
          <History size={18} aria-hidden="true" /> 版本紀錄
        </h2>
        <button type="button" aria-label="關閉版本紀錄" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="cms-history-body">
        <nav aria-label="版本列表">
          {versions === undefined && <p>讀取中…</p>}
          {versions?.length === 0 && (
            <p>還沒有較早的版本。編輯並儲存後，會每隔一段時間保留一份。</p>
          )}
          {versions?.map((version) => (
            <button
              key={version.id}
              type="button"
              aria-pressed={version.id === selected}
              onClick={() => setSelected(version.id)}
            >
              <strong>{when(version.savedAt)}</strong>
              <small>{version.title || '未命名筆記'}</small>
            </button>
          ))}
        </nav>
        <section aria-label="與目前內容比較">
          {content?.id === selected && (
            <>
              <p className="cms-history-legend">
                <span className="removed">目前內容</span> →{' '}
                <span className="added">這個版本</span>
              </p>
              {unchanged ? (
                <p>這個版本的正文與目前相同。</p>
              ) : (
                <pre className="cms-history-diff">
                  {diff.map((line, index) =>
                    line.kind === 'fold' ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
                      <span key={index} className="fold">
                        ⋯ {line.count} 行未變更
                      </span>
                    ) : (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
                      <span key={index} className={line.kind}>
                        {line.kind === 'added'
                          ? '+ '
                          : line.kind === 'removed'
                            ? '- '
                            : '  '}
                        {line.text}
                      </span>
                    )
                  )}
                </pre>
              )}
            </>
          )}
        </section>
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {busy && <p>請等目前的修改儲存完成，再還原。</p>}
        <button
          type="button"
          disabled={!selected || busy || restoring || unchanged}
          onClick={async () => {
            setRestoring(true);
            setError('');
            try {
              await onRestore(selected);
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : String(cause));
              setRestoring(false);
            }
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
          {restoring ? '還原中…' : '還原這個版本'}
        </button>
        <small>還原會建立新版本，目前內容也會先保留在紀錄裡。</small>
      </footer>
    </dialog>
  );
}
