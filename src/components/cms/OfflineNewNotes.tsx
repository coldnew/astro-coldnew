import { useCallback, useEffect, useMemo, useState } from 'react';
import { uniqueId } from './browser-utils';
import { browserDraftStore, type NoteDraft } from './note-drafts';
import { createOfflineNewDraft, isOfflineNewDraft } from './offline-sync';

/** Write new notes while offline; they are created on the server at the next sync. */
export function OfflineNewNotes({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) {
  const store = useMemo(() => browserDraftStore(), []);
  const [items, setItems] = useState<NoteDraft[]>([]);
  const [open, setOpen] = useState<NoteDraft>();
  const [status, setStatus] = useState('');
  const reload = useCallback(async () => {
    const all = await store.list().catch(() => []);
    setItems(
      all
        .filter(isOfflineNewDraft)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }, [store]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const show = (draft?: NoteDraft) => {
    setOpen(draft);
    setStatus('');
    onOpenChange(Boolean(draft));
    if (!draft) void reload();
  };
  const write = async (next: NoteDraft) => {
    setOpen(next);
    try {
      if (store.isPersistent?.() === false) throw new Error();
      await store.put(next);
      setStatus('已保存至此裝置；恢復連線並開啟工作區後會自動建立這則筆記。');
    } catch {
      setStatus('無法保存至此裝置，請先複製內容備份，不要關閉這個畫面。');
    }
  };
  const change = (patch: { title?: string; markdown?: string }) =>
    open &&
    void write({
      ...open,
      markdown: patch.markdown ?? open.markdown,
      form: { ...open.form, title: patch.title ?? open.form.title },
      updatedAt: new Date().toISOString(),
      version: uniqueId(),
    });
  if (open)
    return (
      <section aria-label="離線新筆記">
        <button type="button" onClick={() => show()}>
          ‹ 完成
        </button>
        <label>
          標題
          <input
            value={String(open.form.title)}
            onChange={(event) => change({ title: event.target.value })}
          />
        </label>
        <label>
          內容（MDX）
          <textarea
            rows={16}
            value={open.markdown}
            onChange={(event) => change({ markdown: event.target.value })}
          />
        </label>
        {status && <p role="status">{status}</p>}
      </section>
    );
  return (
    <section aria-label="離線新筆記">
      <button
        type="button"
        onClick={() =>
          void (async () => {
            const draft = createOfflineNewDraft(
              localStorage.getItem('notes-workspace') || 'personal'
            );
            await write(draft);
            show(draft);
          })()
        }
      >
        ＋ 新增筆記
      </button>
      {items.length > 0 && (
        <details open>
          <summary>待建立的新筆記（{items.length}）</summary>
          <ul>
            {items.map((draft) => (
              <li key={draft.key}>
                <button type="button" onClick={() => show(draft)}>
                  {String(draft.form.title).trim() || '未命名筆記'}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
