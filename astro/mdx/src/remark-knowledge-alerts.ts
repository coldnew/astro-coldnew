import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { ALERT_STYLES, readAlert } from '../../../src/lib/knowledge-syntax';

/** Compile alerts to the same component as explicit JSX, without rewriting files. */
export function remarkKnowledgeAlerts() {
  return (tree: Root) => {
    visit(tree, 'blockquote', (node, index, parent) => {
      const alert = readAlert(node);
      if (!alert || index == null || !parent) return;
      parent.children[index] = {
        type: 'mdxJsxFlowElement',
        name: 'Callout',
        attributes: [
          {
            type: 'mdxJsxAttribute',
            name: 'type',
            value: ALERT_STYLES[alert.alert],
          },
          {
            type: 'mdxJsxAttribute',
            name: 'title',
            value: alert.title || alert.alert,
          },
          { type: 'mdxJsxAttribute', name: 'alert', value: alert.alert },
        ],
        children: alert.children,
        position: node.position,
      };
    });
  };
}
