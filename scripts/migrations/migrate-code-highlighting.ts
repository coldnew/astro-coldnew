/** One-time MDX tree hint migration. Default is a dry run; --apply writes only changed notes. */

import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { treeHints } from '../../src/lib/code-decoration';

const apply = process.argv.includes('--apply');
const parser = unified().use(remarkParse).use(remarkMdx);
const changes: {
  file: string;
  blocks: number;
  before: string;
  after: string;
}[] = [];
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
for (const entry of await readdir('workspace/pages/blog')) {
  if (!entry.endsWith('.mdx')) continue;
  const file = join('workspace/pages/blog', entry);
  const source = await readFile(file, 'utf8');
  // Keep frontmatter byte-for-byte, including unsupported keys.
  const prefix = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(source)?.[0] ?? '';
  const body = source.slice(prefix.length);
  const edits: { start: number; end: number; text: string }[] = [];
  visit(parser.parse(body), 'code', (node) => {
    if (!['text', 'sh', 'bash', 'shell', null, undefined].includes(node.lang))
      return;
    const converted = treeHints(node.value);
    if (
      !converted ||
      node.position?.start.offset == null ||
      node.position.end.offset == null
    )
      return;
    const original = body.slice(
      node.position.start.offset,
      node.position.end.offset
    );
    const fence = /^(`{3,}|~{3,})/.exec(original)?.[0];
    if (!fence) return;
    edits.push({
      start: node.position.start.offset,
      end: node.position.end.offset,
      text: `${fence}tree${node.meta ? ` ${node.meta}` : ''} ${converted.meta}\n${converted.code}\n${fence}`,
    });
  });
  if (!edits.length) continue;
  let next = body;
  for (const edit of edits.reverse())
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  const result = prefix + next;
  changes.push({
    file,
    blocks: edits.length,
    before: hash(source),
    after: hash(result),
  });
  if (apply) {
    if ((await readFile(file, 'utf8')) !== source)
      throw new Error(`Concurrent edit: ${file}`);
    await writeFile(file, result);
  }
}
if (apply && changes.length)
  await writeFile(
    'docs/migrations/code-highlighting.json',
    `${JSON.stringify({ changes }, null, 2)}\n`
  );
console.log(
  JSON.stringify({
    apply,
    files: changes.length,
    blocks: changes.reduce((sum, entry) => sum + entry.blocks, 0),
  })
);
