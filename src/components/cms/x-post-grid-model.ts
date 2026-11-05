import { parseKnowledge } from '../../lib/knowledge-syntax';
import { readXPostCard } from './x-post-model';
export function readXPostGrid(node: any, source: string) {
  if (
    node.type !== 'mdxJsxFlowElement' ||
    node.name !== 'XPostGrid' ||
    node.attributes.length ||
    node.children.length !== 2
  )
    return;
  const cards = node.children.map((child: any) => {
    const post = readXPostCard(child);
    if (!post) return undefined;
    const start = child.position.start.offset - node.position.start.offset;
    const end = child.position.end.offset - node.position.start.offset;
    return { post, source: source.slice(start, end), start, end };
  });
  if (cards.some((card: any) => !card)) return;
  return { source, cards };
}
export function parseXPostGrid(source: string) {
  const nodes = parseKnowledge(source).children;
  if (nodes.length !== 1) throw new Error('貼文群組來源無效');
  const group = readXPostGrid(nodes[0], source);
  if (!group) throw new Error('貼文群組需要兩張靜態貼文卡片');
  return group;
}
export function replaceGridCard(source: string, index: number, card: string) {
  const group = parseXPostGrid(source);
  const slot = group.cards[index];
  if (!slot) throw new Error('貼文位置無效');
  return parseXPostGrid(
    source.slice(0, slot.start) + card + source.slice(slot.end)
  );
}
