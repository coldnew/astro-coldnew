/** Mirrors the public AI settings returned by the notes server. */
export type AiProvider = 'official' | 'local' | 'compatible';
export type AiConfiguration =
  | 'disabled'
  | 'missing_model'
  | 'missing_credentials'
  | 'configured';
export type AiCheck = { ok: boolean; code: string | null; at: string } | null;
export type AiPublicSettings = {
  enabled: boolean;
  endpoint: string;
  model: string;
  fastModel?: string;
  /** Local model for finance AI only (一句話記帳, receipts). */
  financeEndpoint?: string;
  financeModel?: string;
  /** 待確認: tries per item and minutes between them. */
  financeAttempts?: number;
  financeRetryMinutes?: number;
  diarySummaryAt?: string;
  hasApiKey: boolean;
  revision: string;
  provider?: AiProvider;
  configuration?: AiConfiguration;
  check?: AiCheck;
  /** The chat AI may change notes directly. */
  allowEdits?: boolean;
  /** Each answer's note changes are committed to the workspace Git repo. */
  commitEdits?: boolean;
  /** Folders whose Git repositories the AI may read (absolute or ~/). */
  repoFolders?: string[];
  /** https Git URLs may be shallow-cloned for the AI. */
  repoRemote?: boolean;
  /** archify skill folder; '' detects it. */
  archifyPath?: string;
};

export type AiStatus = {
  /** Generation can be attempted; a failed last check may still be retried. */
  ready: boolean;
  tone: 'ok' | 'pending' | 'warning' | 'error';
  label: string;
  detail: string;
  /** The issue needs a settings change, not a retry. */
  needsSettings: boolean;
};

const CONFIGURATION: Record<
  Exclude<AiConfiguration, 'configured'>,
  [string, string]
> = {
  disabled: ['未啟用', '尚未啟用 AI。'],
  missing_model: ['未設定模型', '尚未指定模型名稱。'],
  missing_credentials: [
    '缺少 API 金鑰',
    '目前使用 OpenAI 官方 API，需要 API 金鑰才能使用。',
  ],
};

/** Codes that a retry with the same settings cannot fix. */
const SETTINGS_FAILURES = new Set([
  'auth_failed',
  'model_unavailable',
  'request_rejected',
  'invalid_response',
]);

export function needsAiSettings(code?: string) {
  return Boolean(
    code &&
      (SETTINGS_FAILURES.has(code) ||
        ['disabled', 'missing_model', 'missing_credentials'].includes(code))
  );
}

const FAILURES: Record<string, [string, string]> = {
  auth_failed: ['認證失敗', '服務拒絕目前的 API 金鑰或權限。'],
  model_unavailable: [
    '找不到模型或端點',
    '服務找不到這個 API 網址或模型名稱。',
  ],
  request_rejected: ['請求被拒絕', '服務不接受目前的模型或請求格式。'],
  invalid_response: [
    '回覆格式不符',
    '服務回覆不是 Chat Completions 格式，請確認 API 網址。',
  ],
  rate_limited: ['暫時受限', '服務暫時限制請求，可稍後重試。'],
  upstream_error: ['服務暫時無法使用', '服務端發生錯誤，可稍後重試。'],
  timeout: ['連線逾時', '服務沒有在設定時間內回覆，可稍後重試。'],
  network_error: ['無法連線', '無法連到 AI 服務，請確認服務是否啟動與網路。'],
};

function localTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

export function describeAiStatus(settings: AiPublicSettings): AiStatus {
  const configuration =
    settings.configuration ??
    (!settings.enabled
      ? 'disabled'
      : !settings.model
        ? 'missing_model'
        : 'configured');
  if (configuration !== 'configured') {
    const [label, detail] = CONFIGURATION[configuration];
    return { ready: false, tone: 'error', label, detail, needsSettings: true };
  }
  const check = settings.check;
  if (!check)
    return {
      ready: true,
      tone: 'pending',
      label: '尚未測試',
      detail:
        settings.provider === 'local'
          ? '本機服務已設定，尚未確認連線；不需要 API 金鑰。'
          : '設定已完成，尚未確認這組設定能取得回覆。',
      needsSettings: false,
    };
  const when = localTime(check.at);
  if (check.ok)
    return {
      ready: true,
      tone: 'ok',
      label: '可使用',
      detail: `${when ? `${when} ` : ''}最近一次請求成功。`,
      needsSettings: false,
    };
  const code = check.code ?? '';
  const [label, detail] = FAILURES[code] ?? [
    '最近一次請求失敗',
    '請檢查伺服器設定後重試。',
  ];
  const needsSettings = needsAiSettings(code);
  return {
    ready: !needsSettings,
    tone: needsSettings ? 'error' : 'warning',
    label,
    detail: `${when ? `${when} ` : ''}${detail}`,
    needsSettings,
  };
}

/** Whether a request error code should update the shown status. */
export function isProviderFailure(code: string | undefined) {
  return Boolean(code && code in FAILURES);
}
