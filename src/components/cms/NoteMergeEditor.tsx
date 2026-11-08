import { MdxSourceEditor } from './MdxSourceEditor';
import { compileNoteMerge, type NoteMergeDraft } from './note-merge';
import './note-conflict-review.css';

export function NoteMergeEditor({
  draft,
  busy,
  stored,
  storageFailed,
  error,
  onChange,
  onApply,
  onRefresh,
  onClose,
  onDiscard,
}: {
  draft: NoteMergeDraft;
  busy: boolean;
  stored: boolean;
  storageFailed: boolean;
  error: string;
  onChange: (draft: NoteMergeDraft) => void;
  onApply: () => void;
  onRefresh: () => void;
  onClose: () => void;
  onDiscard: () => void;
}) {
  let validation = '';
  let removed: string[] = [];
  try {
    removed = compileNoteMerge(
      draft.reviewed,
      draft.markdown,
      draft.metadataText,
      draft.reviewed.revision
    ).removedFields;
  } catch (error) {
    validation = error instanceof Error ? error.message : String(error);
  }
  return (
    <section
      className="cms-conflict-review cms-merge-editor"
      aria-label="人工合併"
      onKeyDown={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === 's'
        ) {
          event.preventDefault();
          event.stopPropagation();
          if (!busy && !validation) onApply();
        }
      }}
    >
      <header>
        <h2>人工合併</h2>
        <button type="button" onClick={onClose}>
          收起合併提案
        </button>
      </header>
      <p>
        正文以本地內容開始，屬性以磁碟版本開始。請對照原文編輯；確認前只暫存提案，原筆記保持不變。
      </p>
      <p>
        審閱版本：<code>{draft.reviewed.revision.slice(0, 12)}</code>
      </p>
      <p role="status">
        {storageFailed
          ? '提案只在此分頁的記憶體中，請先複製內容備份。'
          : stored
            ? '合併提案已暫存在此裝置'
            : '正在暫存合併提案…'}
      </p>
      <details>
        <summary>對照本地與磁碟原文</summary>
        <div className="cms-merge-references">
          <div>
            <h3>開始合併時的本地原文</h3>
            <pre>{draft.sourceMarkdown}</pre>
          </div>
          <div>
            <h3>審閱的磁碟原文</h3>
            <pre>{draft.reviewed.markdown}</pre>
            <h3>磁碟屬性</h3>
            <pre>{JSON.stringify(draft.reviewed.frontmatter, null, 2)}</pre>
          </div>
        </div>
      </details>
      <h3>合併正文</h3>
      <div className="cms-merge-source">
        <MdxSourceEditor
          value={draft.markdown}
          format="mdx"
          readOnly={busy}
          onChange={(markdown) => onChange({ ...draft, markdown })}
          onSave={onApply}
        />
      </div>
      <details>
        <summary>進階：合併屬性（JSON）</summary>
        <p>
          可合併自訂屬性、批注與標籤；移除 key
          代表刪除該屬性。筆記身分、工作區、公開狀態與 alias 須沿用磁碟版本。
        </p>
        <textarea
          aria-label="合併屬性 JSON"
          rows={12}
          readOnly={busy}
          value={draft.metadataText}
          onChange={(event) =>
            onChange({ ...draft, metadataText: event.target.value })
          }
        />
      </details>
      {validation && <p role="alert">{validation}</p>}
      {removed.length > 0 && <p>將移除屬性：{removed.join('、')}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="cms-merge-actions">
        <button
          type="button"
          disabled={busy || Boolean(validation)}
          onClick={onApply}
        >
          確認合併並儲存
        </button>
        <button type="button" disabled={busy} onClick={onRefresh}>
          更新比較基準並保留提案
        </button>
        <button type="button" disabled={busy} onClick={onDiscard}>
          放棄合併提案
        </button>
      </div>
    </section>
  );
}
