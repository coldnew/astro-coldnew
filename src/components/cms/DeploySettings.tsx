import { useCallback, useEffect, useState } from 'react';
import { STAGE_LABELS } from './PublicationPanel';

type DeployStatus = {
  pending: boolean;
  siteUrl: string;
  target?: { repo: string; branch: string };
  job: null | {
    id?: string;
    state: 'running' | 'succeeded' | 'failed' | 'interrupted';
    stage?: string;
    startedAt?: string;
    finishedAt?: string;
    error?: string;
    log?: string[];
    commit?: string;
    steps?: DeployStep[];
    pages?: {
      status?: string;
      conclusion?: string | null;
      url?: string;
      checkedAt: string;
      error?: string;
    };
  };
  lastDurationMs: number | null;
  lastSteps?: { name: string; durationMs: number }[];
  live: null | { at?: string; deployId: string };
  site: null | {
    checkedAt: string;
    deployId?: string;
    commit?: string;
    builtAt?: string;
    error?: string;
  };
};

type DeployStep = {
  name: string;
  state: 'running' | 'succeeded' | 'failed';
  startedAt: string;
  finishedAt?: string;
  log: string[];
};

/** A readable title for a deploy.sh step; the command is shown beside it. */
function stepTitle(name: string) {
  if (name === 'preflight') return '檢查部署環境';
  if (name === 'github-pages') return '等待 GitHub Pages 上線';
  if (name.includes('export-blog')) return '匯出文章與浮水印圖片';
  if (name.includes('publication-check')) return '檢查發布內容';
  if (/^astro build\b/.test(name)) return '建置網站';
  const check = /npm run verify:(\S+)/.exec(name);
  if (check) return `發布前檢查：${check[1]}`;
  if (name.startsWith('rsync')) return '同步輸出到部署 repo';
  if (name.includes('_astro')) return '檢查部署資源';
  if (name.includes('git commit')) return '建立部署 commit';
  if (name.includes('git push')) return '推送到 GitHub';
  if (name.includes('indexnow')) return '通知 IndexNow';
  return name;
}

function duration(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60
    ? `${seconds} 秒`
    : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

const STEP_MARKS = {
  succeeded: ['✓', '完成'],
  failed: ['✗', '失敗'],
  running: ['●', '執行中'],
  interrupted: ['!', '中斷'],
  waiting: ['○', '等待'],
} as const;

/** GitHub Actions-style list: done, running and the steps still to come. */
export function DeploySteps({
  steps,
  running,
  estimates,
}: {
  steps: DeployStep[];
  running: boolean;
  estimates: { name: string; durationMs: number }[];
}) {
  const seen = new Set(steps.map((step) => step.name));
  const upcoming = running
    ? estimates.filter((step) => !seen.has(step.name))
    : [];
  const estimate = new Map(estimates.map((s) => [s.name, s.durationMs]));
  return (
    <ol className="notes-deploy-steps" aria-label="部署步驟">
      {steps.map((step, index) => {
        const state =
          step.state === 'running' && !running ? 'interrupted' : step.state;
        const [mark, label] = STEP_MARKS[state];
        const end = step.finishedAt ? Date.parse(step.finishedAt) : Date.now();
        const usual = estimate.get(step.name);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a step name may repeat
          <li key={index} data-state={state}>
            <details open={state === 'running' || state === 'failed'}>
              <summary>
                <span
                  className="notes-deploy-mark"
                  role="img"
                  aria-label={label}
                >
                  {mark}
                </span>
                <span className="notes-deploy-title">
                  {stepTitle(step.name)}
                </span>
                <span className="notes-deploy-time">
                  {duration(end - Date.parse(step.startedAt))}
                  {state === 'running' && usual
                    ? `／約 ${duration(usual)}`
                    : ''}
                </span>
              </summary>
              <code className="notes-deploy-command">{step.name}</code>
              {step.log.length ? (
                <pre>{step.log.join('\n')}</pre>
              ) : (
                <p className="notes-deploy-empty">沒有輸出。</p>
              )}
            </details>
          </li>
        );
      })}
      {upcoming.map((step) => (
        <li key={`next-${step.name}`} data-state="waiting">
          <div className="notes-deploy-row">
            <span className="notes-deploy-mark" role="img" aria-label="等待">
              ○
            </span>
            <span className="notes-deploy-title">{stepTitle(step.name)}</span>
            <span className="notes-deploy-time">
              約 {duration(step.durationMs)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

const JOB_LABELS: Record<NonNullable<DeployStatus['job']>['state'], string> = {
  running: '進行中',
  succeeded: '完成',
  failed: '失敗',
  interrupted: '中斷（伺服器重啟時會重做）',
};

const PAGES_LABELS: Record<string, string> = {
  'not-started': '尚未開始',
  queued: '排隊中',
  waiting: '排隊中',
  requested: '排隊中',
  pending: '排隊中',
  in_progress: '建置中',
  success: '成功',
  failure: '失敗',
  cancelled: '已取消',
  timed_out: '逾時',
  skipped: '略過',
};

function minutes(ms: number) {
  const total = Math.max(0, Math.round(ms / 60_000));
  return total < 1 ? '不到 1 分鐘' : `${total} 分鐘`;
}

function time(value?: string) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString('zh-TW', { hour12: false })
    : '—';
}

/**
 * 設定 › Blog 部署: the deploy job this server runs after a publish, the
 * last build it confirmed live, and what the public site serves right now.
 */
export function DeploySettings() {
  const [status, setStatus] = useState<DeployStatus | null>(null);
  const [message, setMessage] = useState('載入中…');
  const [busy, setBusy] = useState(false);
  const send = useCallback(async (path: string, method = 'GET') => {
    try {
      const response = await fetch(path, { method });
      if (response.status === 404) {
        setStatus(null);
        setMessage('這台筆記伺服器不負責部署 Blog。');
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStatus((await response.json()) as DeployStatus);
      setMessage('');
    } catch (error) {
      setMessage(`無法取得部署狀態：${(error as Error).message}`);
    }
  }, []);
  const running = status?.job?.state === 'running';
  useEffect(() => {
    void send('/api/workspace/deploy');
    const timer = setInterval(
      () => {
        if (document.visibilityState === 'visible')
          void send('/api/workspace/deploy');
      },
      running ? 5_000 : 30_000
    );
    return () => clearInterval(timer);
  }, [send, running]);
  const act = async (path: string) => {
    setBusy(true);
    await send(path, 'POST');
    setBusy(false);
  };

  const job = status?.job;
  const site = status?.site;
  const pages = job?.pages;
  // Re-rendered by the 5 s poll while running.
  const elapsed = job?.startedAt
    ? (job.finishedAt ? Date.parse(job.finishedAt) : Date.now()) -
      Date.parse(job.startedAt)
    : null;
  const foreign =
    site?.deployId &&
    site.deployId !== status?.live?.deployId &&
    site.deployId !== job?.id;
  return (
    <div>
      <p>
        發布文章後，這台伺服器會在背景建置並推送
        Blog，等網站提供這次的版本才標為已上線。
        若曾在別處部署，按「立即檢查線上」核對網站目前的版本。
      </p>
      {status && (
        <dl className="notes-about-build">
          <dt>部署工作</dt>
          <dd>
            {job
              ? `${JOB_LABELS[job.state]}${
                  job.state === 'running' || job.state === 'failed'
                    ? `・${STAGE_LABELS[job.stage ?? ''] ?? job.stage ?? ''}`
                    : ''
                }`
              : '尚未部署過'}
          </dd>
          {job && (
            <>
              <dt>開始／結束</dt>
              <dd>
                {time(job.startedAt)} ／ {time(job.finishedAt)}
              </dd>
              {elapsed !== null && !Number.isNaN(elapsed) && (
                <>
                  <dt>{running ? '已進行' : '耗時'}</dt>
                  <dd>
                    {minutes(elapsed)}
                    {running && status.lastDurationMs ? (
                      <span className="notes-about-note">
                        （上次完整部署約 {minutes(status.lastDurationMs)}）
                      </span>
                    ) : null}
                  </dd>
                </>
              )}
              {job.commit && (
                <>
                  <dt>GitHub Pages</dt>
                  <dd>
                    {pages?.error
                      ? pages.error
                      : pages
                        ? (PAGES_LABELS[
                            (pages.status === 'completed'
                              ? pages.conclusion
                              : pages.status) ?? ''
                          ] ??
                          pages.conclusion ??
                          pages.status)
                        : '尚未檢查'}
                    {pages?.url && (
                      <>
                        ・
                        <a href={pages.url} target="_blank" rel="noreferrer">
                          記錄
                        </a>
                      </>
                    )}
                    ・commit <code>{job.commit.slice(0, 12)}</code>
                  </dd>
                </>
              )}
            </>
          )}
          <dt>待部署</dt>
          <dd>{status.pending ? '有尚未上線的發布' : '沒有'}</dd>
          <dt>最近確認上線</dt>
          <dd>
            {status.live ? (
              <>
                {time(status.live.at)}・
                <code>{status.live.deployId.slice(0, 8)}</code>
              </>
            ) : (
              '沒有紀錄'
            )}
          </dd>
          <dt>網站目前版本</dt>
          <dd>
            {!site ? (
              '尚未檢查'
            ) : site.error ? (
              site.error
            ) : (
              <>
                <code>{site.deployId?.slice(0, 8) || '不明'}</code>
                {site.commit && (
                  <>
                    ・commit <code>{site.commit.slice(0, 12)}</code>
                  </>
                )}
                ・建置於 {time(site.builtAt)}
              </>
            )}
            {site && (
              <span className="notes-about-note">
                （檢查於 {time(site.checkedAt)}）
              </span>
            )}
          </dd>
          <dt>網站</dt>
          <dd>
            <a href={status.siteUrl} target="_blank" rel="noreferrer">
              {status.siteUrl}
            </a>
          </dd>
          {status.target && (
            <>
              <dt>部署目標</dt>
              <dd>
                <code>{status.target.repo}</code>・
                <code>{status.target.branch}</code>
                <span className="notes-about-note">
                  （由伺服器啟動設定決定；發布文章只排入部署，不會改變目標或既有網址）
                </span>
              </dd>
            </>
          )}
        </dl>
      )}
      {foreign && (
        <p role="note">
          網站目前的版本不是這台伺服器部署的；各文章的線上狀態可能不準確，重新部署後會更新。
        </p>
      )}
      {job?.error && <p className="cms-error">{job.error}</p>}
      {job?.steps?.length ? (
        <DeploySteps
          steps={job.steps}
          running={running}
          estimates={status?.lastSteps ?? []}
        />
      ) : job?.log?.length ? (
        <details>
          <summary>部署記錄（最後 {job.log.length} 行）</summary>
          <pre>{job.log.join('\n')}</pre>
        </details>
      ) : null}
      {status && (
        <div className="notes-ai-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('/api/workspace/deploy-check')}
          >
            {busy ? '檢查中…' : '立即檢查線上'}
          </button>
          {(job?.state === 'failed' || foreign) && (
            <button
              type="button"
              disabled={busy || running}
              onClick={() => void act('/api/workspace/deploy')}
            >
              重新部署
            </button>
          )}
        </div>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
