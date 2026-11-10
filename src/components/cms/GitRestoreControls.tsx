import { useEffect, useRef, useState } from 'react';
import { foldDiff, lineDiff } from './line-diff';

type RestoredPage = { id: string; path: string; revision: string };
type Plan = {
  id: string;
  token: string;
  pageId: string;
  revision: string;
  title: string;
  previousTitle: string;
  historicalPath: string;
  markdown: string;
  currentMarkdown: string;
  legacyIdentity: boolean;
  assets: { path: string; size: number; digest: string }[];
};
async function post<T>(action: string, payload: unknown): Promise<T> {
  const response = await fetch(`/api/workspace/git/restore/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Git 還原尚未確認。');
  return value;
}

export function GitRestoreControls({
  pagePath,
  pageId,
  revision,
  commitId,
  unavailable,
  onBusy,
  onError,
  onRestored,
}: {
  pagePath: string;
  pageId: string;
  revision: string;
  commitId: string;
  unavailable: boolean;
  onBusy: (busy: boolean) => void;
  onError: (message: string) => void;
  onRestored: (page: RestoredPage, expectedRevision: string) => Promise<void>;
}) {
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    void pagePath;
    void pageId;
    void revision;
    void commitId;
    void unavailable;
    generation.current++;
    setPlan(undefined);
  }, [pagePath, pageId, revision, commitId, unavailable]);
  const run = async (apply: boolean) => {
    if (active.current || unavailable || (apply && !plan)) return;
    active.current = true;
    setBusy(true);
    onBusy(true);
    onError('');
    const version = generation.current;
    try {
      if (!apply) {
        const next = await post<Plan>('prepare', {
          path: pagePath,
          pageId,
          revision,
          commitId,
        });
        if (version === generation.current) setPlan(next);
      } else if (plan) {
        const result = await post<{ requestId: string; post: RestoredPage }>(
          'apply',
          { id: plan.id, token: plan.token }
        );
        if (
          result.requestId !== plan.id ||
          result.post?.id !== pageId ||
          !result.post.path ||
          !/^[a-f0-9]{64}$/.test(result.post.revision)
        )
          throw new Error(
            '伺服器回覆未能確認還原身分與版本，請重新開啟筆記核對。'
          );
        await onRestored(result.post, plan.revision);
      }
    } catch (cause) {
      setPlan(undefined);
      onError(
        `${cause instanceof Error ? cause.message : String(cause)} 關閉面板並重新開啟筆記核對結果；不會自動重送或清除草稿。`
      );
    } finally {
      active.current = false;
      setBusy(false);
      onBusy(false);
    }
  };
  return (
    <section className="cms-git-restore" aria-label="還原目前筆記的 Git 版本">
      <h4>還原到目前筆記</h4>
      <p>
        僅還原正文與標題；保留目前的工作區、階層、屬性與公開快照。套用前先保留檢查點，不變更
        Git HEAD 或暫存區。標題變更會沿一般改名流程同步連結文字。
      </p>
      {unavailable && (
        <p role="status">請先完成儲存、解決衝突或解除鎖定，再還原。</p>
      )}
      <button
        type="button"
        disabled={busy || unavailable}
        onClick={() => void run(false)}
      >
        檢視還原預覽
      </button>
      {busy && (
        <p role="status">{plan ? '正在核對並還原…' : '正在核對歷史與附件…'}</p>
      )}
      {plan && (
        <>
          <p>
            標題：{plan.previousTitle} → {plan.title}
          </p>
          <p>歷史來源：{plan.historicalPath}</p>
          {plan.legacyIdentity && (
            <p>
              舊版本沒有穩定 ID，依目前筆記的 Git 歷史鏈核對；不替換目前 ID。
            </p>
          )}
          <p>
            附件使用目前磁碟上已核對的檔案；本次不還原附件的歷史內容。動態 MDX
            運算式原樣保留，請確認自訂元件內的動態路徑。
          </p>
          {plan.assets.length > 0 && (
            <details>
              <summary>已核對 {plan.assets.length} 個附件</summary>
              <ul>
                {plan.assets.map((asset) => (
                  <li key={asset.path}>
                    {asset.path} · {asset.size} bytes ·{' '}
                    {asset.digest.slice(0, 10)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p>正文差異：− 目前內容／+ 還原內容</p>
          <pre>
            {foldDiff(lineDiff(plan.currentMarkdown, plan.markdown))
              .map((line) =>
                line.kind === 'fold'
                  ? `⋯ ${line.count} 行未變更`
                  : `${line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '} ${line.text}`
              )
              .join('\n')}
          </pre>
          <button
            type="button"
            disabled={busy || unavailable}
            onClick={() => void run(true)}
          >
            確認還原正文與標題
          </button>
        </>
      )}
    </section>
  );
}
