import { useEffect, useRef, useState } from 'react';

type Settings = {
  enabled: boolean;
  endpoint: string;
  model: string;
  systemPrompt: string;
  timeoutSeconds: number;
  hasApiKey: boolean;
  revision: string;
};
export async function aiRequest<T>(
  route: string,
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(`/api/workspace/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '請求失敗');
  return data;
}
export function ServerSettings({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<Settings>();
  const [key, setKey] = useState('');
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
    const abort = new AbortController();
    aiRequest<Settings>('settings', undefined, abort.signal)
      .then(setSettings)
      .catch((error) => {
        if (!abort.signal.aborted) setMessage(error.message);
      });
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, []);
  const update = (patch: Partial<Settings>) => {
    setSettings((current) => current && { ...current, ...patch });
    setChanged(true);
    setMessage('');
  };
  return (
    <dialog
      ref={dialog}
      className="notes-settings-dialog"
      aria-labelledby="server-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy && (!changed || window.confirm('放棄尚未儲存的伺服器設定？')))
          onClose();
      }}
    >
      <div className="notes-settings-layout">
        <nav aria-label="設定分類">
          <strong>設定</strong>
          <span aria-current="page">AI 助手</span>
          <small>
            這台筆記伺服器
            <br />
            所有工作區共用
          </small>
        </nav>
        <section className="notes-settings-content">
          <header>
            <h1 id="server-settings-title">AI 助手</h1>
            <button
              type="button"
              aria-label="關閉伺服器設定"
              disabled={busy}
              onClick={() => {
                if (!changed || window.confirm('放棄尚未儲存的伺服器設定？'))
                  onClose();
              }}
            >
              ✕
            </button>
          </header>
          <p>
            連接你的模型服務，協助整理與撰寫私人筆記。只在你按下產生時傳送指定內容。
          </p>
          {settings && (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setMessage('');
                try {
                  setSettings(
                    await aiRequest<Settings>('settings', {
                      ...settings,
                      apiKey: key,
                      clearApiKey: clear,
                    })
                  );
                  setKey('');
                  setClear(false);
                  setChanged(false);
                  setMessage('設定已儲存');
                } catch (error) {
                  setMessage(
                    error instanceof Error ? error.message : String(error)
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset disabled={busy}>
                <label className="notes-setting-toggle">
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(event) =>
                      update({ enabled: event.target.checked })
                    }
                  />
                  啟用 AI 助手
                </label>
                <label>
                  Chat Completions API 網址
                  <input
                    type="url"
                    aria-label="Chat Completions API 網址"
                    required
                    value={settings.endpoint}
                    onChange={(event) =>
                      update({ endpoint: event.target.value })
                    }
                  />
                  <small>
                    填入完整端點，例如
                    https://api.openai.com/v1/chat/completions，或本機相容服務的
                    /v1/chat/completions。
                  </small>
                </label>
                <label>
                  模型名稱
                  <input
                    required={settings.enabled}
                    value={settings.model}
                    placeholder="服務提供的模型 ID"
                    onChange={(event) => update({ model: event.target.value })}
                  />
                </label>
                <label>
                  API 金鑰
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={key}
                    placeholder={
                      settings.hasApiKey
                        ? '已儲存；留白保留原金鑰'
                        : '本機服務可留白'
                    }
                    onChange={(event) => {
                      setKey(event.target.value);
                      setClear(false);
                      setChanged(true);
                    }}
                  />
                </label>
                {settings.hasApiKey && (
                  <label className="notes-setting-toggle">
                    <input
                      type="checkbox"
                      checked={clear}
                      onChange={(event) => {
                        setClear(event.target.checked);
                        setChanged(true);
                        if (event.target.checked) setKey('');
                      }}
                    />
                    清除已儲存金鑰
                  </label>
                )}
                <label>
                  助手指令
                  <textarea
                    rows={4}
                    value={settings.systemPrompt}
                    onChange={(event) =>
                      update({ systemPrompt: event.target.value })
                    }
                  />
                </label>
                <label>
                  請求逾時（秒）
                  <input
                    type="number"
                    min={5}
                    max={180}
                    required
                    value={settings.timeoutSeconds}
                    onChange={(event) =>
                      update({ timeoutSeconds: Number(event.target.value) })
                    }
                  />
                </label>
                <div className="notes-ai-actions">
                  <button type="submit">{busy ? '處理中…' : '儲存設定'}</button>
                  <button
                    type="button"
                    disabled={changed || !settings.enabled}
                    onClick={async () => {
                      setBusy(true);
                      setMessage('測試連線中…');
                      controller.current = new AbortController();
                      try {
                        await aiRequest(
                          'ai/test',
                          {},
                          controller.current.signal
                        );
                        setMessage('連線成功，模型已回覆');
                      } catch (error) {
                        setMessage(
                          error instanceof Error ? error.message : String(error)
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    測試已儲存的連線
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          <p role="status">{message || (!settings ? '載入設定中…' : '')}</p>
          <footer>
            金鑰僅儲存在伺服器的私人 JSON 檔；設定與 AI 草稿不會加入公開 Blog。
          </footer>
        </section>
      </div>
    </dialog>
  );
}
