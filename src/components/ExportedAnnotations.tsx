import {
  annotationAnchorId,
  type PublicAnnotation,
} from '../../astro/mdx/src/remark-annotations';
import { InlineLinks } from './InlineLinks';

export function ExportedAnnotations({
  entries = [],
}: {
  entries?: PublicAnnotation[];
}) {
  if (!entries.length) return null;
  return (
    <section aria-label="作者批注" className="exported-annotations">
      <h2>作者批注</h2>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id} id={annotationAnchorId(entry.id)}>
            <p style={{ whiteSpace: 'pre-wrap' }}>
              <InlineLinks text={entry.text} />
            </p>
            {entry.anchor && (
              <a
                href={`#${annotationAnchorId(entry.id)}-ref`}
                aria-label="返回批注原文"
              >
                ↩ 返回原文
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
