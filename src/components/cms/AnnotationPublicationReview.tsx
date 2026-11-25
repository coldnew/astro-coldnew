import {
  projectAnnotationText,
  resolveAnnotationTarget,
} from '../../lib/annotation-projection.mjs';
import { readAnnotations } from '../../lib/annotations.mjs';
import { annotationPublicationState } from '../../lib/page-notes.mjs';
import { InlineLinks } from '../InlineLinks';

export function AnnotationPublicationReview({
  values,
  markdown,
  published,
  disabled,
  onChange,
}: {
  values: unknown[];
  markdown: string;
  published?: { id: string; text: string }[];
  disabled?: boolean;
  onChange: (values: unknown[]) => void;
}) {
  const notes = readAnnotations(values);
  const projection = projectAnnotationText(markdown);
  const selected = notes.filter((note) => note.exported);
  if (!notes.length && !published?.length) return null;
  return (
    <section aria-label="公開批注檢查" className="cms-public-annotation-review">
      <h3>公開註解</h3>
      <p>
        已選 {selected.length}{' '}
        則。私人批注不公開；勾選只更新筆記，建立公開快照後讀者才會看到。
      </p>
      <details>
        <summary>檢查與選擇批注</summary>
        {notes.map((note) => {
          const location = resolveAnnotationTarget(projection, note.target);
          const linked =
            location.state === 'linked' || location.state === 'page';
          return (
            <div key={note.index} className="cms-public-annotation-choice">
              <label>
                <input
                  type="checkbox"
                  checked={note.exported}
                  disabled={disabled || (!note.supported && !note.exported)}
                  aria-label={`公開註解：${note.text || '無法解析的批注'}`}
                  onChange={(event) =>
                    onChange(
                      values.map((value, index) =>
                        index === note.index &&
                        value &&
                        typeof value === 'object'
                          ? { ...value, export: event.target.checked }
                          : value
                      )
                    )
                  }
                />
                納入公開註解
              </label>
              {note.target?.type === 'text' && (
                <blockquote>{note.target.quote.exact}</blockquote>
              )}
              <p style={{ whiteSpace: 'pre-wrap' }}>
                {note.text ? (
                  <InlineLinks text={note.text} />
                ) : (
                  '此紀錄格式不支援，請取消公開選擇後修復。'
                )}
              </p>
              <small>{annotationPublicationState(note.raw, published)}</small>
              {note.exported && (!linked || !note.supported) && (
                <p role="alert">
                  原文待定位或紀錄不支援，無法公開。請回批注欄重新連結、改為整頁備忘，或取消選擇。
                </p>
              )}
            </div>
          );
        })}
        {published
          ?.filter((entry) => !notes.some((note) => note.id === entry.id))
          .map((entry) => (
            <p key={entry.id}>待從快照移除：{entry.text}</p>
          ))}
      </details>
    </section>
  );
}
