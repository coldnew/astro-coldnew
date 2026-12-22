import { GitCompare, X } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { DraftComparison } from './draft-offer';
import { foldDiff, lineDiff } from './line-diff';
import './draft-compare.css';

function Diff({ before, after }: { before: string; after: string }) {
  const lines = useMemo(
    () => foldDiff(lineDiff(before, after)),
    [before, after]
  );
  if (lines.every((line) => line.kind === 'same' || line.kind === 'fold'))
    return <p>正文沒有差異。</p>;
  return (
    <pre className="cms-history-diff">
      {lines.map((line, index) =>
        line.kind === 'fold' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
          <span key={index} className="fold">
            ⋯ {line.count} 行未變更
          </span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
          <span key={index} className={line.kind}>
            {line.kind === 'added'
              ? '+ '
              : line.kind === 'removed'
                ? '- '
                : '  '}
            {line.text}
          </span>
        )
      )}
    </pre>
  );
}

const show = (value: unknown) =>
  value === undefined ? '（未設定）' : JSON.stringify(value);

function Fields({
  keys,
  before,
  after,
}: {
  keys: string[];
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}) {
  if (!keys.length) return null;
  return (
    <ul className="cms-draft-compare-fields">
      {keys.map((key) => (
        <li key={key}>
          <code>{key}</code>：{show(before[key])} → {show(after[key])}
        </li>
      ))}
    </ul>
  );
}

/**
 * What a stored draft changes, what the server changed since the draft
 * began, and what a merge would save. Read-only; the caller acts.
 */
export function DraftCompareDialog({
  comparison,
  savedAt,
  onClose,
  onMerge,
  onRestore,
  onDiscard,
}: {
  comparison: DraftComparison;
  savedAt: string;
  onClose: () => void;
  onMerge?: () => void;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { base, local, remote, yours, theirs, merged } = comparison;
  const start = base ?? remote;
  return (
    <dialog
      ref={dialog}
      className="cms-history cms-draft-compare"
      aria-labelledby="draft-compare-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id="draft-compare-title">
          <GitCompare size={18} aria-hidden="true" /> 比較本機草稿
        </h2>
        <button type="button" aria-label="關閉比較" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="cms-history-body">
        <section aria-labelledby="draft-compare-yours">
          <h3 id="draft-compare-yours">
            {base ? '你的草稿改了什麼' : '草稿與目前伺服器版本的差異'}
          </h3>
          <p className="cms-history-legend">
            {new Date(savedAt).toLocaleString('zh-TW')} 的草稿，相對於
            {base ? '它開始時的版本' : '目前伺服器版本'}：
            <span className="removed">刪除</span>／
            <span className="added">新增</span>
          </p>
          <Fields
            keys={yours.fields}
            before={start.frontmatter}
            after={local.frontmatter}
          />
          <Diff before={start.markdown} after={local.markdown} />
        </section>
        {base && theirs && (
          <section aria-labelledby="draft-compare-theirs">
            <h3 id="draft-compare-theirs">之後伺服器上的修改</h3>
            <p className="cms-history-legend">
              草稿開始後，其他分頁或裝置存到伺服器的變更：
            </p>
            <Fields
              keys={theirs.fields}
              before={base.frontmatter}
              after={remote.frontmatter}
            />
            <Diff before={base.markdown} after={remote.markdown} />
          </section>
        )}
        {merged && (
          <section aria-labelledby="draft-compare-merged">
            <h3 id="draft-compare-merged">合併後會存成</h3>
            <p className="cms-history-legend">
              兩邊改的是不同地方。合併結果相對於目前伺服器版本：
            </p>
            <Diff before={remote.markdown} after={merged.markdown} />
          </section>
        )}
        {base && theirs && !merged && (
          <p className="cms-draft-compare-note">
            兩邊改到同一段或同一個欄位，無法自動合併。還原草稿後，儲存時會開啟衝突處理，逐項決定要保留哪一邊。
          </p>
        )}
      </div>
      <footer>
        {onMerge && (
          <button type="button" onClick={onMerge}>
            合併到最新版本
          </button>
        )}
        <button
          type="button"
          className={onMerge ? 'cms-draft-compare-secondary' : undefined}
          onClick={onRestore}
        >
          {theirs ? '只還原草稿（之後處理衝突）' : '還原草稿'}
        </button>
        <button
          type="button"
          className="cms-draft-compare-secondary"
          onClick={onDiscard}
        >
          捨棄草稿
        </button>
      </footer>
    </dialog>
  );
}
