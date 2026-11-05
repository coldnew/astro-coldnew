import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { readVideoEmbed } from '../../../src/components/cms/video-model';

/** Explicit lowercase MDX JSX bypasses components.iframe; transform only known data. */
export function remarkVideoEmbeds() {
  return (tree: Root) => {
    if (tree.children.some((node) => node.type === 'mdxjsEsm')) return;
    visit(tree, 'mdxJsxFlowElement', (node: any) => {
      if (node.name !== 'iframe') return;
      const video = readVideoEmbed(node);
      if (!video) return;
      node.name = 'VideoEmbed';
      node.attributes = Object.entries(video)
        .filter(([, value]) => value !== '')
        .map(([name, value]) => ({ type: 'mdxJsxAttribute', name, value }));
    });
  };
}
