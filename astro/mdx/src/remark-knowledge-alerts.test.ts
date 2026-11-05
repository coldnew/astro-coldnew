import { expect, test } from 'vitest';
import { parseKnowledge } from '../../../src/lib/knowledge-syntax';
import { remarkKnowledgeAlerts } from './remark-knowledge-alerts';
import { compileMdxToModule } from './vite-plugin';

test('alerts compile to Callout while preserving inline formatting and nested content', async () => {
  const source =
    '> [!WARNING] Be careful\n> Keep **bold** and [links](https://example.com).\n>\n> - One\n> - Two\n';
  const tree = parseKnowledge(source);
  remarkKnowledgeAlerts()(tree);
  const callout = tree.children[0] as any;
  expect(callout.name).toBe('Callout');
  expect(
    callout.attributes.find((attribute: any) => attribute.name === 'type').value
  ).toBe('warn');
  expect(
    callout.attributes.find((attribute: any) => attribute.name === 'alert')
      .value
  ).toBe('WARNING');
  expect(
    callout.children[0].children.some((node: any) => node.type === 'strong')
  ).toBe(true);
  expect(callout.children[1].type).toBe('list');
  const compiled = await compileMdxToModule(source, {
    remarkPlugins: [remarkKnowledgeAlerts],
  });
  expect(compiled).toContain('Callout');
  expect(compiled).toContain('Be careful');
});
test('ordinary quotes and alert examples inside code remain unchanged', () => {
  const source = '> An ordinary quote\n\n```md\n> [!WARNING]\n> Example\n```\n';
  const tree = parseKnowledge(source);
  const original = structuredClone(tree);
  remarkKnowledgeAlerts()(tree);
  expect(tree).toEqual(original);
});
