import { useEffect, useRef, useState } from 'react';
import { type AiPublicSettings, describeAiStatus } from './ai-status';
import { CardCacheSettings } from './CardCacheSettings';
import { type ModelOption, ModelPicker } from './ModelPicker';
import { NotesPwaSettings } from './NotesPwaSettings';

type Settings = AiPublicSettings & {
  systemPrompt: string;
  timeoutSeconds: number;
};
/** Carries the server's structured error code, e.g. auth_failed. */
export class AiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
  }
}
const KEY_HINTS = {
  official: 'OpenAI 官方 API 必須填寫金鑰。',
  local: '本機服務通常不需要金鑰，可留白。',
  compatible: '依服務需求填寫；不需要認證的閘道可留白。',
} as const;
/** Only for the hint while editing; the server decides the saved provider. */
function draftProvider(endpoint: string) {
  try {
    const host = new URL(endpoint).hostname.replace(/^\[|\]$/g, '');
    if (host === 'api.openai.com') return 'official';
    if (
      /^(localhost|::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
        host
      ) ||
      host.endsWith('.local')
    )
      return 'local';
  } catch {
    /* Invalid URLs are reported on save. */
  }
  return 'compatible';
}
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
  if (!response.ok)
    throw new AiRequestError(
      data.error || '請求失敗',
      response.status,
      data.code
    );
  return data;
}
export function ServerSettings({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<'ai' | 'cards' | 'pwa'>('ai');
  const [settings, setSettings] = useState<Settings>();
  const [key, setKey] = useState('');
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const modelsRequest = useRef<AbortController | null>(null);
  // Lists models for the endpoint and key being edited, not only saved ones.
  const loadModels = (current: Settings | undefined = settings) => {
    if (!current?.endpoint) return;
    modelsRequest.current?.abort();
    const abort = new AbortController();
    modelsRequest.current = abort;
    setModelsLoading(true);
    setModelsError('');
    aiRequest<{ models: ModelOption[] }>(
      'ai/models',
      { endpoint: current.endpoint, apiKey: key, clearApiKey: clear },
      abort.signal
    )
      .then((result) => {
        if (!abort.signal.aborted) setModels(result.models);
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          setModels(null);
          setModelsError(error.message);
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setModelsLoading(false);
      });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on open.
  useEffect(() => {
    dialog.current?.showModal();
    const abort = new AbortController();
    aiRequest<Settings>('settings', undefined, abort.signal)
      .then((loaded) => {
        setSettings(loaded);
        // Saved settings already name a provider: offer its models at once.
        if (loaded.endpoint) loadModels(loaded);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setMessage(error.message);
      });
    return () => {
      abort.abort();
      controller.current?.abort();
      modelsRequest.current?.abort();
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
          {(
            [
              ['ai', 'AI 助手'],
              ['cards', '卡片快取'],
              ['pwa', '主畫面 App'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="notes-settings-tab"
              aria-current={page === id ? 'page' : undefined}
              onClick={() => setPage(id)}
            >
              {label}
            </button>
          ))}
          <small>
            {page === 'pwa'
              ? '此裝置與目前網址'
              : '這台筆記伺服器：所有工作區共用'}
          </small>
        </nav>
        <section className="notes-settings-content">
          <header>
            <h1 id="server-settings-title">
              {page === 'ai'
                ? 'AI 助手'
                : page === 'cards'
                  ? '卡片快取'
                  : '主畫面 App'}
            </h1>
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
          {page === 'pwa' ? (
            <NotesPwaSettings />
          ) : page === 'cards' ? (
            <CardCacheSettings />
          ) : (
            <>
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
                        placeholder="從下方清單選擇，或輸入服務提供的模型 ID"
                        onChange={(event) =>
                          update({ model: event.target.value })
                        }
                      />
                    </label>
                    <ModelPicker
                      value={settings.model}
                      models={models}
                      loading={modelsLoading}
                      error={modelsError}
                      onPick={(id) => update({ model: id })}
                      onReload={() => loadModels()}
                    />
                    <label>
                      API 金鑰
                      <input
                        type="password"
                        aria-label="API 金鑰"
                        autoComplete="new-password"
                        value={key}
                        placeholder={
                          settings.hasApiKey ? '已儲存；留白保留原金鑰' : ''
                        }
                        onChange={(event) => {
                          setKey(event.target.value);
                          setClear(false);
                          setChanged(true);
                        }}
                      />
                      <small>
                        {KEY_HINTS[draftProvider(settings.endpoint)]}
                      </small>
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
                    <label className="notes-setting-toggle">
                      <input
                        type="checkbox"
                        checked={settings.allowEdits === true}
                        onChange={(event) =>
                          update({ allowEdits: event.target.checked })
                        }
                      />
                      允許 AI 對話直接修改筆記
                    </label>
                    <small className="notes-setting-hint">
                      開啟後，AI 可在對話範圍內直接修改、新增筆記（MDX
                      檔），不再先提出建議；每次修改都會留下版本，可在對話中還原。不會發布或上線。
                    </small>
                    {settings.allowEdits && (
                      <label className="notes-setting-toggle">
                        <input
                          type="checkbox"
                          checked={settings.commitEdits === true}
                          onChange={(event) =>
                            update({ commitEdits: event.target.checked })
                          }
                        />
                        每次 AI 修改後自動提交到工作區 Git（ai: 標題）
                      </label>
                    )}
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
                    {!changed && (
                      <p
                        className="notes-ai-connection"
                        data-tone={describeAiStatus(settings).tone}
                      >
                        連線狀態：
                        <strong>{describeAiStatus(settings).label}</strong>{' '}
                        {describeAiStatus(settings).detail}
                      </p>
                    )}
                    <div className="notes-ai-actions">
                      <button type="submit">
                        {busy ? '處理中…' : '儲存設定'}
                      </button>
                      <button
                        type="button"
                        disabled={
                          changed ||
                          (settings.configuration ?? 'configured') !==
                            'configured'
                        }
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
                              error instanceof Error
                                ? error.message
                                : String(error)
                            );
                          } finally {
                            // Reload the recorded result for this settings revision.
                            await aiRequest<Settings>('settings')
                              .then((latest) =>
                                setSettings((current) =>
                                  current?.revision === latest.revision
                                    ? { ...current, check: latest.check }
                                    : current
                                )
                              )
                              .catch(() => {});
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
                金鑰僅儲存在伺服器的私人 JSON 檔；設定與 AI 草稿不會加入公開
                Blog。
              </footer>
            </>
          )}
        </section>
      </div>
    </dialog>
  );
}
