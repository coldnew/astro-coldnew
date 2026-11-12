import { useEffect, useState } from 'react';
import { aiRequest } from './ServerSettings';

type UnusedFile = {
  path: string;
  bytes: number;
  since: number | null;
  removeAt: number | null;
};
type Report = {
  enabled: boolean;
  graceDays: number;
  lastSweep: number | null;
  lastRemoved: { path: string; bytes: number }[];
  files: number;
  bytes: number;
  unused: UnusedFile[];
  unusedBytes: number;
};

const size = (bytes: number) =>
  bytes >= 1e6
    ? `${(bytes / 1e6).toFixed(1)} MB`
    : bytes >= 1e3
      ? `${bytes < 1e4 ? (bytes / 1e3).toFixed(1) : Math.round(bytes / 1e3)} KB`
      : `${bytes} B`;
const day = (time: number) =>
  new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(time));
const when = (time: number) =>
  new Intl.DateTimeFormat('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(time));
const KIND: Record<string, string> = {
  _twitter: 'X 貼文',
  _github: 'GitHub',
  _bookmarks: '書籤',
};

/**
 * Settings › 卡片快取: files fetched for X, GitHub and bookmark cards stay
 * after a card is deleted (for undo and restoring versions) and are
 * removed once nothing has used them for the chosen number of days.
 */
export function CardCacheSettings() {
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    aiRequest<Report>('card-cache', undefined, abort.signal)
      .then(setReport)
      .catch((error) => {
        if (!abort.signal.aborted) setMessage(error.message);
      });
    return () => abort.abort();
  }, []);
  const save = async (
    patch: Partial<Pick<Report, 'enabled' | 'graceDays'>>
  ) => {
    // The control shows the choice at once; a failed save puts it back.
    const previous = report;
    setReport((current) => current && { ...current, ...patch });
    setBusy(true);
    setMessage('');
    try {
      setReport(await aiRequest<Report>('card-cache', patch));
      setMessage('設定已儲存');
    } catch (error) {
      setReport(previous);
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const sweep = async () => {
    setBusy(true);
    setMessage('檢查中…');
    try {
      const result = await aiRequest<{
        removed: { path: string; bytes: number }[];
        report: Report;
      }>('card-cache/sweep', {});
      setReport(result.report);
      setMessage(
        result.removed.length
          ? `已清除 ${result.removed.length} 個檔案（${size(result.removed.reduce((sum, item) => sum + item.bytes, 0))}）`
          : '檢查完成，沒有到期需要清除的檔案'
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p>
        X 貼文、GitHub
        與書籤卡片的頭像、圖片和影片會存一份在工作區，多張卡片共用。刪除卡片後檔案會先保留，方便復原或還原版本；沒有任何筆記、垃圾桶、版本紀錄、備份或已發布快照使用滿保留天數後，才會清除。
      </p>
      {report && (
        <fieldset disabled={busy} className="notes-card-cache">
          <p className="notes-card-cache-summary">
            共 <strong>{report.files}</strong> 個檔案（{size(report.bytes)}
            ），其中 <strong>{report.unused.length}</strong> 個目前沒有使用（
            {size(report.unusedBytes)}）。
          </p>
          <label className="notes-setting-toggle">
            <input
              type="checkbox"
              checked={report.enabled}
              onChange={(event) => void save({ enabled: event.target.checked })}
            />
            自動清除沒有使用的卡片檔案
          </label>
          <label>
            沒有使用多久後清除
            <select
              aria-label="沒有使用多久後清除"
              value={report.graceDays}
              onChange={(event) =>
                void save({ graceDays: Number(event.target.value) })
              }
            >
              <option value={7}>7 天</option>
              <option value={30}>30 天</option>
              <option value={90}>90 天</option>
            </select>
            <small>
              每天檢查一次；清除前會再確認一次沒有使用。工作區 Git
              仍保有已提交的檔案。
            </small>
          </label>
          {report.unused.length > 0 && (
            <div className="notes-card-cache-list">
              <strong>沒有使用的檔案</strong>
              <ul>
                {report.unused.slice(0, 20).map((item) => (
                  <li key={item.path}>
                    <span>
                      {KIND[item.path.split('/')[0]] ?? '卡片'} ·{' '}
                      <code title={item.path}>
                        {item.path.split('/')[1].slice(0, 10)}…
                      </code>{' '}
                      · {size(item.bytes)}
                    </span>
                    <small>
                      {item.removeAt === null
                        ? '下次檢查起開始計算'
                        : report.enabled
                          ? `${day(item.removeAt)} 清除`
                          : '自動清除已關閉'}
                    </small>
                  </li>
                ))}
              </ul>
              {report.unused.length > 20 && (
                <small>還有 {report.unused.length - 20} 個…</small>
              )}
            </div>
          )}
          <div className="notes-ai-actions">
            <button type="button" onClick={() => void sweep()}>
              {busy ? '處理中…' : '立即檢查'}
            </button>
            <small>
              {report.lastSweep
                ? `上次檢查：${when(report.lastSweep)}`
                : '尚未檢查過'}
            </small>
          </div>
        </fieldset>
      )}
      <p role="status">{message || (!report ? '載入中…' : '')}</p>
    </>
  );
}
