import { useEffect, useMemo, useRef, useState } from 'react';
import { uniqueId } from './browser-utils';
import { draftSession, initializeDraftSession } from './draft-session';
import { browserDraftStore, type NoteDraft } from './note-drafts';
import { OfflineAttachmentPanel } from './OfflineAttachmentPanel';
import { withAttachmentQueueLock } from './offline-attachment-store';
import {
  attachmentMarker,
  attachmentSnippet,
  type OfflineAttachmentManifest,
  type OfflineAttachmentRef,
  pendingOfflineAttachments,
} from './offline-attachments';
import {
  createOfflineEditDraft,
  isOfflineEditDraft,
  offlineEditAllowed,
  offlineEditSession,
} from './offline-edit-draft';
import type { OfflinePage } from './offline-store';

export function OfflineDraftEditor({
  page,
  onEditingChange,
}: {
  page: OfflinePage;
  onEditingChange: (editing: boolean) => void;
}) {
  const store = useMemo(() => browserDraftStore(), []);
  const [records, setRecords] = useState<NoteDraft[]>([]);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('正在檢查本機草稿…');
  const [stored, setStored] = useState(false);
  const [key, setKey] = useState('');
  const [manifest, setManifest] = useState<OfflineAttachmentManifest>({
    version: 1,
    items: [],
  });
  const attachmentRefs = useRef<OfflineAttachmentManifest>({
    version: 1,
    items: [],
  });
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const current = useRef<NoteDraft | undefined>(undefined);
  const latest = useRef('');
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const load = async () => {
    await initializeDraftSession();
    const drafts = await store.list();
    if (store.isPersistent?.() !== true)
      throw new Error('本機草稿儲存不可用，未啟用離線編輯。');
    if (!mounted.current) return;
    setRecords(
      drafts.filter(
        (draft) => draft.page === page.id && draft.offlineEdit !== undefined
      )
    );
    setReady(true);
    setMessage('');
  };
  // Initial source is immutable for this mounted page; never replace typed text on refresh.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only initialize this page's isolated editor.
  useEffect(() => {
    mounted.current = true;
    void load().catch((error) => {
      if (mounted.current) setMessage(error.message);
    });
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (editing && (!stored || latest.current !== current.current?.markdown))
        event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editing, stored]);
  const begin = async (source?: NoteDraft) => {
    setReady(false);
    try {
      await withAttachmentQueueLock(async () => {
        const drafts = await store.list();
        const own = drafts.find(
          (draft) =>
            draft.page === page.id &&
            draft.session === offlineEditSession(draftSession())
        );
        let draft: NoteDraft;
        if (own) {
          if (!isOfflineEditDraft(own))
            throw new Error(
              '此分頁已有不相容或待確認的草稿，未覆寫；請回工作區備份與比較。'
            );
          if (source && source.key !== own.key)
            throw new Error('此分頁已有另一份離線草稿，請先核對它，不會覆寫。');
          draft = own;
        } else {
          if (
            source &&
            !drafts.some(
              (draft) => JSON.stringify(draft) === JSON.stringify(source)
            )
          )
            throw new Error('草稿已變更，請重新讀取後選取。');
          draft = createOfflineEditDraft(page, draftSession(), source);
          if (!(await store.createIfAbsent?.(draft)))
            throw new Error(
              '離線草稿未能可靠建立，原紀錄未變更；請重新讀取後重試。'
            );
        }
        if (!mounted.current) return;
        current.current = draft;
        attachmentRefs.current = structuredClone(
          draft.offlineAttachments ?? { version: 1, items: [] }
        );
        setManifest(attachmentRefs.current);
        latest.current = draft.markdown;
        setKey(draft.key);
        setText(draft.markdown);
        setStored(true);
        setEditing(true);
        onEditingChange(true);
        setMessage('已保存至此裝置，待同步；尚未儲存到伺服器。');
      });
    } catch (error) {
      if (mounted.current)
        setMessage(
          error instanceof Error ? error.message : '無法開始離線編輯。'
        );
    } finally {
      if (mounted.current) setReady(true);
    }
  };
  const save = (markdown: string) => {
    latest.current = markdown;
    setStored(false);
    setMessage('正在保存至此裝置…');
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        if (markdown !== latest.current) return;
        const previous = current.current;
        if (!previous) return;
        const next = {
          ...previous,
          markdown,
          offlineAttachments: structuredClone(attachmentRefs.current),
          version: uniqueId(),
          updatedAt: new Date().toISOString(),
        };
        try {
          if (!(await store.replaceIf(previous, next)))
            throw new Error(
              '草稿未能可靠保存，或已由其他視窗變更。請保留此視窗、複製正文備份後重試。'
            );
          current.current = next;
          if (
            mounted.current &&
            latest.current === markdown &&
            JSON.stringify(next.offlineAttachments) ===
              JSON.stringify(attachmentRefs.current)
          ) {
            setStored(true);
            setMessage('已保存至此裝置，待同步；尚未儲存到伺服器。');
          }
        } catch (error) {
          if (mounted.current) {
            setStored(false);
            setMessage(
              error instanceof Error
                ? error.message
                : '本機保存失敗，請保留視窗並備份。'
            );
          }
        }
      });
    return queue.current.then(
      () =>
        current.current?.markdown === latest.current &&
        JSON.stringify(
          current.current?.offlineAttachments ?? { version: 1, items: [] }
        ) === JSON.stringify(attachmentRefs.current)
    );
  };
  const changeAttachments = (
    items: OfflineAttachmentRef[],
    markdown = latest.current
  ) => {
    attachmentRefs.current = { version: 1, items };
    setManifest(attachmentRefs.current);
    setText(markdown);
    return save(markdown);
  };
  const addAttachment = async (item: OfflineAttachmentRef) => {
    const refs = attachmentRefs.current.items;
    if (refs.some((ref) => ref.id === item.id)) return save(latest.current);
    if (
      refs.length >= 128 ||
      refs.reduce((sum, ref) => sum + ref.size, 0) + item.size >
        64 * 1024 * 1024
    )
      throw new Error('此草稿附件超過數量或容量上限，原檔仍保留。');
    const ref = {
      id: item.id,
      name: item.name,
      size: item.size,
      type: item.type,
      digest: item.digest,
    };
    return changeAttachments(
      [...refs, ref],
      `${latest.current}\n\n${attachmentSnippet(ref)}\n`
    );
  };
  const attachmentResult = async (
    id: string,
    result: { url?: string; error?: string }
  ) => {
    const items = attachmentRefs.current.items.map((item) =>
      item.id === id
        ? {
            ...item,
            ...(result.url
              ? { url: result.url, error: undefined }
              : { error: result.error }),
          }
        : item
    );
    return changeAttachments(
      items,
      result.url
        ? latest.current.replaceAll(attachmentMarker(id), result.url)
        : latest.current
    );
  };
  const removeAttachment = async (id: string) => {
    const item = attachmentRefs.current.items.find((item) => item.id === id);
    if (!item) return true;
    const markdown = latest.current
      .replaceAll(attachmentSnippet(item), '')
      .replaceAll(attachmentMarker(id), '#removed-offline-attachment');
    return changeAttachments(
      attachmentRefs.current.items.filter((item) => item.id !== id),
      markdown
    );
  };
  const attachmentsPending = pendingOfflineAttachments({
    markdown: text,
    offlineAttachments: manifest,
  });
  const handoff = `/notes?workspace=${encodeURIComponent(current.current?.workspaceId ?? page.workspaceId)}&draft=${encodeURIComponent(key)}`;
  return (
    <section aria-label="離線編輯">
      <h2>離線草稿</h2>
      <p>
        只編輯已下載頁面的 MDX
        正文；附件需先保存在此裝置，再明確上傳。重連後仍需核對原始基準、本機與遠端，不會直接發布。
      </p>
      {message && <p role="status">{message}</p>}
      {!editing ? (
        <>
          {!offlineEditAllowed(page) && (
            <p>此副本缺少完整基準或已鎖定，請連線更新後再編輯。</p>
          )}
          <button
            type="button"
            disabled={!ready || !offlineEditAllowed(page)}
            onClick={() => void begin()}
          >
            編輯此頁離線草稿
          </button>
          <ul aria-label="已保存的離線草稿">
            {records.map((draft) => (
              <li key={draft.key}>
                {draft.updatedAt} ·{' '}
                {draft.session === offlineEditSession(draftSession())
                  ? '此分頁'
                  : '其他分頁或先前視窗'}{' '}
                <button
                  type="button"
                  disabled={
                    !ready ||
                    !offlineEditAllowed(page) ||
                    !isOfflineEditDraft(draft)
                  }
                  onClick={() => void begin(draft)}
                >
                  繼續這份離線草稿
                </button>
                <details>
                  <summary>草稿原文與完整資料</summary>
                  <pre>{JSON.stringify(draft, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <label>
            離線 MDX 正文
            <textarea
              aria-label="離線 MDX 正文"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                save(event.target.value);
              }}
              onDrop={(event) => {
                if (event.dataTransfer.files.length) {
                  event.preventDefault();
                  setMessage('請用下方「選擇離線附件」保存檔案；正文仍保留。');
                }
              }}
            />
          </label>
          <p>
            僅此裝置／待同步 · 基準 revision {current.current?.baseRevision}
            。閱讀畫面仍是下載時的副本。
          </p>
          <OfflineAttachmentPanel
            draftKey={key}
            page={current.current?.page ?? page.id}
            workspaceId={current.current?.workspaceId ?? page.workspaceId}
            manifest={manifest}
            onAdd={addAttachment}
            onResult={attachmentResult}
            onRemove={removeAttachment}
            onBusy={setAttachmentBusy}
          />
          <div className="offline-actions">
            <button type="button" onClick={() => void save(latest.current)}>
              重試保存草稿
            </button>
            <button
              type="button"
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob(
                    [
                      JSON.stringify(
                        {
                          ...current.current,
                          markdown: latest.current,
                          offlineAttachments: attachmentRefs.current,
                        },
                        null,
                        2
                      ),
                    ],
                    { type: 'application/json' }
                  )
                );
                const link = document.createElement('a');
                link.href = url;
                link.download = `${page.id}-offline-draft.json`;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              下載目前草稿備份
            </button>
            <button
              type="button"
              disabled={!stored || attachmentBusy}
              onClick={() => {
                setEditing(false);
                onEditingChange(false);
                void load().catch(() =>
                  setMessage('無法重新讀取草稿，原紀錄仍保留。')
                );
              }}
            >
              收起編輯器
            </button>
            {stored && !attachmentBusy && !attachmentsPending ? (
              <a href={handoff}>連線後核對並同步這份草稿</a>
            ) : (
              <span>
                正文或附件尚未完成確認，請保留視窗並備份；不會送出同步。
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Drafts remain discoverable even if their reading copy was removed. */
export function OfflineDraftInventory({ locked }: { locked: boolean }) {
  const store = useMemo(() => browserDraftStore(), []);
  const [records, setRecords] = useState<NoteDraft[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (locked) return;
    let active = true;
    const read = () => {
      void store
        .list()
        .then((drafts) => {
          if (!active) return;
          if (store.isPersistent?.() !== true) {
            setError('無法可靠讀取離線草稿，請保留視窗並重新開啟此頁檢查。');
            return;
          }
          setRecords(drafts.filter((draft) => draft.offlineEdit !== undefined));
          setError('');
        })
        .catch(() => {
          if (active) setError('無法讀取離線草稿，原資料未移除。');
        });
    };
    read();
    window.addEventListener('focus', read);
    return () => {
      active = false;
      window.removeEventListener('focus', read);
    };
  }, [locked, store]);
  return (
    <details>
      <summary>待同步的離線草稿（{records.length}）</summary>
      {error && <p role="status">{error}</p>}
      <p>
        閱讀副本移除後，草稿仍保留在此裝置。需連線核對來源後，才能送出同步。
      </p>
      <ul>
        {records.map((draft) => (
          <li key={draft.key}>
            {typeof draft.form?.title === 'string' && draft.form.title.trim()
              ? draft.form.title
              : '未命名筆記'}{' '}
            · {draft.updatedAt}
            <details>
              <summary>離線草稿正文與完整資料</summary>
              <pre>{JSON.stringify(draft, null, 2)}</pre>
            </details>
            {!locked && (
              <a
                href={`/notes?workspace=${encodeURIComponent(draft.workspaceId)}&draft=${encodeURIComponent(draft.key)}`}
              >
                連線後核對此草稿
              </a>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
