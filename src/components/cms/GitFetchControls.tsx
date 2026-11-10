import { useEffect, useState } from 'react';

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
  result?: { commit: string; trackingApplied: boolean };
};
async function request<T>(route: string, body?: unknown): Promise<T> {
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

export function GitFetchControls({ onChanged }: { onChanged: () => void }) {
  const [plans, setPlans] = useState<Plan[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    void refresh;
    let active = true;
    setPlans(undefined);
    setError('');
    request<{ plans: Plan[] }>('plans')
      .then((value) => {
        if (active)
          setPlans(value.plans.filter((plan) => plan.operation === 'fetch'));
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, [refresh]);
  const run = async (route: string, plan?: Plan) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await request<Plan>(
        route,
        plan ? { id: plan.id, token: plan.token } : { operation: 'fetch' }
      );
      setPlans((current) =>
        route === 'cancel'
          ? current?.filter((item) => item.id !== result.id)
          : [result, ...(current ?? []).filter((item) => item.id !== result.id)]
      );
      setMessage(
        result.message ??
          (route === 'prepare' ? '預覽已準備，尚未連線。' : '已取消預覽。')
      );
      if (route === 'fetch' || route === 'recover-fetch') onChanged();
    } catch (reason) {
      setError(
        `${reason instanceof Error ? reason.message : '工作結果尚待核對。'} 請重讀遠端工作紀錄；不會自動重送。`
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="cms-git-fetch" aria-label="取得 Git 遠端記錄">
      <h3>取得遠端記錄</h3>
      <p>
        只取得指定上游，更新本機版本記錄。筆記、目前分支與未儲存草稿保持原樣。
      </p>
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
            plans.some((plan) => ['prepared', 'applying'].includes(plan.state))
          }
          onClick={() => void run('prepare')}
        >
          預覽取得遠端記錄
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
              ? '取得遠端記錄預覽'
              : plan.state === 'succeeded'
                ? '已取得遠端記錄'
                : plan.state === 'failed'
                  ? '取得未完成'
                  : '遠端工作待核對'}
          </h4>
          <p>
            位置：<code>{plan.target}</code>
          </p>
          <p>
            指定上游：<code>{plan.targetRef}</code>
          </p>
          <p>
            本機分支：<code>{plan.ref}</code> · {plan.head.slice(0, 10)}
          </p>
          {plan.dirty && <p>磁碟有未提交內容，本次不會儲存或傳送這些內容。</p>}
          {plan.message && <p>{plan.message}</p>}
          {plan.result && (
            <p>
              取得版本：<code>{plan.result.commit.slice(0, 10)}</code>
            </p>
          )}
          <div className="cms-git-fetch-actions">
            {plan.state === 'prepared' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run('fetch', plan)}
                >
                  確認取得遠端記錄
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run('cancel', plan)}
                >
                  取消這份遠端預覽
                </button>
              </>
            )}
            {['applying', 'needs-review'].includes(plan.state) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('recover-fetch', plan)}
              >
                核對這次取得結果
              </button>
            )}
          </div>
        </section>
      ))}
    </section>
  );
}
