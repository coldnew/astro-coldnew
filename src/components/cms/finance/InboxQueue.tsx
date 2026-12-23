import { X } from 'lucide-react';
import { useState } from 'react';
import type { Shared } from './finance-types';
import { message } from './use-finance';
import type { Inbox, InboxItem } from './use-inbox';

const sentAt = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const status = (item: InboxItem) =>
  item.status === 'queued'
    ? '排隊中'
    : item.status === 'working'
      ? 'AI 整理中…'
      : item.status === 'ready'
        ? item.drafts.length
          ? `待確認 ${item.drafts.length} 筆`
          : item.error
        : `失敗（第 ${item.attempts} 次）：${item.error}`;

/**
 * 整理佇列: every sentence and photo handed to the background reader, with
 * when it was sent and where it stands (FIN-AI04).
 */
export function InboxQueue({
  inbox,
  items = inbox.items,
  call,
  label = '整理佇列',
  confirmTarget,
}: {
  inbox: Inbox;
  items?: InboxItem[];
  call: Shared['call'];
  label?: string;
  /** The sheet that holds the cards, for a ready item's 確認 (phone). */
  confirmTarget?: string;
}) {
  const [error, setError] = useState('');
  if (!items.length) return null;
  const act = (route: string, id: string) => {
    setError('');
    void call(route, { id })
      .then(inbox.reload)
      .catch((reason) => setError(message(reason)));
  };
  return (
    <section className="fin-inbox-queue" aria-label={label}>
      <ul className="fin-inbox">
        {items.map((item) => {
          const what = item.photo ? '收據照片' : `「${item.text}」`;
          return (
            <li key={item.id} data-status={item.status}>
              <span>
                {what}
                <small>
                  <time dateTime={item.createdAt}>
                    {sentAt(item.createdAt)}
                  </time>
                  {' · '}
                  {status(item)}
                </small>
                {item.log?.length > 0 && (
                  <details className="fin-inbox-log">
                    <summary>AI 紀錄（{item.log.length} 次）</summary>
                    <ol>
                      {item.log.map((entry) => (
                        <li key={entry.at}>
                          {sentAt(entry.at)} · {(entry.ms / 1000).toFixed(1)} 秒
                          · {entry.error || '成功'}
                          <pre>{entry.reply || '（模型沒有回覆）'}</pre>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </span>
              {item.status === 'ready' &&
                item.drafts.length > 0 &&
                confirmTarget && (
                  <button type="button" popoverTarget={confirmTarget}>
                    確認
                  </button>
                )}
              {item.status === 'failed' && (
                <button
                  type="button"
                  onClick={() => act('/inbox/retry', item.id)}
                >
                  重試
                </button>
              )}
              {item.status !== 'working' && (
                <button
                  type="button"
                  aria-label={`刪除：${item.photo ? '收據照片' : item.text}`}
                  onClick={() => act('/inbox/remove', item.id)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p className="fin-entry-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
