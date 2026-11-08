import { type ReactNode, useId } from 'react';
import {
  type ConflictChange,
  type ConflictValue,
  compareNoteConflict,
  type NoteConflictSnapshot,
} from './note-conflicts';
import './note-conflict-review.css';

const labels: Record<ConflictChange, string> = {
  unchanged: '相同',
  local: '本地修改',
  remote: '磁碟修改',
  'same-change': '雙方修改相同',
  conflict: '雙方修改不同',
  'unknown-base': '缺少原始基準',
};
const valueText = (value?: ConflictValue) =>
  value === undefined
    ? '沒有原始基準'
    : value.present
      ? JSON.stringify(value.value, null, 2)
      : '未設定';

export function NoteConflictReview({
  base,
  local,
  remote,
  busy,
  error,
  path,
  onRefresh,
  onClose,
  actions,
}: {
  base?: NoteConflictSnapshot;
  local: NoteConflictSnapshot;
  remote?: NoteConflictSnapshot;
  busy: boolean;
  error: string;
  path?: string;
  onRefresh: () => void;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const heading = useId();
  const result = remote && compareNoteConflict(base, local, remote);
  const fields = result?.fields.filter((field) => field.change !== 'unchanged');
  return (
    <section
      className="cms-conflict-review"
      aria-labelledby={heading}
      aria-busy={busy}
    >
      <header>
        <h2 id={heading}>版本比較</h2>
        <div>
          <button type="button" disabled={busy} onClick={onRefresh}>
            重新讀取磁碟版本
          </button>
          <button type="button" onClick={onClose}>
            關閉比較
          </button>
        </div>
      </header>
      <p>
        目前內容仍保留在編輯器。比較不會儲存或發布；磁碟欄顯示讀取當下的版本。
      </p>
      {actions}
      {!base && (
        <p role="status">
          這份草稿沒有可用的原始基準，無法判定哪一方修改；仍可對照本地與磁碟內容。
        </p>
      )}
      {busy && <p role="status">正在讀取磁碟版本…</p>}
      {error && <p role="alert">{error}</p>}
      {path && (
        <p className="cms-conflict-path">
          磁碟位置：<code>{path}</code>
        </p>
      )}
      {Boolean(remote?.frontmatter.deletedAt) && (
        <p role="alert">磁碟版本已移到垃圾桶，請先檢查還原狀態。</p>
      )}
      {result && (
        <p>
          正文：{labels[result.markdown]}；{fields?.length ?? 0} 個屬性有差異。
        </p>
      )}
      <div className="cms-conflict-sources">
        {(
          [
            ['原始基準', base],
            ['本地內容', local],
            ['磁碟版本', remote],
          ] as const
        ).map(([label, snapshot]) => (
          <div key={label}>
            <h3>{label}</h3>
            <p title={snapshot?.revision}>
              {snapshot?.revision
                ? `版本 ${snapshot.revision.slice(0, 12)}`
                : '沒有版本紀錄'}
            </p>
            <pre role="region" tabIndex={0} aria-label={`${label}正文`}>
              <code>
                {snapshot?.markdown ??
                  (label === '原始基準' ? '沒有原始基準' : '尚未讀取')}
              </code>
            </pre>
          </div>
        ))}
      </div>
      {Boolean(fields?.length) && (
        <details open>
          <summary>屬性差異（{fields?.length}）</summary>
          {fields?.map((field) => (
            <section key={field.key} aria-label={`屬性 ${field.key}`}>
              <h3>
                <code>{field.key}</code> · {labels[field.change]}
              </h3>
              <dl className="cms-conflict-sources">
                {(
                  [
                    ['原始基準', field.base],
                    ['本地內容', field.local],
                    ['磁碟版本', field.remote],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      <pre>{valueText(value)}</pre>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </details>
      )}
    </section>
  );
}
