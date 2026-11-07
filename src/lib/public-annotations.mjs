import {
  projectAnnotationText,
  resolveAnnotationTarget,
} from './annotation-projection.mjs';
import { readAnnotations } from './annotations.mjs';
import { summaryFingerprint } from './page-notes.mjs';

/** Whitelist only public prose and a checked position. Never export quote context. */
export function projectPublicAnnotations(values, markdown, format = 'mdx') {
  const projection = projectAnnotationText(markdown, format);
  return readAnnotations(values).flatMap((note) => {
    if (note.raw?.export !== true) return [];
    if (!note.supported || !note.text?.trim())
      throw new Error('公開批注格式不支援，請取消公開選擇或修復批注');
    const entry = { id: note.id, text: note.text.trim() };
    if (note.target.type === 'page') return [entry];
    const location = resolveAnnotationTarget(projection, note.target);
    if (location.state !== 'linked')
      throw new Error(
        '公開批注的原文待定位，請重新連結、改成整頁備忘，或取消公開選擇'
      );
    return [
      {
        ...entry,
        anchor: {
          start: location.start,
          end: location.end,
          quoteHash: summaryFingerprint(note.target.quote.exact),
        },
      },
    ];
  });
}
