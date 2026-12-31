import { useEffect, useRef, useState } from 'react';
import { GitCommitControls, type PendingGitCommit } from './GitCommitControls';
import { GitRemoteControls } from './GitRemoteControls';
import { GitRemoteSetup } from './GitRemoteSetup';
import { type GitRemoteSnapshot, GitRemoteStatus } from './GitRemoteStatus';
import { GitRestoreControls } from './GitRestoreControls';
import { errorText } from './request-utils';

type FileStatus = {
  path: string;
  index: string;
  worktree: string;
  original?: string;
};
type Status = {
  remote?: GitRemoteSnapshot;
  pending?: PendingGitCommit[];
  branch: string;
  hasHead: boolean;
  publicationIncluded: boolean;
  files: FileStatus[];
};
type Commit = {
  id: string;
  date: string;
  author: string;
  subject: string;
  path: string;
};
type Detail = {
  notice?: string;
  path: string;
  staged: string;
  working: string;
  untracked: string | null;
  commits: Commit[];
};
const labels: Record<string, string> = {
  ' ': '無變更',
  M: '修改',
  A: '新增',
  D: '刪除',
  R: '改名',
  C: '複製',
  U: '衝突',
  '?': '未追蹤',
};
async function get<T>(route: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/workspace/git/${route}`, {
    signal,
    cache: 'no-store',
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || '無法讀取 Git 資料。');
  return payload;
}

/** Disk and Git are inspected without touching the editor's unsaved draft. */
export function GitPanel({
  pagePath,
  pageId,
  unsaved,
  revision,
  locked = false,
  onRestored,
  beforePull,
  afterPull,
  pullBlocked,
  onClose,
}: {
  pagePath?: string;
  pageId?: string;
  unsaved: boolean;
  revision?: string;
  locked?: boolean;
  beforePull?: () => void;
  afterPull?: () => Promise<void>;
  pullBlocked?: boolean;
  onRestored?: (
    page: { id: string; path: string; revision: string },
    expectedRevision: string
  ) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState<Detail>();
  const [detailError, setDetailError] = useState('');
  const [commit, setCommit] = useState('');
  const [commitDiff, setCommitDiff] = useState<string>();
  const [commitError, setCommitError] = useState('');
  const [commitPaths, setCommitPaths] = useState<string[]>([]);
  const [commitResult, setCommitResult] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  useEffect(() => {
    void refresh;
    const controller = new AbortController();
    setStatus(undefined);
    setError('');
    get<Status>('status', controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setStatus(value);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(errorText(reason));
      });
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setDetail(undefined);
    setDetailError('');
    setCommit('');
    const route = selected
      ? `file?file=${encodeURIComponent(selected)}`
      : pagePath
        ? `page?path=${encodeURIComponent(pagePath)}&id=${encodeURIComponent(pageId ?? '')}`
        : '';
    if (route && status)
      get<Detail>(route, controller.signal)
        .then((value) => {
          if (!controller.signal.aborted) setDetail(value);
        })
        .catch((reason) => {
          if (!controller.signal.aborted) setDetailError(errorText(reason));
        });
    return () => controller.abort();
  }, [selected, pagePath, pageId, status]);
  useEffect(() => {
    const controller = new AbortController();
    setCommitDiff(undefined);
    setCommitError('');
    if (commit && detail)
      get<{ diff: string }>(
        `commit?file=${encodeURIComponent(detail.path)}&id=${commit}`,
        controller.signal
      )
        .then((value) => {
          if (!controller.signal.aborted) setCommitDiff(value.diff);
        })
        .catch((reason) => {
          if (!controller.signal.aborted) setCommitError(errorText(reason));
        });
    return () => controller.abort();
  }, [commit, detail]);
  return (
    <dialog
      ref={dialog}
      className="cms-git-panel"
      aria-labelledby="git-panel-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!restoring) onClose();
      }}
    >
      <header>
        <h2 id="git-panel-title">Git 版本與變更</h2>
        <button
          type="button"
          onClick={onClose}
          disabled={restoring}
          aria-label="關閉 Git 面板"
        >
          關閉
        </button>
      </header>
      <p>
        顯示磁碟已儲存的筆記來源與同一 repo 的公開快照。Git 版本、私人儲存、Blog
        發布與部署各自獨立。
      </p>
      {unsaved && (
        <p role="status">編輯器有未儲存或待確認的內容，此處不包含該份草稿。</p>
      )}
      {commitResult && <p role="status">{commitResult}</p>}
      {restoreError && <p role="alert">{restoreError}</p>}
      <button
        type="button"
        disabled={restoring}
        onClick={() => setRefresh((value) => value + 1)}
      >
        重新讀取 Git 狀態
      </button>
      {error ? (
        <p role="alert">{error}</p>
      ) : !status ? (
        <p role="status">讀取 Git 狀態中…</p>
      ) : (
        <>
          <p>
            分支：{status.branch || '分離 HEAD'} ·{' '}
            {status.hasHead ? '已有提交' : '尚無提交'}
          </p>
          {status.remote && <GitRemoteStatus snapshot={status.remote} />}
          <GitRemoteSetup onChanged={() => setRefresh((value) => value + 1)} />
          <GitRemoteControls
            operation="fetch"
            onChanged={() => setRefresh((value) => value + 1)}
          />
          <GitRemoteControls
            operation="pull"
            beforePull={beforePull}
            afterPull={afterPull}
            pullBlocked={pullBlocked}
            onChanged={() => setRefresh((value) => value + 1)}
          />
          <GitRemoteControls
            operation="push"
            onChanged={() => setRefresh((value) => value + 1)}
          />
          <GitRemoteControls
            operation="create-branch"
            onChanged={() => setRefresh((value) => value + 1)}
          />
          {!status.publicationIncluded && (
            <p>公開快照未納入本次檢視（目錄尚不可讀或使用另一個 repo）。</p>
          )}
          <div className="cms-git-columns">
            <nav aria-label="Git 來源變更">
              {pagePath && (
                <button
                  type="button"
                  disabled={restoring}
                  aria-pressed={!selected}
                  onClick={() => setSelected('')}
                >
                  目前筆記的 Git 歷史
                </button>
              )}
              <h3>來源變更（{status.files.length}）</h3>
              {!status.files.length && (
                <p>允許範圍內沒有 Git 變更；不代表已發布或已部署。</p>
              )}
              <ul>
                {status.files.map((file) => (
                  <li key={file.path}>
                    <label className="cms-git-select">
                      <input
                        type="checkbox"
                        disabled={restoring}
                        aria-label={`提交 ${file.path}`}
                        checked={commitPaths.includes(file.path)}
                        onChange={(event) => {
                          const pair = [
                            file.path,
                            ...(file.original ? [file.original] : []),
                          ];
                          setCommitPaths((current) =>
                            event.target.checked
                              ? [...new Set([...current, ...pair])]
                              : current.filter((value) => !pair.includes(value))
                          );
                        }}
                      />
                      加入本次提交
                    </label>
                    <button
                      type="button"
                      disabled={restoring}
                      aria-pressed={detail?.path === file.path}
                      onClick={() => setSelected(file.path)}
                    >
                      <span>{file.path}</span>
                      <small>
                        暫存區：{labels[file.index] ?? file.index} · 工作樹：
                        {labels[file.worktree] ?? file.worktree}
                      </small>
                      {file.original && <small>原路徑：{file.original}</small>}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <section aria-label="Git 檔案內容">
              {detailError && <p role="alert">{detailError}</p>}
              {!detail && !detailError ? (
                <p>
                  {selected || pagePath
                    ? '讀取檔案資料中…'
                    : '選擇來源查看差異與歷史。'}
                </p>
              ) : (
                detail && (
                  <>
                    <h3>{detail.path}</h3>
                    <h4>暫存區差異</h4>
                    <pre>{detail.staged || '沒有暫存區差異。'}</pre>
                    <h4>工作樹差異</h4>
                    <pre>{detail.working || '沒有工作樹差異。'}</pre>
                    {detail.untracked !== null && (
                      <>
                        <h4>未追蹤來源預覽</h4>
                        <pre>{detail.untracked}</pre>
                      </>
                    )}
                    <h4>此檔案最近 30 筆提交</h4>
                    {detail.notice && <p role="status">{detail.notice}</p>}
                    {!detail.commits.length && (
                      <p>
                        沒有此路徑的 Git
                        提交紀錄。未提交的改名尚不會出現在歷史中。
                      </p>
                    )}
                    <ul>
                      {detail.commits.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            disabled={restoring}
                            aria-pressed={commit === item.id}
                            onClick={() => setCommit(item.id)}
                          >
                            {item.subject}
                            <small>
                              {item.id.slice(0, 10)} · {item.author} ·{' '}
                              {item.date}
                            </small>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {commit && (
                      <section aria-label="選定提交差異">
                        <h4>提交 {commit.slice(0, 10)}</h4>
                        {commitError ? (
                          <p role="alert">{commitError}</p>
                        ) : (
                          <pre>{commitDiff ?? '讀取提交差異中…'}</pre>
                        )}
                      </section>
                    )}
                    {commit &&
                      !selected &&
                      pagePath &&
                      pageId &&
                      revision &&
                      onRestored && (
                        <GitRestoreControls
                          key={`${pagePath}:${commit}`}
                          pagePath={pagePath}
                          pageId={pageId}
                          revision={revision}
                          commitId={commit}
                          unavailable={unsaved || locked}
                          onBusy={setRestoring}
                          onError={setRestoreError}
                          onRestored={onRestored}
                        />
                      )}
                  </>
                )
              )}
            </section>
            <GitCommitControls
              onActivity={() => setCommitResult('')}
              paths={commitPaths}
              unsaved={unsaved || restoring}
              pending={status.pending ?? []}
              onChanged={(result) => {
                if (result) setCommitResult(result);
                setCommitPaths([]);
                setRefresh((value) => value + 1);
              }}
            />
          </div>
        </>
      )}
    </dialog>
  );
}
