import { useEffect, useState } from 'react';

const pullActions = {
  add: '新增',
  modify: '修改',
  delete: '刪除',
  rename: '改名',
  type: '變更類型',
};

type Plan = {
  id: string;
  token: string;
  operation: string;
  state: string;
  target: string;
  targetRef: string;
  ref: string;
  head: string;
  dirty: boolean;
  message?: string;
  pull?: {
    to: string;
    changes: {
      action: keyof typeof pullActions;
      path: string;
      original?: string;
    }[];
  };
  result?: { commit: string; trackingApplied: boolean };
};
type Cleanup = {
  id: string;
  token: string;
  evidence: { ref: string; oid: string } | null;
};
const removable = ['succeeded', 'failed', 'cancelled', 'reviewed'];
export async function requestRemote<T>(
  route: string,
  body?: unknown
): Promise<T> {
  const response = await fetch(`/api/workspace/git/remote/${route}`, {
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '無法處理 Git 遠端工作。');
  return result;
}

const labels = {
  fetch: {
    region: '取得 Git 遠端記錄',
    title: '取得遠端記錄',
    description:
      '只取得指定上游，更新本機版本記錄。筆記、目前分支與未儲存草稿保持原樣。',
    preview: '預覽取得遠端記錄',
    prepared: '取得遠端記錄預覽',
    confirm: '確認取得遠端記錄',
    success: '已取得遠端記錄',
    failed: '取得未完成',
    recover: '核對這次取得結果',
    result: '取得版本',
  },
  pull: {
    region: '拉取 Git 版本預覽',
    title: '拉取版本預覽',
    description: '比較目前分支與已取得的上游版本，列出整個 repository 的變更。',
    preview: '檢視拉取變更',
    prepared: '拉取變更預覽',
    confirm: '確認快轉到候選版本',
    recover: '核對這次拉取結果',
    success: '已拉取版本',
    failed: '拉取未完成',
    result: '拉取版本',
  },
  'create-branch': {
    region: '建立 Git 遠端分支',
    title: '建立遠端分支',
    description:
      '將目前固定提交與其歷史傳送到指定的新分支。範圍包含已提交的私人筆記。',
    preview: '預覽建立分支',
    prepared: '建立分支預覽',
    confirm: '確認建立遠端分支',
    success: '已確認遠端分支',
    failed: '建立分支未完成',
    recover: '連線核對建立結果',
    result: '推送提交',
  },
  push: {
    region: '推送 Git 提交',
    title: '推送提交',
    description:
      '將固定提交推送至明確遠端分支。範圍是整個 repository 的提交歷史，包含清單外已提交的程式碼與私人筆記；未提交內容不會傳送。這不是 Blog 部署。',
    preview: '預覽推送提交',
    prepared: '推送提交預覽',
    confirm: '確認推送這個提交',
    success: '已確認遠端接受提交',
    failed: '推送未完成',
    recover: '連線核對推送結果',
    result: '推送提交',
  },
};
export function GitRemoteControls({
  operation,
  onChanged,
  beforePull,
  afterPull,
  pullBlocked = false,
}: {
  operation: keyof typeof labels;
  onChanged: () => void;
  beforePull?: () => void;
  afterPull?: () => Promise<void>;
  pullBlocked?: boolean;
}) {
  const text = labels[operation];
  const pushes = operation === 'push' || operation === 'create-branch';
  const [remote, setRemote] = useState('');
  const [branch, setBranch] = useState('');
  const explicit =
    operation === 'create-branch' ||
    (operation === 'fetch' && Boolean(remote || branch));
  const [plans, setPlans] = useState<Plan[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [cleanup, setCleanup] = useState<Cleanup>();
  useEffect(() => {
    void refresh;
    let active = true;
    setPlans(undefined);
    setCleanup(undefined);
    setError('');
    requestRemote<{ plans: Plan[] }>('plans?includeCancelled=1')
      .then((value) => {
        if (active)
          setPlans(value.plans.filter((plan) => plan.operation === operation));
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, [refresh, operation]);
  const run = async (route: string, plan?: Plan) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (route === 'pull') beforePull?.();
      const result = await requestRemote<Plan>(
        route,
        plan
          ? {
              id: plan.id,
              token: plan.token,
              ...(route === 'review-push' ? { acknowledge: true } : {}),
            }
          : operation === 'create-branch'
            ? { operation, remote: remote.trim(), branch: branch.trim() }
            : {
                operation,
                ...(explicit
                  ? {
                      selection: {
                        remote: remote.trim(),
                        branch: branch.trim(),
                      },
                    }
                  : {}),
              }
      );
      setPlans((current) =>
        route === 'cancel'
          ? current?.filter((item) => item.id !== result.id)
          : [result, ...(current ?? []).filter((item) => item.id !== result.id)]
      );
      setMessage(
        result.message ??
          (route === 'prepare'
            ? '預覽已準備，尚未連線。'
            : [
                  'pull',
                  'recover-pull',
                  'create-branch',
                  'recover-push',
                ].includes(route)
              ? '已核對遠端工作結果。'
              : route === 'check'
                ? '預覽仍與本機版本相符。'
                : '已取消預覽。')
      );
      if (
        route === operation ||
        route === 'recover-push' ||
        route === `recover-${operation}` ||
        route === 'review-push'
      )
        onChanged();
      if (operation === 'pull' && result.state === 'succeeded')
        await afterPull?.();
    } catch (reason) {
      setError(
        `${reason instanceof Error ? reason.message : '工作結果尚待核對。'} 請重讀遠端工作紀錄；不會自動重送。`
      );
    } finally {
      setBusy(false);
    }
  };
  const cleanRecord = async (id: string, preview?: Cleanup) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (!preview) {
        setCleanup(await requestRemote<Cleanup>('cleanup-preview', { id }));
      } else {
        await requestRemote('cleanup', { id, token: preview.token });
        setPlans((current) => current?.filter((plan) => plan.id !== id));
        setCleanup(undefined);
        setMessage('已清理這筆遠端工作紀錄。');
      }
    } catch (reason) {
      setCleanup(undefined);
      setError(
        reason instanceof Error
          ? reason.message
          : '無法確認清理結果，請重讀工作紀錄。'
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="cms-git-fetch" aria-label={text.region}>
      <h3>{text.title}</h3>
      <p>{text.description}</p>
      {operation === 'pull' && pullBlocked && (
        <p>請先儲存草稿並確認待處理的儲存結果，再執行快轉。</p>
      )}
      {(operation === 'fetch' || operation === 'create-branch') && (
        <details open={operation === 'create-branch' ? true : undefined}>
          <summary>指定遠端與分支</summary>
          <div className="cms-git-remote-fields">
            <label>
              遠端名稱
              <input
                value={remote}
                onChange={(event) => setRemote(event.target.value)}
              />
            </label>
            <label>
              遠端分支
              <input
                value={branch}
                onChange={(event) => setBranch(event.target.value)}
              />
            </label>
          </div>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {busy && (
        <p role="status">
          處理遠端工作中，請稍候；關閉面板後可重讀紀錄核對結果。
        </p>
      )}
      <div className="cms-git-fetch-actions">
        <button
          type="button"
          disabled={
            busy ||
            !plans ||
            (explicit && (!remote.trim() || !branch.trim())) ||
            plans.some(
              (plan) =>
                ['prepared', 'applying'].includes(plan.state) ||
                (pushes && plan.state === 'needs-review')
            )
          }
          onClick={() => void run('prepare')}
        >
          {text.preview}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError('');
            setRefresh((value) => value + 1);
          }}
        >
          重讀遠端工作紀錄
        </button>
      </div>
      {!plans && !error && <p role="status">讀取遠端工作紀錄中…</p>}
      {plans?.map((plan) => (
        <section
          key={plan.id}
          className="cms-git-fetch-record"
          aria-label={`遠端工作 ${plan.id}`}
        >
          <h4>
            {plan.state === 'prepared'
              ? text.prepared
              : plan.state === 'succeeded'
                ? text.success
                : plan.state === 'reviewed'
                  ? '已結束追蹤（結果未確認）'
                  : plan.state === 'failed'
                    ? text.failed
                    : plan.state === 'cancelled'
                      ? '已取消預覽'
                      : '遠端工作待核對'}
          </h4>
          <p>
            位置：<code>{plan.target}</code>
          </p>
          <p>
            {pushes ? '推送分支' : '指定上游'}：<code>{plan.targetRef}</code>
          </p>
          <p>
            本機分支：<code>{plan.ref}</code> · {plan.head.slice(0, 10)}
          </p>
          {plan.dirty && <p>磁碟有未提交內容，本次不會儲存或傳送這些內容。</p>}
          {plan.message && <p>{plan.message}</p>}
          {plan.result && (
            <p>
              {text.result}：<code>{plan.result.commit.slice(0, 10)}</code>
            </p>
          )}
          {plan.pull && (
            <>
              <p>
                候選版本：<code>{plan.pull.to.slice(0, 10)}</code>
              </p>
              {plan.pull.changes.length === 0 ? (
                <p>沒有檔案變更。</p>
              ) : (
                <details>
                  <summary>{plan.pull.changes.length} 個檔案變更</summary>
                  <ul>
                    {plan.pull.changes.map((change) => (
                      <li key={change.path}>
                        {pullActions[change.action]}{' '}
                        {change.original && (
                          <>
                            <code>{change.original}</code> →{' '}
                          </>
                        )}
                        <code>{change.path}</code>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
          <div className="cms-git-fetch-actions">
            {plan.state === 'prepared' && (
              <>
                {operation === 'pull' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run('check', plan)}
                  >
                    重新核對預覽
                  </button>
                )}
                {(operation !== 'pull' ||
                  (beforePull && plan.pull?.to !== plan.head)) && (
                  <button
                    type="button"
                    disabled={busy || (operation === 'pull' && pullBlocked)}
                    onClick={() => void run(operation, plan)}
                  >
                    {text.confirm}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run('cancel', plan)}
                >
                  取消這份遠端預覽
                </button>
              </>
            )}
            {(['applying', 'needs-review'].includes(plan.state) ||
              (operation === 'pull' && plan.state === 'prepared' && error)) && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(
                    pushes ? 'recover-push' : `recover-${operation}`,
                    plan
                  )
                }
              >
                {text.recover}
              </button>
            )}
            {removable.includes(plan.state) && cleanup?.id !== plan.id && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void cleanRecord(plan.id)}
              >
                預覽清理紀錄
              </button>
            )}
            {pushes && plan.state === 'needs-review' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('review-push', plan)}
              >
                結束追蹤並保留未確認紀錄
              </button>
            )}
          </div>
          {cleanup?.id === plan.id && (
            <section aria-label="清理預覽">
              <p>
                將移除工作紀錄 <code>{plan.id}</code>。
              </p>
              {cleanup.evidence && (
                <p>
                  證據 ref：<code>{cleanup.evidence.ref}</code> ·{' '}
                  <code>{cleanup.evidence.oid}</code>
                </p>
              )}
              <div className="cms-git-fetch-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void cleanRecord(plan.id, cleanup)}
                >
                  確認清理這筆紀錄
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCleanup(undefined)}
                >
                  取消清理
                </button>
              </div>
            </section>
          )}
        </section>
      ))}
    </section>
  );
}
