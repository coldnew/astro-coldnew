import type { Root } from 'mdast';
import { readVideoEmbed } from '../../../src/components/cms/video-model';

/** Explicit lowercase MDX JSX bypasses components.iframe; transform only known data. */
export function remarkVideoEmbeds() {
  return (tree: Root) => {
    if (tree.children.some((node) => node.type === 'mdxjsEsm')) return;
    for (const node of tree.children as any[]) {
      if (node.type !== 'mdxJsxFlowElement' || node.name !== 'iframe') continue;
      const video = readVideoEmbed(node);
      if (!video) continue;
      node.name = 'VideoEmbed';
      node.attributes = Object.entries(video)
        .filter(([, value]) => value !== '')
        .map(([name, value]) => ({ type: 'mdxJsxAttribute', name, value }));
    }
  };
}
