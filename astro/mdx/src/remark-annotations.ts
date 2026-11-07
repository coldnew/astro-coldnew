import { projectAnnotationText } from '../../../src/lib/annotation-projection.mjs';
import { summaryFingerprint } from '../../../src/lib/page-notes.mjs';

export type PublicAnnotation = {
  id: string;
  text: string;
  anchor?: { start: number; end: number; quoteHash: string };
};
export function annotationAnchorId(id: string) {
  return `annotation-${Array.from(new TextEncoder().encode(id), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
/** Native anchors only; run before plugins that transform the source tree. */
export function remarkAnnotations(
  options: { entries?: PublicAnnotation[] } = {}
) {
  return (tree: any, file: any) => {
    const entries: PublicAnnotation[] =
      options.entries ?? file.data?.astro?.frontmatter?.publicAnnotations ?? [];
    if (!entries.some((entry) => entry.anchor)) return;
    const projection = projectAnnotationText(String(file));
    const insertions: {
      path: number[];
      offset: number;
      entry: PublicAnnotation;
      number: number;
    }[] = [];
    for (const [index, entry] of entries.entries()) {
      if (!entry.anchor) continue; // Legacy snapshots remain readable.
      const { start, end, quoteHash } = entry.anchor;
      const block = projection.blocks.find(
        (block) => start >= block.start && end <= block.end && end > start
      );
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        !block ||
        summaryFingerprint(
          Array.from(projection.text).slice(start, end).join('')
        ) !== quoteHash
      )
        throw new Error('公開批注無法在匯出正文定位，請重新檢查公開快照');
      const point = block.units[end - block.start - 1].end;
      let path = point.path;
      let node = tree;
      for (let depth = 0; depth < path.length; depth++) {
        node = node.children?.[path[depth]];
        if (!node) throw new Error('公開批注 AST 不一致');
        if (node.type === 'link' || node.type === 'linkReference') {
          path = path.slice(0, depth + 1);
          break; // Never nest a backlink inside an existing link.
        }
      }
      insertions.push({ path, offset: point.offset, entry, number: index + 1 });
    }
    insertions.sort((a, b) => {
      for (let i = 0; i < Math.min(a.path.length, b.path.length); i++)
        if (a.path[i] !== b.path[i]) return b.path[i] - a.path[i];
      return (
        b.path.length - a.path.length ||
        b.offset - a.offset ||
        b.number - a.number
      );
    });
    for (const insertion of insertions) {
      const { path, offset, entry, number } = insertion;
      let parent = tree;
      for (const index of path.slice(0, -1)) parent = parent.children[index];
      const index = path.at(-1) as number;
      const node = parent.children[index];
      const id = annotationAnchorId(entry.id);
      const marker = {
        type: 'mdxJsxTextElement',
        name: 'sup',
        attributes: [
          { type: 'mdxJsxAttribute', name: 'id', value: `${id}-ref` },
          {
            type: 'mdxJsxAttribute',
            name: 'className',
            value: 'annotation-reference',
          },
        ],
        children: [
          {
            type: 'link',
            url: `#${id}`,
            data: { hProperties: { 'aria-label': `作者批注 ${number}` } },
            // A compiler-owned literal keeps reference numbers out of heading
            // slug text. It still renders ordinary static link text.
            children: [
              {
                type: 'mdxTextExpression',
                value: JSON.stringify(String(number)),
                data: {
                  estree: {
                    type: 'Program',
                    sourceType: 'module',
                    body: [
                      {
                        type: 'ExpressionStatement',
                        expression: {
                          type: 'Literal',
                          value: String(number),
                          raw: JSON.stringify(String(number)),
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
        ],
      };
      if (node.type === 'text' || node.type === 'inlineCode') {
        const before = node.value.slice(0, offset),
          after = node.value.slice(offset);
        parent.children.splice(
          index,
          1,
          ...(before ? [{ ...node, value: before }] : []),
          marker,
          ...(after ? [{ ...node, value: after }] : [])
        );
      } else parent.children.splice(index + 1, 0, marker);
    }
  };
}
