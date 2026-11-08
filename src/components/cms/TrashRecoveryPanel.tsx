import { useCallback, useEffect, useRef, useState } from 'react';

type RecoveryItem = {
  id: string;
  workspaceId: string;
  kind: 'move' | 'purge' | 'restore';
  title: string;
  startedAt: string;
  revision: string;
  busy: boolean;
  canRetry: boolean;
  message: string;
  local: { total: number; missing: number; trashed: number; live: number };
  publications: number;
  pages: {
    id: string;
    title: string;
    path: string;
    state:
      | 'missing'
      | 'moved'
      | 'trashed'
      | 'live'
      | 'restored'
      | 'pending'
      | 'changed';
  }[];
};
const states = {
  missing: '檔案已不存在',
  moved: '已移至其他工作區',
  trashed: '在垃圾桶',
  live: '在工作區',
  restored: '已確認還原',
  pending: '尚在垃圾桶',
  changed: '版本已變更，需檢查',
};
const kinds = { move: '移入垃圾桶', purge: '永久刪除', restore: '還原' };

export function TrashRecoveryPanel({
  workspaceId,
  version,
  onChanged,
  onOpen,
}: {
  workspaceId: string;
  version: unknown;
  onChanged: () => Promise<void>;
  onOpen: (path: string) => void;
}) {
  const [items, setItems] = useState<RecoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const generation = useRef(0);
  const busyRef = useRef(false);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    try {
      const response = await fetch(
        `/api/workspace/trash/recovery?workspace=${encodeURIComponent(workspaceId)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? '無法讀取待處理操作。');
      if (ticket === generation.current) {
        setItems(payload.items);
        setLoadError('');
      }
    } catch (error) {
      if (ticket === generation.current)
        setLoadError(
          error instanceof Error ? error.message : '無法讀取待處理操作。'
        );
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }, [workspaceId]);
  useEffect(() => {
    void version;
    void load();
    return () => {
      generation.current++;
    };
  }, [version, load]);
  const act = async (item: RecoveryItem, action: 'retry' | 'dismiss') => {
    if (busyRef.current) return;
    const question =
      action === 'dismiss'
        ? `隱藏「${item.title}」的待處理紀錄？只變更紀錄，不會還原、刪除或撤回文件。`
        : `繼續「${item.title}」的${kinds[item.kind]}操作？\n\n原範圍 ${item.local.total} 頁：${item.local.trashed} 頁在垃圾桶、${item.local.live} 頁在工作區、${item.local.missing} 頁已不存在。\n${item.kind === 'restore' ? '只還原未變動的原範圍；已確認還原的頁面不再寫入，不發布文件。' : `${item.publications} 個選定快照待撤回；附件保留，線上站點仍需部署。`}\n\n${item.pages.map((page) => `${page.title}（${states[page.state]}）`).join('\n')}`;
    if (!window.confirm(question)) return;
    busyRef.current = true;
    setBusy(item.id);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/workspace/trash/recovery/${action}`, {
        signal: AbortSignal.timeout(30000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: item.id,
          workspaceId,
          revision: item.revision,
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          payload.error ?? payload.message ?? '操作未完成，請重新檢查。'
        );
      setMessage(payload.message);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : '操作未完成，請重新檢查。'
      );
    } finally {
      // Reloading facts does not execute another operation.
      await load();
      try {
        await onChanged();
      } catch {
        setError((current) => current || '清單更新失敗，請重新整理後檢查。');
      }
      busyRef.current = false;
      setBusy('');
    }
  };
  return (
    <section className="cms-trash-results" aria-label="待處理回收操作">
      <h2>待處理操作</h2>
      <p>
        重新整理或重開服務後仍保留。以下是目前磁碟與選定快照狀態，不會自動繼續操作；還原保持私人，公開站點的變更仍需部署。
      </p>
      <button
        type="button"
        disabled={Boolean(busy) || loading}
        onClick={() => void load()}
      >
        重新檢查待處理操作
      </button>
      {loading && <p role="status">正在核對檔案及公開快照…</p>}
      {error && <p role="alert">{error}</p>}
      {loadError && <p role="alert">{loadError}</p>}
      {message && <p role="status">{message}</p>}
      {!loading && !loadError && !items.length && <p>沒有待處理操作。</p>}
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <strong>{item.title}</strong>
            <p>
              {kinds[item.kind]} ·{' '}
              {new Date(item.startedAt).toLocaleString('zh-TW')}
            </p>
            <p>
              本機：{item.local.trashed} 頁在垃圾桶、{item.local.live}{' '}
              頁在工作區、{item.local.missing} 頁已不存在。
              {item.kind !== 'restore' &&
                `公開快照：${item.publications} 個待撤回。`}
            </p>
            <p>{item.message}</p>
            <details>
              <summary>檢查 {item.local.total} 個原始頁面</summary>
              <ul>
                {item.pages.map((page) => (
                  <li key={page.id}>
                    <span>
                      {page.title} · {states[page.state]}
                    </span>
                    {!['missing', 'moved'].includes(page.state) && (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => onOpen(page.path)}
                        aria-label={`檢查 ${page.title}`}
                      >
                        開啟檢查
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
            {item.busy ? (
              <p role="status">這筆操作仍在執行，請稍候再檢查。</p>
            ) : (
              item.canRetry && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void act(item, 'retry')}
                  aria-label={`繼續處理 ${item.title}`}
                >
                  檢查並繼續
                </button>
              )
            )}
            <button
              type="button"
              disabled={Boolean(busy) || item.busy}
              onClick={() => void act(item, 'dismiss')}
              aria-label={`隱藏紀錄 ${item.title}`}
            >
              隱藏紀錄
            </button>
            {busy === item.id && <p role="status">正在處理，請稍候…</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
