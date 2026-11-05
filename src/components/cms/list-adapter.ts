import type { SlateElement, YooptaBlockData } from '@yoopta/editor';
import type { List, ListItem, RootContent } from 'mdast';
import { uniqueId } from './browser-utils';
export const LIST_TYPES = new Set(['BulletedList', 'NumberedList', 'TodoList']);
export function projectList(
  node: List,
  inline: (children: any[]) => any[],
  depth = 0
): YooptaBlockData[] {
  const result: YooptaBlockData[] = [];
  for (const item of node.children) {
    const nestedIndex = item.children.findIndex(
      (child) => child.type === 'list'
    );
    const paragraphs =
      nestedIndex === -1 ? item.children : item.children.slice(0, nestedIndex);
    const nested = nestedIndex === -1 ? [] : item.children.slice(nestedIndex);
    if (
      paragraphs.some((child) => child.type !== 'paragraph') ||
      nested.some((child) => child.type !== 'list')
    )
      throw new Error('Preserve complex list item');
    const content = paragraphs.flatMap((paragraph, index) => [
      ...(index ? [{ text: '\n\n' }] : []),
      ...inline((paragraph as any).children),
    ]);
    const type =
      item.checked != null
        ? 'TodoList'
        : node.ordered
          ? 'NumberedList'
          : 'BulletedList';
    result.push({
      id: uniqueId(),
      type,
      value: [
        {
          id: uniqueId(),
          type:
            type === 'TodoList'
              ? 'todo-list'
              : node.ordered
                ? 'numbered-list'
                : 'bulleted-list',
          children: content.length ? content : [{ text: '' }],
          props: {
            ...(type === 'TodoList' ? { checked: item.checked } : {}),
            ...(node.ordered ? { listStart: node.start ?? 1 } : {}),
          },
        } as SlateElement,
      ],
      meta: { order: 0, depth },
    });
    for (const child of nested)
      result.push(...projectList(child as List, inline, depth + 1));
  }
  return result;
}
export function listNodes(
  blocks: YooptaBlockData[],
  phrasing: (children: any[]) => any[]
): RootContent[] {
  const roots: List[] = [];
  const stack: { list: List; item: ListItem; depth: number }[] = [];
  const base = Math.min(...blocks.map((block) => block.meta.depth ?? 0));
  for (const block of blocks) {
    const root = block.value[0] as SlateElement;
    const ordered = block.type === 'NumberedList';
    const depth = Math.max(0, (block.meta.depth ?? 0) - base);
    while ((stack.at(-1)?.depth ?? -1) > depth) stack.pop();
    let level = stack.at(-1);
    if (!level || level.depth !== depth || level.list.ordered !== ordered) {
      if (level?.depth === depth) stack.pop();
      const list: List = {
        type: 'list',
        ordered,
        start: ordered ? Number(root.props?.listStart ?? 1) : null,
        spread: false,
        children: [],
      };
      const parent = stack.at(-1);
      if (parent) parent.item.children.push(list);
      else roots.push(list);
      level = { list, depth, item: undefined as unknown as ListItem };
      stack.push(level);
    }
    const item: ListItem = {
      type: 'listItem',
      spread: false,
      checked: block.type === 'TodoList' ? Boolean(root.props?.checked) : null,
      children: splitParagraphs(root.children).map((children) => ({
        type: 'paragraph',
        children: phrasing(children),
      })),
    };
    level.list.children.push(item);
    level.item = item;
  }
  return roots;
}

function splitParagraphs(nodes: any[]): any[][] {
  const result: any[][] = [[]];
  for (const node of nodes) {
    if (typeof node.text !== 'string') {
      result[result.length - 1].push(node);
      continue;
    }
    const parts = node.text.split(/\n\n+/);
    parts.forEach((text: string, index: number) => {
      if (index) result.push([]);
      if (text) result[result.length - 1].push({ ...node, text });
    });
  }
  return result;
}
