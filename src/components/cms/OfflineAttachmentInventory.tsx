import { useEffect, useState } from 'react';
import { downloadAttachment } from './OfflineAttachmentPanel';
import {
  clearUnreferencedAttachments,
  listQueuedAttachments,
  type QueuedAttachmentSummary,
} from './offline-attachment-store';
export function OfflineAttachmentInventory({ locked }: { locked: boolean }) {
  const [items, setItems] = useState<QueuedAttachmentSummary[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = async () => {
    setItems(await listQueuedAttachments());
    setLoaded(true);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh after editor operations.
  useEffect(() => {
    if (!locked && opened)
      void load().catch(() => setMessage('無法讀取附件佇列，原紀錄未清除。'));
  }, [locked, opened]);
  return (
    <details onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>此裝置的待傳／保留附件（{loaded ? items.length : '…'}）</summary>
      <p>
        約{' '}
        {(
          items.reduce((sum, item) => sum + item.size, 0) /
          1024 /
          1024
        ).toFixed(2)}{' '}
        MiB。閱讀副本、草稿與附件佇列分開保留；瀏覽器清除裝置資料可能使全部消失，請另行備份。
      </p>
      <p>
        仍與草稿關聯的檔案不會清除（包括參照寫入失敗時獨立保留的檔案）。附件已上傳也會保留原檔，直到正文同步完成、草稿不再參照後，由你明確清除。
      </p>
      <button
        type="button"
        disabled={locked || busy}
        onClick={() =>
          void load().catch(() => setMessage('無法重新讀取附件佇列。'))
        }
      >
        重新讀取保留附件
      </button>
      <details>
        <summary>清除不再與草稿關聯的附件</summary>
        <button
          type="button"
          disabled={locked || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const removed = await clearUnreferencedAttachments();
              await load();
              setMessage(
                `已清除 ${removed} 個未被參照的附件；仍被草稿使用的檔案保留。`
              );
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : '無法清除附件，原檔仍保留。'
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          確認清除未被參照的附件
        </button>
      </details>
      {message && <p role="status">{message}</p>}
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.name} · {item.page} · {(item.size / 1024 / 1024).toFixed(2)}{' '}
            MiB{' '}
            <button
              type="button"
              onClick={() =>
                void downloadAttachment(item).catch((error) =>
                  setMessage(error.message)
                )
              }
            >
              下載保留附件：{item.name}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
