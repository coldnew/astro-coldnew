import { expect, test } from 'vitest';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { aiTextToMdx } from './AiAssistant';

test('AI text cannot introduce executable MDX or erase unknown components', () => {
  const original = '<Callout type="note">Keep original</Callout>\n';
  const text =
    'import thing from "x"\n\nexport const x = 3\n\n<Component run={danger()} />\n\n```js\n{code}\n```\n\n# heading & text';
  const body = `${original}\n${aiTextToMdx(text)}\n`;
  expect(body.startsWith(original)).toBe(true);
  expect(() => parseKnowledge(body, 'mdx')).not.toThrow();
  expect(body).not.toContain('\nimport ');
  expect(body).not.toContain('\nexport ');
  expect(body).toContain('\\<Component');
});

test('generated text has no MDX code nodes, including indented imports', () => {
  const inputs = [
    '  import value from "secret"',
    '\ufeffexport const value = 1',
    '<script>{danger()}</script>',
    '{globalThis.process}',
    'import("module")',
  ];
  for (const input of inputs) {
    const tree = parseKnowledge(aiTextToMdx(input), 'mdx');
    const visit = (node: { type: string; children?: unknown[] }) => {
      expect(node.type.startsWith('mdx')).toBe(false);
      for (const child of node.children ?? []) visit(child as typeof node);
    };
    visit(tree);
  }
});
