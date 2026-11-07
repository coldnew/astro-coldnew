import type { Blockquote, Root, RootContent } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';

export const ALERT_TYPES = [
  'NOTE',
  'TIP',
  'IMPORTANT',
  'WARNING',
  'CAUTION',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export const ALERT_STYLES = {
  NOTE: 'info',
  TIP: 'success',
  IMPORTANT: 'info',
  WARNING: 'warn',
  CAUTION: 'error',
} as const;
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkStringify, { bullet: '-' });
/** List markers other than the default `-`, so edits keep a list's own style. */
const bulletPrinters = {
  '*': unified()
    .use(remarkGfm)
    .use(remarkMdx)
    .use(remarkStringify, { bullet: '*' }),
  '+': unified()
    .use(remarkGfm)
    .use(remarkMdx)
    .use(remarkStringify, { bullet: '+' }),
};
const markdownParser = unified().use(remarkParse).use(remarkGfm);
export function parseKnowledge(
  source: string,
  format: 'md' | 'mdx' = 'mdx'
): Root {
  return (format === 'md' ? markdownParser : processor).parse(source);
}
export function printKnowledge(
  children: RootContent[],
  { bullet = '-' }: { bullet?: '-' | '*' | '+' } = {}
): string {
  const printer = bullet === '-' ? processor : bulletPrinters[bullet];
  return printer.stringify({ type: 'root', children });
}
/** The marker an existing bullet list uses, so a rewrite keeps it. */
export function listBullet(source: string): '-' | '*' | '+' | undefined {
  const marker = /^[ \t]*([-*+])[ \t]/m.exec(source)?.[1];
  return marker === '-' || marker === '*' || marker === '+'
    ? marker
    : undefined;
}
export function readAlert(node: Blockquote) {
  const first = node.children[0];
  if (first?.type !== 'paragraph' || first.children[0]?.type !== 'text') return;
  const text = first.children[0];
  const match =
    /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\n]*))?(?:\n|$)/.exec(
      text.value
    );
  if (!match) return;
  const remainder = [
    { ...text, value: text.value.slice(match[0].length) },
    ...first.children.slice(1),
  ];
  const children = remainder.some(
    (child) => child.type !== 'text' || child.value.length > 0
  )
    ? [{ ...first, children: remainder }, ...node.children.slice(1)]
    : node.children.slice(1);
  return { alert: match[1] as AlertType, title: match[2] ?? '', children };
}
