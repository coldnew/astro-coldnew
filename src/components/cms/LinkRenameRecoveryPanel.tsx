import { useCallback, useEffect, useRef, useState } from 'react';

type Item = {
  id: string;
  ownerId: string;
  label: string;
  startedAt: string;
  confirmed: number;
  prepared: number;
  targets: {
    id: string;
    path: string;
    status: 'written' | 'unchanged' | 'changed' | 'missing';
  }[];
};
const states = {
  written: '目前符合最後預期版本',
  unchanged: '目前符合寫入前版本',
  changed: '已有其他變更，請人工核對',
  missing: '目前找不到來源',
};

export function LinkRenameRecoveryPanel({
  workspaceId,
  version,
  onOpen,
}: {
  workspaceId: string;
  version: unknown;
  onOpen: (path: string) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    try {
      const response = await fetch(
        `/api/workspace/link-renames?workspace=${encodeURIComponent(workspaceId)}`,
        { cache: 'no-store', signal: AbortSignal.timeout(30000) }
      );
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? '無法讀取待核對的連結文字更新。');
      if (ticket === generation.current) {
        setItems(payload.items);
        setError('');
      }
    } catch (reason) {
      // Unreachable server (offline, timeout) is not a problem to report here.
      const unreachable =
        reason instanceof Error &&
        ['TypeError', 'TimeoutError', 'AbortError'].includes(reason.name);
      if (ticket === generation.current && !unreachable)
        setError(reason instanceof Error ? reason.message : String(reason));
    }
  }, [workspaceId]);
  useEffect(() => {
    void version;
    void load();
    return () => {
      generation.current++;
    };
  }, [version, load]);
  const review = async (item: Item) => {
    if (
      busyRef.current ||
      !window.confirm(
        '已備份並核對所有來源？停止追蹤只保留紀錄，不會修復連結文字或回復改名。'
      )
    )
      return;
    busyRef.current = true;
    setBusy(true);
    try {
      const response = await fetch('/api/workspace/link-renames/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          id: item.id,
          pageId: item.ownerId,
          workspaceId,
        }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? '停止追蹤尚未確認，請重新讀取核對。');
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  if (!items.length && !error) return null;
  return (
    <aside
      className="cms-db-recovery cms-link-recovery"
      aria-label="待核對的連結文字更新"
    >
      <h2>待核對的連結文字更新</h2>
      <p>
        有改名連帶更新尚未確認全部完成。執行中的操作也可能暫時列在這裡；請先核對來源，不要重送整份舊儲存要求。
      </p>
      <button type="button" disabled={busy} onClick={() => void load()}>
        重新核對連結更新
      </button>
      {error && <p role="alert">{error}</p>}
      {items.map((item) => (
        <details key={item.id}>
          <summary>
            {item.label}（已確認 {item.confirmed}／已準備 {item.prepared}{' '}
            次寫入）
          </summary>
          <p>
            開始時間：{item.startedAt}
            。次數包含改名主頁，不代表整項進度；尚未準備寫入的原範圍也列在下方。連結文字需依目前來源人工核對，清單不會自動繼續改寫。
          </p>
          <ul>
            {item.targets.map((target) => (
              <li key={target.id}>
                <button
                  type="button"
                  disabled={busy || target.status === 'missing'}
                  onClick={() => onOpen(target.path)}
                >
                  {target.path}
                </button>
                ：{states[target.status]}
              </li>
            ))}
          </ul>
          <p>
            核對完成後可停止追蹤；這只保存人工核對紀錄，不代表系統已修復連結文字。
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void review(item)}
          >
            已核對，停止追蹤連結更新
          </button>
        </details>
      ))}
    </aside>
  );
}
