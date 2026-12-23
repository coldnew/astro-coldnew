import { useEffect, useState } from 'react';
import { aiRequest } from './ServerSettings';

type Settings = {
  autoSync: boolean;
  tiingoKey: 'settings' | 'environment' | 'none';
  /** The last daily update since the server started. */
  lastAuto?: {
    at: string;
    workspaces: { workspace: string; prices: string; rates: string }[];
  } | null;
  /** The last daily ledger commit to the workspace repository. */
  lastBackup?: { at: string; state: string; message: string } | null;
};

const KEY_STATE: Record<Settings['tiingoKey'], string> = {
  settings: '已設定（存在這台伺服器）',
  environment: '使用伺服器環境變數 TIINGO_API_KEY',
  none: '尚未設定：美股不會更新',
};

/**
 * 設定 → 行情: where closing prices come from. The Tiingo key is written
 * to the server (owner-only, outside backups) and never shown again.
 */
export function MarketSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    aiRequest<Settings>('market/settings')
      .then(setSettings)
      .catch((error) => setMessage(error.message));
    aiRequest<{ workspaces: { id: string; name: string }[] }>('workspaces')
      .then(({ workspaces }) =>
        setNames(Object.fromEntries(workspaces.map((w) => [w.id, w.name])))
      )
      .catch(() => {});
  }, []);
  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    setMessage('');
    try {
      setSettings(await aiRequest<Settings>('market/settings', body));
      setKey('');
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await aiRequest<{ date: string }>(
        'market/settings/test',
        {}
      );
      setMessage(`連線成功：已取得 SPY ${result.date} 收盤價`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p>
        理財的觀察清單與持股使用收盤價：台股來自臺灣證券交易所（不需設定），美股來自
        Tiingo。只會送出股票代號，不會送出帳本內容。
      </p>
      {settings && (
        <>
          <form
            aria-label="Tiingo 金鑰"
            onSubmit={(event) => {
              event.preventDefault();
              if (key.trim())
                void save({ tiingoApiKey: key }, 'Tiingo 金鑰已儲存');
            }}
          >
            <fieldset disabled={busy}>
              <p>
                Tiingo 金鑰：<strong>{KEY_STATE[settings.tiingoKey]}</strong>
              </p>
              <label>
                {settings.tiingoKey === 'settings'
                  ? '更換 Tiingo API 金鑰'
                  : 'Tiingo API 金鑰'}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                />
                <small>
                  在 tiingo.com 註冊後於帳戶的 API
                  頁面取得。免費方案限個人使用，因此美股價格只用於私人理財，不會出現在公開文章。
                </small>
              </label>
              <div className="notes-ai-actions">
                <button
                  type="submit"
                  className="notes-ai-primary-btn"
                  disabled={!key.trim()}
                >
                  儲存金鑰
                </button>
                <button
                  type="button"
                  disabled={settings.tiingoKey === 'none'}
                  onClick={() => void test()}
                >
                  測試連線
                </button>
                {settings.tiingoKey === 'settings' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('清除儲存的 Tiingo 金鑰？'))
                        void save(
                          { clearTiingoKey: true },
                          '已清除 Tiingo 金鑰'
                        );
                    }}
                  >
                    清除金鑰
                  </button>
                )}
              </div>
            </fieldset>
          </form>
          <label className="notes-setting-toggle">
            <input
              type="checkbox"
              checked={settings.autoSync}
              disabled={busy}
              onChange={(event) =>
                void save(
                  { autoSync: event.target.checked },
                  event.target.checked
                    ? '已開啟每日自動同步'
                    : '已關閉每日自動同步'
                )
              }
            />
            <span>
              每日自動同步收盤價
              <small className="notes-workspace-feature-hint">
                每個交易日
                14:30（台北）之後，對有關注清單或持股的工作區同步一次台股當日與美股前一晚的收盤價、補一段歷史價格，並更新外幣帳戶的匯率（理財示範除外）。關閉後可在理財的「更新收盤價」手動同步。
              </small>
            </span>
          </label>
          <section aria-label="上次每日更新" className="notes-market-last">
            <h4>上次每日更新</h4>
            {settings.lastAuto ? (
              <>
                <p>
                  {new Date(settings.lastAuto.at).toLocaleString('zh-TW', {
                    hour12: false,
                  })}
                </p>
                <ul>
                  {settings.lastAuto.workspaces.map((item) => (
                    <li key={item.workspace}>
                      {names[item.workspace] ?? item.workspace}：
                      {[item.prices, item.rates].filter(Boolean).join('；')}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>伺服器啟動後還沒執行過（每 30 分鐘檢查一次）。</p>
            )}
            <p>
              帳本備份（工作區 Git，每天一次）：
              {settings.lastBackup
                ? `${new Date(settings.lastBackup.at).toLocaleString('zh-TW', { hour12: false })} · ${settings.lastBackup.message}`
                : '伺服器啟動後還沒執行過'}
            </p>
          </section>
        </>
      )}
      <p role="status">{message}</p>
    </>
  );
}
