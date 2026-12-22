import { useCallback, useEffect, useState } from 'react';
import { STAGE_LABELS } from './PublicationPanel';

type DeployStatus = {
  pending: boolean;
  siteUrl: string;
  job: null | {
    id?: string;
    state: 'running' | 'succeeded' | 'failed' | 'interrupted';
    stage?: string;
    startedAt?: string;
    finishedAt?: string;
    error?: string;
    log?: string[];
    commit?: string;
    pages?: {
      status?: string;
      conclusion?: string | null;
      url?: string;
      checkedAt: string;
      error?: string;
    };
  };
  lastDurationMs: number | null;
  live: null | { at?: string; deployId: string };
  site: null | {
    checkedAt: string;
    deployId?: string;
    commit?: string;
    builtAt?: string;
    error?: string;
  };
};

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
        </dl>
      )}
      {foreign && (
        <p role="note">
          網站目前的版本不是這台伺服器部署的；各文章的線上狀態可能不準確，重新部署後會更新。
        </p>
      )}
      {job?.error && <p className="cms-error">{job.error}</p>}
      {job?.log?.length ? (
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
