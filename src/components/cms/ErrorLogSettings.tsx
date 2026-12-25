import { useEffect, useState } from 'react';
import { aiRequest } from './ServerSettings';

type Entry = {
  time: string;
  source: 'server' | 'client';
  message: string;
  status?: number;
  method?: string;
  path?: string;
  stack?: string;
  page?: string;
  agent?: string;
};

/** 錯誤紀錄: failed requests on this server and errors in the app. */
export function ErrorLogSettings() {
  const [entries, setEntries] = useState<Entry[]>();
  const [message, setMessage] = useState('');
  const load = (signal?: AbortSignal) =>
    aiRequest<{ entries: Entry[] }>('error-log', undefined, signal)
      .then((result) => setEntries(result.entries))
      .catch((error) => {
        if (!signal?.aborted) setMessage(error.message);
      });
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on open.
  useEffect(() => {
    const abort = new AbortController();
    void load(abort.signal);
    return () => abort.abort();
  }, []);
  const clear = async () => {
    if (!window.confirm('清除所有錯誤紀錄？')) return;
    const response = await fetch('/api/workspace/error-log', {
      method: 'DELETE',
    });
    if (response.ok) setEntries([]);
    else setMessage('清除失敗');
  };
  return (
    <>
      <p>
        這台伺服器上失敗的請求（上傳、儲存、AI、部署…）和 App 裡發生的錯誤，包括
        iPhone 上的。登入、找不到頁面與儲存衝突不算失敗。最多保留 500
        筆，只存在這台電腦。
      </p>
      <div className="notes-error-log-actions">
        <button type="button" onClick={() => void load()}>
          重新整理
        </button>
        <button
          type="button"
          disabled={!entries?.length}
          onClick={() => void clear()}
        >
          清除
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
      {entries &&
        (entries.length ? (
          <ul className="notes-error-log" aria-label="錯誤紀錄">
            {entries.map((entry, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: entries never reorder while shown.
              <li key={index}>
                <details>
                  <summary>
                    <span className="notes-error-log-meta">
                      <time dateTime={entry.time}>
                        {new Date(entry.time).toLocaleString('zh-TW', {
                          month: 'numeric',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </time>
                      <span data-source={entry.source}>
                        {entry.source === 'server' ? '伺服器' : 'App'}
                      </span>
                      {entry.status && <span>{entry.status}</span>}
                    </span>
                    <span className="notes-error-log-message">
                      {entry.message}
                    </span>
                  </summary>
                  <dl>
                    {entry.path && (
                      <>
                        <dt>請求</dt>
                        <dd>
                          {entry.method} {entry.path}
                        </dd>
                      </>
                    )}
                    {entry.page && (
                      <>
                        <dt>頁面</dt>
                        <dd>{entry.page}</dd>
                      </>
                    )}
                    {entry.agent && (
                      <>
                        <dt>裝置</dt>
                        <dd>{entry.agent}</dd>
                      </>
                    )}
                  </dl>
                  {entry.stack && <pre>{entry.stack}</pre>}
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p>沒有失敗紀錄。</p>
        ))}
    </>
  );
}
