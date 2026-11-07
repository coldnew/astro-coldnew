import GithubSlugger from 'github-slugger';
import type { Root } from 'mdast';
import { toString as nodeText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import { readComponent } from '../../../src/components/cms/component-registry';

/**
 * Build-time data for registry components. Only the rendered tree changes;
 * the MDX source keeps `<TableOfContents />` without a heading list.
 */
export function remarkRegistryComponents() {
  return (tree: Root) => {
    let headings: { depth: number; text: string; slug: string }[] | undefined;
    const collect = () => {
      // Same slugger and text as the heading ids the page renders.
      const slugger = new GithubSlugger();
      const found: { depth: number; text: string; slug: string }[] = [];
      visit(tree, 'heading', (node) => {
        const text = nodeText(node).trim();
        if (text)
          found.push({ depth: node.depth, text, slug: slugger.slug(text) });
      });
      return found;
    };
    visit(tree, 'mdxJsxFlowElement', (node: any) => {
      const component = readComponent(node);
      if (component?.spec.name !== 'TableOfContents') return;
      headings ??= collect();
      node.attributes.push({
        type: 'mdxJsxAttribute',
        name: 'items',
        value: JSON.stringify(headings),
      });
    });
  };
}
