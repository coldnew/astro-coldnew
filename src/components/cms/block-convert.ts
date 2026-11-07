import type { YooEditor } from '@yoopta/editor';
import { loadMdx } from './mdx-adapter';
/**
 * "Turn into" for text blocks. The target block is built from its MDX syntax
 * through the normal adapter, then receives the original inline content, so
 * marks and links survive and the result serializes like hand-written MDX.
 */
export type TurnInto =
  | 'Paragraph'
  | 'HeadingOne'
  | 'HeadingTwo'
  | 'HeadingThree'
  | 'BulletedList'
  | 'NumberedList'
  | 'TodoList'
  | 'Blockquote'
  | 'KnowledgeCallout'
  | 'KnowledgeToggle'
  | 'Code';

export const TURN_INTO: { type: TurnInto; label: string; template: string }[] =
  [
    { type: 'Paragraph', label: '文字', template: 'x' },
    { type: 'HeadingOne', label: '標題 1', template: '# x' },
    { type: 'HeadingTwo', label: '標題 2', template: '## x' },
    { type: 'HeadingThree', label: '標題 3', template: '### x' },
    { type: 'BulletedList', label: '項目清單', template: '- x' },
    { type: 'NumberedList', label: '編號清單', template: '1. x' },
    { type: 'TodoList', label: '待辦清單', template: '- [ ] x' },
    { type: 'Blockquote', label: '引言', template: '> x' },
    { type: 'KnowledgeCallout', label: 'Callout', template: '> [!NOTE]\n> x' },
    {
      type: 'KnowledgeToggle',
      label: '切換清單',
      template: '<details>\n<summary>x</summary>\n\n</details>',
    },
    { type: 'Code', label: '程式碼', template: '```text\nx\n```' },
  ];

/** Blocks whose content is inline text and can be converted safely. */
export const CONVERTIBLE = new Set<string>(
  TURN_INTO.filter((item) => item.type !== 'Code').map((item) => item.type)
);

type Node = { text?: string; type?: string; children?: Node[] } & Record<
  string,
  unknown
>;
const isText = (node: Node) => typeof node.text === 'string';
const isInline = (node: Node) => isText(node) || node.type === 'link';

/** Elements that directly hold inline content, in document order. */
function inlineContainers(node: Node): Node[] {
  const children = node.children ?? [];
  if (children.length && children.every(isInline)) return [node];
  return children.flatMap((child) =>
    isText(child) ? [] : inlineContainers(child)
  );
}

/** The block's inline content; several paragraphs join with line breaks. */
export function inlineContent(elements: Node[]): Node[] {
  const groups = elements.flatMap(inlineContainers);
  return groups.flatMap((group, index) => [
    ...(index ? [{ text: '\n', hardBreak: true } as Node] : []),
    ...structuredClone(group.children ?? []),
  ]);
}

export function plainText(inline: Node[]): string {
  return inline
    .map((node) =>
      isText(node) ? (node.text ?? '') : plainText(node.children ?? [])
    )
    .join('');
}

/** Copies `template` and puts `inline` into its first inline container. */
export function withInline<T extends Node>(template: T, inline: Node[]): T {
  const copy = structuredClone(template);
  const [target] = inlineContainers(copy);
  if (target) target.children = inline.length ? inline : [{ text: '' }];
  return copy;
}

export function codeSource(text: string) {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map((m) => m[0].length)
  );
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

/** Rebuilds a text block as another type from its MDX syntax. */
export function convertBlock(
  editor: YooEditor,
  blockId: string,
  type: TurnInto
) {
  const block = editor.getEditorValue()[blockId];
  if (!block || block.type === type) return;
  const inline = inlineContent(block.value as never);
  const source =
    type === 'Code'
      ? codeSource(plainText(inline))
      : (TURN_INTO.find((item) => item.type === type)?.template ?? 'x');
  // Void code blocks must be created by the editor itself to render live.
  const element =
    type === 'Code'
      ? editor.y('code', {
          props: { nodeType: 'void', kind: 'code', source },
        })
      : withInline(
          Object.values(loadMdx(source).value)[0].value[0] as never,
          inline
        );
  editor.toggleBlock(type, {
    at: block.meta.order,
    scope: 'block',
    preserveContent: false,
    focus: true,
    elements: element as never,
  });
}
