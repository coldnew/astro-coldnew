import { useEffect, useRef, useState } from 'react';

type Plan = {
  id: string;
  token: string;
  ref: string;
  head: string | null;
  files: { path: string; version: string | null; mode: string | null }[];
  diff: string;
};
export type PendingGitCommit = {
  head: string | null;
  index: string | null;
  ref: string;
  id: string;
  token: string;
  commit: string;
  files: string[];
  refMatches: boolean;
  indexMatches: boolean;
};
async function post<T>(route: string, payload: unknown): Promise<T> {
  const response = await fetch(`/api/workspace/git/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(data.error ?? '提交結果尚未確認，請重新讀取 Git 狀態。'),
      { status: response.status }
    );
  return data;
}

export function GitCommitControls({
  paths,
  unsaved,
  pending,
  onChanged,
  onActivity,
}: {
  paths: string[];
  unsaved: boolean;
  pending: PendingGitCommit[];
  onChanged: (result?: string) => void;
  onActivity: () => void;
}) {
  const [plan, setPlan] = useState<Plan>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const [error, setError] = useState('');
  const selection = JSON.stringify(paths);
  // A new selection drops the plan. Unsaved edits only disable 確認 (a brief
  // reload must not lose the reviewed plan and message); the server refuses
  // a plan the files no longer match.
  useEffect(() => {
    void selection;
    generation.current++;
    setPlan(undefined);
    setError('');
  }, [selection]);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );
  const action = async (
    kind: 'prepare' | 'apply' | 'recover' | 'dismiss',
    item?: PendingGitCommit
  ) => {
    if (
      busyRef.current ||
      ((kind === 'prepare' || kind === 'apply') && unsaved)
    )
      return;
    if (
      kind === 'dismiss' &&
      !window.confirm(
        '已人工核對並保留目前 HEAD 與暫存區？此動作只停止追蹤並釋放本次 Git 鎖，不套用準備的 index，也不撤銷已完成的提交。'
      )
    )
      return;
    busyRef.current = true;
    onActivity();
    setBusy(true);
    setError('');
    const ticket = generation.current;
    try {
      if (kind === 'prepare') {
        const prepared = await post<Plan>('prepare', { paths });
        if (ticket === generation.current) setPlan(prepared);
      } else if (kind === 'apply' && plan) {
        const applied = await post<{ commit: string }>('apply', {
          id: plan.id,
          token: plan.token,
          message,
        });
        if (ticket === generation.current) {
          setPlan(undefined);
          onChanged(`已確認提交 ${applied.commit.slice(0, 12)}。`);
        }
      } else if (kind === 'dismiss' && item) {
        await post('dismiss', {
          id: item.id,
          token: item.token,
          expectedHead: item.head,
          expectedIndex: item.index,
          expectedRef: item.ref,
        });
        if (ticket === generation.current)
          onChanged('已停止追蹤；目前 HEAD、暫存區與來源保持原樣。');
      } else if (kind === 'recover' && item) {
        const recovered = await post<{ state: string; commit: string }>(
          'recover',
          { id: item.id, token: item.token }
        );
        if (ticket === generation.current) {
          onChanged(
            recovered.state === 'committed'
              ? `已核對提交 ${recovered.commit.slice(0, 12)}，完成暫存區確認。`
              : '分支未切換，此次準備已取消；原 HEAD 與暫存區保留。'
          );
        }
      }
    } catch (reason) {
      if (ticket === generation.current) {
        setError(reason instanceof Error ? reason.message : String(reason));
        // 503: the workspace was busy and nothing started, so the reviewed
        // plan stays for 確認 again; any other failure needs a new review.
        if (kind === 'apply' && (reason as { status?: number }).status !== 503)
          setPlan(undefined);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <section className="cms-git-commit" aria-label="選定檔案提交">
      <h3>選定檔案提交</h3>
      <p>
        使用選定檔案的磁碟版本；已選檔案的暫存區會更新為提交版本，其餘暫存內容保留。提交只建立本機
        Git 版本。
      </p>
      {pending.map((item) => (
        <section key={item.id} aria-label="待核對的 Git 提交">
          <h4>提交結果待核對</h4>
          <p>
            候選提交：<code>{item.commit.slice(0, 12)}</code> · 目前 HEAD：
            <code>{item.head?.slice(0, 12) ?? '尚無提交'}</code>
          </p>
          <p>
            {item.refMatches ? '已找到準備的分支提交。' : '分支版本尚未確認。'}
            {item.indexMatches ? ' 暫存區符合預期。' : ' 暫存區仍須核對。'}
          </p>
          <ul>
            {item.files.map((file) => (
              <li key={file}>{file}</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => void action('recover', item)}
          >
            核對並收尾此提交
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void action('dismiss', item)}
          >
            已人工核對，保留現況並停止追蹤
          </button>
        </section>
      ))}
      {unsaved && <p role="status">請先完成筆記儲存與衝突處理，再準備提交。</p>}
      <p>已選 {paths.length} 個檔案。</p>
      <button
        type="button"
        disabled={busy || unsaved || !paths.length || pending.length > 0}
        onClick={() => void action('prepare')}
      >
        檢視本次提交
      </button>
      {plan && (
        <section aria-label="本次提交確認">
          {plan.files.length > paths.length && (
            <p>
              已加入同一筆記 ID
              的改名舊路徑刪除，請一併確認。路徑索引需另行選取並檢視。
            </p>
          )}
          <p>
            分支：{plan.ref.replace('refs/heads/', '')} · 基準：
            {plan.head?.slice(0, 12) ?? '第一筆提交'}
          </p>
          <ul>
            {plan.files.map((file) => (
              <li key={file.path}>
                {file.path} ·{' '}
                {file.version === null
                  ? '刪除'
                  : `版本 ${file.version.slice(0, 12)}`}
              </li>
            ))}
          </ul>
          <pre>{plan.diff}</pre>
          <label>
            提交訊息
            <textarea
              aria-label="Git 提交訊息"
              maxLength={10000}
              value={message}
              disabled={busy}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={busy || unsaved || !message.trim() || pending.length > 0}
            onClick={() => void action('apply')}
          >
            確認提交這些檔案
          </button>
        </section>
      )}
      {busy && <p role="status">正在核對 Git 操作…</p>}
      {error && (
        <p role="alert">
          {error}
          <button type="button" disabled={busy} onClick={() => onChanged()}>
            重新讀取提交狀態
          </button>
        </p>
      )}
    </section>
  );
}
