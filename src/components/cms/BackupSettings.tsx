import { useEffect, useState } from 'react';
import { PreferenceRow } from './PreferencesSettings';

type Frequency = 'off' | '6h' | 'daily' | 'weekly';
type Status = {
  settings: { frequency: Frequency; keep: number; destination: string };
  keepOptions: number[];
  destinationFound: boolean;
  backups: { name: string; createdAt: string; files: number; bytes: number }[];
  running: boolean;
  last?: { at: string; ok: boolean; message: string };
};

const FREQUENCY_LABELS: Record<Frequency, string> = {
  off: '關閉',
  '6h': '每 6 小時',
  daily: '每天',
  weekly: '每週',
};
const when = (value: string) =>
  new Date(value).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const size = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(2)} GB`
    : `${Math.round(bytes / 1e6)} MB`;

/** 備份: copies of the whole workspace into a folder such as Synology Drive. */
export function BackupSettings() {
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState('');
  const request = async (method = 'GET', body?: unknown, path = '') => {
    const response = await fetch(`/api/workspace/backup${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? '讀取備份狀態失敗');
    setStatus(result);
    return result as Status;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on open.
  useEffect(() => {
    void request().catch((error) => setMessage(error.message));
  }, []);
  // While a backup runs, check again every few seconds.
  // biome-ignore lint/correctness/useExhaustiveDependencies: polls on running only.
  useEffect(() => {
    if (!status?.running) return;
    const timer = setInterval(() => void request().catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [status?.running]);
  const save = (patch: Partial<Status['settings']>) =>
    void request('PUT', patch)
      .then(() => setMessage('已儲存'))
      .catch((error) => setMessage(error.message));
  if (!status) return <p role="status">{message || '載入中…'}</p>;
  const { settings } = status;
  const latest = status.backups[0];
  return (
    <div className="notes-prefs">
      <p>
        把整個工作區（筆記、日記、照片與影片、帳本、歷史版本、AI
        對話與已發布的文章）複製成一份新的資料夾。放在 Synology Drive
        裡就會同步到 NAS。每份都會逐檔核對；密碼、金鑰與可重建的索引不在備份裡。
      </p>
      <PreferenceRow
        title="自動備份"
        hint="筆記伺服器開著時才會備份；距離上一份超過這段時間就做一份新的。"
      >
        <select
          aria-label="自動備份"
          value={settings.frequency}
          onChange={(event) =>
            save({ frequency: event.target.value as Frequency })
          }
        >
          {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((key) => (
            <option key={key} value={key}>
              {FREQUENCY_LABELS[key]}
            </option>
          ))}
        </select>
      </PreferenceRow>
      <PreferenceRow title="保留份數" hint="超過的舊備份會刪除，最新的留下。">
        <select
          aria-label="保留份數"
          value={settings.keep}
          onChange={(event) => save({ keep: Number(event.target.value) })}
        >
          {status.keepOptions.map((count) => (
            <option key={count} value={count}>
              最近 {count} 份
            </option>
          ))}
        </select>
      </PreferenceRow>
      <PreferenceRow
        title="備份位置"
        hint={
          status.destinationFound
            ? settings.destination
            : `找不到 ${settings.destination}，請先建立這個資料夾`
        }
      >
        <button
          type="button"
          disabled={status.running || !status.destinationFound}
          onClick={() =>
            void request('POST', {}, '/run').catch((error) =>
              setMessage(error.message)
            )
          }
        >
          {status.running ? '備份中…' : '立即備份'}
        </button>
      </PreferenceRow>
      {status.last && (
        <p role={status.last.ok ? 'status' : 'alert'}>
          {when(status.last.at)}：{status.last.ok ? '完成' : '失敗'}，
          {status.last.message}
        </p>
      )}
      <section className="notes-passkeys" aria-label="已完成的備份">
        <h2>已完成的備份</h2>
        {status.backups.length ? (
          <ul>
            {status.backups.map((entry) => (
              <li key={entry.name}>
                {when(entry.createdAt)}・{entry.files} 個檔案・
                {size(entry.bytes)}
              </li>
            ))}
          </ul>
        ) : (
          <p>還沒有備份。</p>
        )}
      </section>
      <section className="notes-passkeys" aria-label="還原">
        <h2>還原</h2>
        <p>
          還原會建立一個新的工作區資料夾，不會覆蓋現在的筆記。在 Mac
          的終端機、專案資料夾裡執行（以最新一份
          {latest ? `，${when(latest.createdAt)}` : ''} 為例）：
        </p>
        <pre>
          <code>
            {
              'rtk npm run workspace:backup -- restore --from latest --to ~/notes-restored --offline'
            }
          </code>
        </pre>
        <p>
          完成後依 <code>docs/workspace-backup.md</code>{' '}
          的步驟核對，再決定是否改用還原的資料夾。
        </p>
      </section>
      <p role="status">{message}</p>
    </div>
  );
}
