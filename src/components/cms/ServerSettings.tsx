import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { NotePreferences } from '../../lib/note-preferences';
import { type AiPublicSettings, describeAiStatus } from './ai-status';
import { BackupSettings } from './BackupSettings';
import { CardCacheSettings } from './CardCacheSettings';
import { DeploySettings } from './DeploySettings';
import { ErrorLogSettings } from './ErrorLogSettings';
import {
  INLINE_AI_SPACE_EVENT,
  readSpaceTrigger,
  writeSpaceTrigger,
} from './inline-ai';
import { MarketSettings } from './MarketSettings';
import { type ModelOption, ModelPicker } from './ModelPicker';
import { NotesPwaSettings } from './NotesPwaSettings';
import { PasswordSettings } from './PasswordSettings';
import { PreferencesSettings } from './PreferencesSettings';
import { RepoAiSettings } from './RepoAiSettings';

// The changelog is only read when 關於 opens.
const AboutSettings = lazy(() => import('./AboutSettings'));

import type { ThemePreference } from './theme';
import {
  WorkspaceFeaturesPanel,
  WorkspaceGeneralPanel,
  type WorkspaceRecord,
} from './WorkspaceSettings';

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
/** Settings saved elsewhere since this screen loaded them (not an invalid file, which has a code). */
const staleSave = (error: unknown) =>
  error instanceof AiRequestError && error.status === 409 && !error.code;
const FIELD_LABELS: Record<string, string> = {
  enabled: '啟用 AI',
  endpoint: 'API 網址',
  model: '模型',
  fastModel: '快速模型',
  hasApiKey: 'API 金鑰',
  systemPrompt: '助手指令',
  timeoutSeconds: '請求逾時',
  allowEdits: '直接修改筆記',
  commitEdits: '自動提交',
  financeEndpoint: '理財 API 網址',
  financeModel: '私人模型',
  financeAttempts: '整理次數',
  financeRetryMinutes: '重試間隔',
  diarySummaryAt: '每晚自動整理日記',
  repoFolders: '程式庫資料夾',
  repoRemote: '遠端程式庫',
  archifyPath: 'archify 位置',
};
/** Fields that differ between the draft and the server's newer settings. */
export function changedSettingFields(draft: object, latest: object) {
  const skip = new Set(['revision', 'check', 'configuration', 'provider']);
  const a = draft as Record<string, unknown>;
  const b = latest as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) => !skip.has(key) && JSON.stringify(a[key]) !== JSON.stringify(b[key])
  );
}
/** Previews how a gateway base URL will be normalized on save. */
function previewGatewayEndpoint(raw: string) {
  try {
    const url = new URL(raw.trim());
    const trimmed = url.pathname.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(trimmed)) return url.href;
    if (/\/v\d+$/i.test(trimmed)) {
      url.pathname = `${trimmed}/chat/completions`;
      return url.href;
    }
    url.pathname = `${trimmed}/v1/chat/completions`;
    return url.href;
  } catch {
    return '';
  }
}
function sameEndpointOrigin(a: string, b: string) {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

const KEY_HINTS = {
  official: 'OpenAI 官方 API 必須填寫金鑰。',
  local: '本機／內網 Gateway 通常可留白（若 Gateway 有設驗證再填寫）。',
  compatible: '依 Gateway 需求填寫；無須認證時可留白。',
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
/** Per device: Space on an empty line opens inline AI, with its hint. */
function SpaceTriggerToggle() {
  const [on, setOn] = useState(() => readSpaceTrigger(localStorage));
  return (
    <label className="notes-setting-toggle">
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          writeSpaceTrigger(localStorage, event.target.checked);
          setOn(event.target.checked);
          window.dispatchEvent(new Event(INLINE_AI_SPACE_EVENT));
        }}
      />
      空行按空白鍵開啟 ✦ AI，並顯示提示（此裝置）
    </label>
  );
}

export type SettingsPage =
  | 'preferences'
  | 'workspace'
  | 'features'
  | 'ai'
  | 'cards'
  | 'market'
  | 'password'
  | 'deploy'
  | 'backup'
  | 'errors'
  | 'pwa'
  | 'about';

const PAGE_TITLES: Record<SettingsPage, string> = {
  preferences: '偏好設定',
  workspace: '一般',
  features: '功能',
  ai: 'AI',
  cards: '卡片快取',
  market: '行情',
  password: '密碼',
  deploy: 'Blog 部署',
  backup: '備份',
  errors: '錯誤紀錄',
  pwa: '主畫面 App',
  about: '關於',
};

/**
 * One settings window, grouped by where a setting applies: 個人 (shared
 * preferences), 工作區 (the current one), 伺服器 (this notes server) and
 * 此裝置.
 */
export function ServerSettings({
  onClose,
  initialPage,
  personal,
  workspace,
}: {
  onClose: () => void;
  initialPage?: SettingsPage;
  personal?: {
    preferences: NotePreferences;
    onSave: (patch: Partial<NotePreferences>) => Promise<unknown>;
    theme: ThemePreference;
    onTheme: (theme: ThemePreference) => void;
  };
  workspace?: {
    record: WorkspaceRecord;
    onSaved: (workspace: WorkspaceRecord) => void;
    onPagesAdded?: () => void;
  };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<SettingsPage>(
    initialPage ?? (personal ? 'preferences' : 'ai')
  );
  // iPhone (HIG): the groups are a list; a row opens its page, ‹ 設定 goes back.
  const [pushed, setPushed] = useState(Boolean(initialPage));
  const [settings, setSettings] = useState<Settings>();
  const savedEndpoint = useRef('');
  const [key, setKey] = useState('');
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  // Newer settings on the server after a save was refused as stale.
  const [newer, setNewer] = useState<Settings>();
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
  const loadSettings = (signal?: AbortSignal) => {
    setLoadFailed(false);
    setMessage('');
    aiRequest<Settings>('settings', undefined, signal)
      .then((loaded) => {
        savedEndpoint.current = loaded.endpoint;
        setSettings(loaded);
        // Saved settings already name a provider: offer its models at once.
        if (loaded.endpoint) loadModels(loaded);
      })
      .catch((error) => {
        if (signal?.aborted) return;
        setLoadFailed(true);
        setMessage(error.message);
      });
  };
  /** A refused save: fetch what the server has now, keeping the draft and the typed key. */
  const saveFailed = async (error: unknown) => {
    setMessage(error instanceof Error ? error.message : String(error));
    if (!staleSave(error)) return;
    try {
      setNewer(await aiRequest<Settings>('settings'));
      setMessage('設定已在其他地方變更，你的修改還在。');
    } catch {
      /* The message above stays; saving again reports the same conflict. */
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on open.
  useEffect(() => {
    dialog.current?.showModal();
    const abort = new AbortController();
    loadSettings(abort.signal);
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
        if (!busy && (!changed || window.confirm('放棄尚未儲存的 AI 設定？')))
          onClose();
      }}
    >
      <div className="notes-settings-layout" data-pushed={pushed || undefined}>
        <nav aria-label="設定分類" className="notes-settings-groups">
          <button
            type="button"
            className="notes-settings-list-done"
            disabled={busy}
            onClick={() => {
              if (!changed || window.confirm('放棄尚未儲存的 AI 設定？'))
                onClose();
            }}
          >
            完成
          </button>
          <strong>設定</strong>
          {(
            [
              ['個人', personal ? (['preferences'] as const) : []],
              [
                workspace ? `工作區：${workspace.record.name}` : '',
                workspace ? (['workspace', 'features'] as const) : [],
              ],
              [
                '伺服器',
                [
                  'ai',
                  'cards',
                  'market',
                  'password',
                  'deploy',
                  'backup',
                  'errors',
                ] as const,
              ],
              ['此裝置', ['pwa'] as const],
              ['筆記 App', ['about'] as const],
            ] as const
          ).map(([group, pages]) =>
            pages.length ? (
              <div key={group} role="group" aria-label={group}>
                <span className="notes-settings-group">{group}</span>
                {pages.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="notes-settings-tab"
                    aria-current={page === id ? 'page' : undefined}
                    onClick={() => {
                      setPage(id);
                      setPushed(true);
                    }}
                  >
                    {PAGE_TITLES[id]}
                  </button>
                ))}
              </div>
            ) : null
          )}
          {/* Back to the launcher listing every app. */}
          <a
            className="notes-settings-tab"
            href="/app"
            onClick={(event) => {
              if (changed && !window.confirm('放棄尚未儲存的 AI 設定？'))
                event.preventDefault();
            }}
          >
            所有 App
          </a>
          <small>
            {page === 'pwa'
              ? '此裝置與目前網址'
              : page === 'about'
                ? '這個筆記 App 的版本與更新紀錄'
                : page === 'preferences'
                  ? 'Mac 與 iPad 共用；外觀只套用此裝置'
                  : page === 'workspace' || page === 'features'
                    ? '只套用到這個工作區'
                    : '這台筆記伺服器：所有工作區共用'}
          </small>
        </nav>
        <section className="notes-settings-content">
          <header>
            <button
              type="button"
              className="notes-settings-back"
              onClick={() => setPushed(false)}
            >
              ‹ 設定
            </button>
            <h1 id="server-settings-title">{PAGE_TITLES[page]}</h1>
            <button
              type="button"
              aria-label="關閉設定"
              disabled={busy}
              onClick={() => {
                if (!changed || window.confirm('放棄尚未儲存的 AI 設定？'))
                  onClose();
              }}
            >
              <span className="notes-settings-close-x" aria-hidden="true">
                ✕
              </span>
              <span className="notes-settings-close-done" aria-hidden="true">
                完成
              </span>
            </button>
          </header>
          {page === 'preferences' && personal ? (
            <PreferencesSettings {...personal} />
          ) : page === 'workspace' && workspace && personal ? (
            <WorkspaceGeneralPanel
              key={workspace.record.id}
              workspace={workspace.record}
              preferences={personal.preferences}
              onSaved={workspace.onSaved}
            />
          ) : page === 'features' && workspace ? (
            <WorkspaceFeaturesPanel
              key={workspace.record.id}
              workspace={workspace.record}
              onSaved={workspace.onSaved}
              onPagesAdded={workspace.onPagesAdded}
            />
          ) : page === 'pwa' ? (
            <NotesPwaSettings />
          ) : page === 'about' ? (
            <Suspense fallback={<p>載入中…</p>}>
              <AboutSettings />
            </Suspense>
          ) : page === 'cards' ? (
            <CardCacheSettings />
          ) : page === 'market' ? (
            <MarketSettings />
          ) : page === 'password' ? (
            <PasswordSettings />
          ) : page === 'deploy' ? (
            <DeploySettings />
          ) : page === 'backup' ? (
            <BackupSettings />
          ) : page === 'errors' ? (
            <ErrorLogSettings />
          ) : (
            <>
              <p>
                連接你的 LLM Gateway 或模型服務，在筆記中使用 ✦
                AI。只在你送出請求時傳送指定內容。
              </p>
              {settings && !changed && (
                <p
                  className="notes-ai-connection"
                  data-tone={describeAiStatus(settings).tone}
                >
                  連線狀態：
                  <strong>{describeAiStatus(settings).label}</strong>{' '}
                  {describeAiStatus(settings).detail}
                </p>
              )}
              <SpaceTriggerToggle />
              {settings && (
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(true);
                    setMessage('');
                    try {
                      const saved = await aiRequest<Settings>('settings', {
                        ...settings,
                        apiKey: key,
                        clearApiKey: clear,
                      });
                      savedEndpoint.current = saved.endpoint;
                      setSettings(saved);
                      setKey('');
                      setClear(false);
                      setChanged(false);
                      setMessage('設定已儲存');
                    } catch (error) {
                      await saveFailed(error);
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
                      啟用 AI
                    </label>
                    <label>
                      LLM Gateway 網址
                      <input
                        type="url"
                        aria-label="Chat Completions API 網址"
                        required
                        placeholder="https://llm.your-domain.com 或 http://localhost:4000/v1"
                        value={settings.endpoint}
                        onChange={(event) =>
                          update({ endpoint: event.target.value })
                        }
                      />
                      <small>
                        輸入 Gateway 根網址（例如 https://llm.example.com 或
                        /v1）即可，儲存時會自動補齊為 Chat Completions 端點。
                        {previewGatewayEndpoint(settings.endpoint) &&
                          previewGatewayEndpoint(settings.endpoint) !==
                            settings.endpoint.trim() && (
                            <>
                              <br />
                              實際端點：
                              <code>
                                {previewGatewayEndpoint(settings.endpoint)}
                              </code>
                            </>
                          )}
                      </small>
                    </label>
                    <label>
                      API 金鑰
                      <input
                        type="password"
                        aria-label="API 金鑰"
                        autoComplete="new-password"
                        value={key}
                        placeholder={
                          settings.hasApiKey
                            ? sameEndpointOrigin(
                                settings.endpoint,
                                savedEndpoint.current
                              )
                              ? '已儲存；留白保留原金鑰'
                              : '請填寫新金鑰，或在下方清除舊金鑰'
                            : '選填（依 Gateway 需求）'
                        }
                        onChange={(event) => {
                          setKey(event.target.value);
                          setClear(false);
                          setChanged(true);
                        }}
                      />
                      <small>
                        {KEY_HINTS[draftProvider(settings.endpoint)]}
                        {settings.hasApiKey &&
                          !sameEndpointOrigin(
                            settings.endpoint,
                            savedEndpoint.current
                          ) && (
                            <>
                              {' '}
                              網址目的地已變更，請填寫新金鑰或勾選清除舊金鑰。
                            </>
                          )}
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
                      Agent 主模型
                      <input
                        required={settings.enabled}
                        value={settings.model}
                        placeholder="從下方清單選擇，或輸入模型 ID（建議支援視覺與工具）"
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
                      快速模型（選填，用於標籤／摘要）
                      <input
                        list="notes-fast-model-options"
                        value={settings.fastModel ?? ''}
                        placeholder="留空則與 Agent 主模型相同"
                        onChange={(event) =>
                          update({ fastModel: event.target.value })
                        }
                      />
                      {models && models.length > 0 && (
                        <datalist id="notes-fast-model-options">
                          {models.map((item) => (
                            <option key={item.id} value={item.id} />
                          ))}
                        </datalist>
                      )}
                      <small>
                        建議選用較快或較便宜的模型處理 /tag 建議與公開摘要。
                      </small>
                    </label>
                    <fieldset className="notes-settings-finance-ai">
                      <legend>
                        私人 AI（理財與日記：記帳、收據、整理日記）
                      </legend>
                      <label>
                        本機模型網址
                        <input
                          inputMode="url"
                          value={settings.financeEndpoint ?? ''}
                          placeholder="http://127.0.0.1:11434/v1（Ollama）"
                          onChange={(event) =>
                            update({ financeEndpoint: event.target.value })
                          }
                        />
                      </label>
                      <label>
                        模型
                        <input
                          value={settings.financeModel ?? ''}
                          placeholder="例如 gemma4:e4b（收據需支援視覺）"
                          onChange={(event) =>
                            update({ financeModel: event.target.value })
                          }
                        />
                        <small>
                          帳本內容只送到這個本機或內網模型，不會用上方的端點；留空則停用理財
                          AI。
                        </small>
                      </label>
                      <label>
                        每晚自動整理日記
                        <select
                          value={settings.diarySummaryAt ?? '22:30'}
                          onChange={(event) =>
                            update({ diarySummaryAt: event.target.value })
                          }
                        >
                          <option value="">關閉</option>
                          {['21:00', '22:00', '22:30', '23:00', '23:30'].map(
                            (time) => (
                              <option key={time} value={time}>
                                {time}
                              </option>
                            )
                          )}
                        </select>
                        <small>
                          到這個時間後，用上面的模型整理當天寫了的日記並保存（一天一次，半夜到清晨
                          04:00
                          仍算前一天）；失敗記在錯誤紀錄，隨時可以在日記按「整理這一天」。
                        </small>
                      </label>
                      <label>
                        背景整理嘗試次數
                        <input
                          type="number"
                          min={1}
                          max={10}
                          required
                          value={settings.financeAttempts ?? 3}
                          onChange={(event) =>
                            update({
                              financeAttempts: Number(event.target.value),
                            })
                          }
                        />
                      </label>
                      <label>
                        重試間隔（分鐘）
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          required
                          value={settings.financeRetryMinutes ?? 1}
                          onChange={(event) =>
                            update({
                              financeRetryMinutes: Number(event.target.value),
                            })
                          }
                        />
                        <small>
                          一句話或收據整理失敗時，隔這麼久自動再試，直到用完次數；之後可在總覽的整理佇列按「重試」。每次最多等「請求逾時」秒。
                        </small>
                      </label>
                      <button
                        type="button"
                        disabled={busy || changed || !settings.financeModel}
                        onClick={async () => {
                          setBusy(true);
                          setMessage('測試理財模型中…');
                          const started = performance.now();
                          try {
                            const { text } = await aiRequest<{ text: string }>(
                              'ai/test',
                              { use: 'finance' }
                            );
                            setMessage(
                              `理財模型 ${settings.financeModel} 已回覆（${((performance.now() - started) / 1000).toFixed(1)} 秒）：${text.slice(0, 80)}`
                            );
                          } catch (error) {
                            setMessage(
                              `理財模型 ${settings.financeModel} 失敗：${error instanceof Error ? error.message : String(error)}`
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        測試理財模型
                      </button>
                    </fieldset>
                    <details className="notes-settings-advanced">
                      <summary>進階設定（系統指令、編輯權限與逾時）</summary>
                      <div className="notes-settings-advanced-body">
                        <label>
                          助手指令
                          <textarea
                            rows={3}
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
                          允許 AI 直接修改筆記（不先檢視）
                        </label>
                        <small className="notes-setting-hint">
                          預設 AI
                          的修改會先以差異卡呈現，按「套用」才寫入。開啟後，AI
                          會在對話中直接修改、新增筆記（MDX
                          檔），每次修改都會留下版本，可在對話中復原。不會發布或上線。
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
                              update({
                                timeoutSeconds: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                      </div>
                    </details>
                    <RepoAiSettings settings={settings} update={update} />
                    <div className="notes-ai-actions">
                      <button
                        type="button"
                        className="notes-ai-primary-btn"
                        onClick={async () => {
                          setBusy(true);
                          setMessage('儲存並測試連線中…');
                          controller.current = new AbortController();
                          try {
                            const saved = await aiRequest<Settings>(
                              'settings',
                              {
                                ...settings,
                                enabled: true,
                                apiKey: key,
                                clearApiKey: clear,
                              },
                              controller.current.signal
                            );
                            setSettings(saved);
                            setKey('');
                            setClear(false);
                            setChanged(false);
                            if (
                              (saved.configuration ?? 'configured') ===
                              'configured'
                            ) {
                              await aiRequest(
                                'ai/test',
                                {},
                                controller.current.signal
                              );
                              const latest = await aiRequest<Settings>(
                                'settings'
                              ).catch(() => saved);
                              setSettings(latest);
                              setMessage(`連線成功，${saved.model} 已就緒`);
                            } else {
                              setMessage('設定已儲存，請先指定模型名稱');
                            }
                          } catch (error) {
                            await saveFailed(error);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {busy ? '處理中…' : '儲存並測試連線'}
                      </button>
                      <button type="submit">儲存設定</button>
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
              {loadFailed && (
                <button type="button" onClick={() => loadSettings()}>
                  重試
                </button>
              )}
              {newer && settings && (
                <div className="notes-settings-conflict">
                  <p>
                    伺服器上的版本不同：
                    {changedSettingFields(settings, newer)
                      .map((key) => FIELD_LABELS[key] ?? key)
                      .join('、') || '只有版本號'}
                    。
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      // Same edits and typed key, on top of the newer revision.
                      setSettings({ ...settings, revision: newer.revision });
                      setNewer(undefined);
                      setChanged(true);
                      setMessage('已改用最新版本號，按儲存即以你的修改覆蓋。');
                    }}
                  >
                    保留我的修改
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      savedEndpoint.current = newer.endpoint;
                      setSettings(newer);
                      setKey('');
                      setClear(false);
                      setChanged(false);
                      setNewer(undefined);
                      setMessage('已改用伺服器上的設定。');
                    }}
                  >
                    改用最新設定
                  </button>
                </div>
              )}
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
