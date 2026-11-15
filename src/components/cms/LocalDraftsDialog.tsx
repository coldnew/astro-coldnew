import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uniqueId } from './browser-utils';
import {
  type DraftSourcePage,
  draftInventory,
  draftSourceLabels,
  sameDraftSnapshot,
} from './draft-inventory';
import type { DraftStore, NoteDraft } from './note-drafts';
import { pendingOfflineAttachments } from './offline-attachments';

const title = (draft: NoteDraft) =>
  typeof draft.form.title === 'string' && draft.form.title.trim()
    ? draft.form.title
    : '未命名筆記';

/** Every local record stays accessible independently of the source file. */
export function LocalDraftsDialog({
  store,
  pages,
  workspaceId,
  workspaces,
  activeKey,
  prepare,
  fallbackFocus,
  requestedKey,
  onResume,
  onClose,
}: {
  store: DraftStore;
  pages: DraftSourcePage[];
  workspaceId: string;
  workspaces: { id: string; name: string }[];
  activeKey?: string;
  prepare: () => Promise<void>;
  fallbackFocus: () => void;
  requestedKey?: string;
  onResume: (draft: NoteDraft, signal: AbortSignal) => Promise<boolean>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const preparation = useRef(prepare);
  preparation.current = prepare;
  const focusFallback = useRef(fallbackFocus);
  focusFallback.current = fallbackFocus;
  const generation = useRef(0);
  const action = useRef<AbortController | undefined>(undefined);
  const requested = useRef(requestedKey);
  requested.current = requestedKey;
  const rowIds = useRef(new WeakMap<NoteDraft, string>());
  const rowId = (draft: NoteDraft) => {
    let id = rowIds.current.get(draft);
    if (!id) {
      id = uniqueId();
      rowIds.current.set(draft, id);
    }
    return id;
  };
  const [drafts, setDrafts] = useState<NoteDraft[]>([]);
  const [selected, setSelected] = useState<NoteDraft>();
  const [scope, setScope] = useState(workspaceId);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    setError('');
    try {
      try {
        await preparation.current();
      } catch (error) {
        if (ticket === generation.current)
          setError(
            `${error instanceof Error ? error.message : '目前編輯內容尚未暫存。'} 以下仍可查閱先前保存的版本。`
          );
      }
      const all = await store.list();
      if (ticket === generation.current) {
        setDrafts(all);
        setSelected(
          (current) =>
            current ?? all.find((draft) => draft.key === requested.current)
        );
      }
    } catch (error) {
      if (ticket === generation.current)
        setError(error instanceof Error ? error.message : '無法讀取本機草稿。');
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }, [store]);
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    search.current?.focus();
    void load();
    return () => {
      generation.current++;
      action.current?.abort();
      dialog.current?.close();
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        previous.getClientRects().length > 0
      )
        previous.focus();
      else focusFallback.current();
    };
  }, [load]);
  const rows = draftInventory(drafts, pages, scope).filter(({ draft }) =>
    [title(draft), draft.path, draft.page, draft.markdown]
      .join('\n')
      .normalize('NFKC')
      .toLowerCase()
      .includes(query.trim().normalize('NFKC').toLowerCase())
  );
  const selectedRow = selected
    ? draftInventory([selected], pages, '*')[0]
    : undefined;
  const changed =
    selected && !drafts.some((draft) => sameDraftSnapshot(draft, selected));
  const exportDraft = () => {
    if (!selected) return;
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              exportedAt: new Date().toISOString(),
              draft: selected,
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
    link.download = `local-draft-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setMessage('已送出完整草稿備份下載，包含原始基準、待確認請求及合併提案。');
  };
  const discard = async () => {
    if (!selected || busy || selected.key === activeKey) return;
    if (
      !window.confirm(
        `移除此裝置的「${title(selected)}」這一份草稿？\n\n包含它的待確認紀錄與合併提案；其他分頁版本、MDX 來源及公開快照不會變更。建議先下載完整備份。`
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      if (!(await store.deleteIf(selected)))
        throw new Error(
          '這份草稿已變更或被移除，未刪除較新的內容；請重新整理後再選取。'
        );
      setSelected(undefined);
      setMessage('已移除選定的本機草稿，MDX 來源沒有變更。');
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : '無法移除草稿。');
    } finally {
      setBusy(false);
    }
  };
  const resume = async () => {
    if (!selected || busy || action.current || selected.key === activeKey)
      return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setError('');
    try {
      if (
        (await onResume(selected, controller.signal)) &&
        !controller.signal.aborted
      )
        onClose();
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error
            ? error.message
            : '無法載入草稿，原資料仍保留。'
        );
    } finally {
      if (action.current === controller) action.current = undefined;
      setBusy(false);
    }
  };
  return createPortal(
    <dialog
      ref={dialog}
      className="cms-local-drafts"
      aria-labelledby="local-drafts-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
        if (event.key !== 'Tab') return;
        const controls = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [tabindex="0"]'
          ),
        ].filter((element) => element.getClientRects().length > 0);
        const first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <h2 id="local-drafts-title">本機草稿</h2>
          <p>
            只保存在這個瀏覽器。來源檔案遺失也可預覽與備份；不會自動寫回或發布。
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="關閉本機草稿">
          關閉
        </button>
      </header>
      <div className="cms-local-drafts-tools">
        <input
          ref={search}
          type="search"
          aria-label="搜尋本機草稿"
          placeholder="搜尋標題、路徑或正文"
          value={query}
          disabled={busy}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          aria-label="草稿所屬工作區"
          value={scope}
          disabled={busy}
          onChange={(event) => {
            setScope(event.target.value);
            setSelected(undefined);
          }}
        >
          <option value="*">所有工作區</option>
          {[
            ...new Set([
              ...workspaces.map((workspace) => workspace.id),
              ...drafts.map((draft) => draft.workspaceId),
            ]),
          ].map((id) => (
            <option key={id} value={id}>
              {workspaces.find((workspace) => workspace.id === id)?.name ?? id}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={loading || busy}
          onClick={() => void load()}
        >
          重新讀取草稿
        </button>
      </div>
      {store.isPersistent?.() === false && (
        <p role="alert">
          瀏覽器儲存不可用，目前只能讀取此分頁的記憶體草稿；請立即下載備份。
        </p>
      )}
      {loading && <p role="status">正在讀取本機草稿…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="cms-local-drafts-body">
        <nav aria-label="本機草稿版本">
          {!loading && !rows.length && <p>沒有符合的本機草稿。</p>}
          <ul>
            {rows.map(({ draft, state }) => (
              <li key={rowId(draft)}>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={
                    selected !== undefined && sameDraftSnapshot(draft, selected)
                  }
                  onClick={() => {
                    setSelected(draft);
                    setMessage('');
                    setError('');
                  }}
                >
                  <strong>{title(draft)}</strong>
                  <span>{draftSourceLabels[state]}</span>
                  <small>
                    {draft.updatedAt} · {draft.session}
                  </small>
                  {(draft.retained ||
                    draft.pendingSave !== undefined ||
                    draft.mergeDraft !== undefined ||
                    draft.recoveryCopy !== undefined) && (
                    <small>
                      {[
                        draft.retained && '保留版本',
                        draft.pendingSave !== undefined && '待確認儲存',
                        draft.mergeDraft !== undefined && '合併提案',
                        draft.recoveryCopy !== undefined && '私人另存紀錄',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <section aria-label="草稿預覽">
          {selected && selectedRow ? (
            <>
              <h3>{title(selected)}</h3>
              <p>
                {draftSourceLabels[selectedRow.state]} ·{' '}
                {selected.path || '尚未有檔案路徑'}
              </p>
              {selectedRow.replacedPath && (
                <p role="alert">
                  原路徑現在屬於另一個頁面 ID，不能把它當作這份草稿的來源。
                </p>
              )}
              {changed && (
                <p role="alert">
                  清單中的版本已變更。下方仍是你選取的快照，可先備份，再重新選取最新版本。
                </p>
              )}
              <p>
                以上來源狀態來自目前頁面清單。載入前會重新核對來源；是否接續儲存依版本與復原狀態判斷。
              </p>
              {selected.offlineEdit !== undefined && (
                <p>
                  離線草稿載入後，基準相同時會接續工作區自動儲存；遠端版本不同則停在比較，不會直接寫回。原草稿留到伺服器確認後才退役。
                </p>
              )}
              <pre role="region" tabIndex={0} aria-label="草稿 MDX 原始碼">
                {selected.markdown}
              </pre>
              <details>
                <summary>完整草稿資料（含未知屬性與待確認紀錄）</summary>
                <pre role="region" tabIndex={0} aria-label="完整草稿 JSON">
                  {JSON.stringify(selected, null, 2)}
                </pre>
              </details>
              {pendingOfflineAttachments(selected) && (
                <p role="alert">
                  離線附件尚未全部確認，請回離線草稿完成上傳；原文與附件佇列仍保留。
                </p>
              )}
              <div className="cms-local-drafts-actions">
                <button
                  type="button"
                  disabled={
                    busy ||
                    loading ||
                    changed ||
                    selected.key === activeKey ||
                    pendingOfflineAttachments(selected)
                  }
                  onClick={() => void resume()}
                >
                  {busy ? '正在核對來源…' : '載入這份草稿'}
                </button>
                <button type="button" onClick={exportDraft}>
                  下載完整草稿備份
                </button>
                <button
                  type="button"
                  disabled={busy || selected.key === activeKey || changed}
                  onClick={() => void discard()}
                >
                  移除此份本機草稿
                </button>
              </div>
              {selected.key === activeKey && (
                <p>這份草稿仍在編輯中，請先離開文件再移除。</p>
              )}
            </>
          ) : (
            <p>
              選取一份草稿查看原始碼與完整資料；不同分頁與保留版本分開列出。
            </p>
          )}
        </section>
      </div>
    </dialog>,
    document.body
  );
}
