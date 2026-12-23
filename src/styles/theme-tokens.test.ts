import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const COLOR =
  /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|(?<![-\w])(?:white|black)(?![-\w])/g;
const SHEETS = {
  'cms.css': 'cms',
  'finance.css': 'fin',
  'video-embed.css': 'video',
  'reading.css': 'read',
  'cms-ios.css': 'ios',
};

/** A sheet with its `@import`s inlined in order (cms.css is split by area). */
const sheet = (file: string): string =>
  readFileSync(path.join(__dirname, file), 'utf8').replace(
    /^@import '\.\/([\w-]+\.css)';.*$/gm,
    (_, part: string) => sheet(part)
  );

/** The leading `:root {}` and `:root.dark {}` token blocks, and the rest. */
function split(source: string) {
  const blocks: Record<string, Map<string, string>> = {};
  let rest = source;
  for (const selector of [':root', ':root.dark']) {
    const start = rest.indexOf(`${selector} {`);
    const end = rest.indexOf('\n}', start);
    const body = rest.slice(start, end);
    blocks[selector] = new Map(
      [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]])
    );
    rest = rest.slice(0, start) + rest.slice(end + 2);
  }
  return { blocks, rest };
}

test.each(
  Object.entries(SHEETS)
)('%s uses theme tokens, each defined for light and dark', (file, prefix) => {
  const source = sheet(file);
  const { blocks, rest: code } = split(source);
  // Comments may mention colors; keep line numbers by blanking them.
  const rest = code.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );
  const stray = rest
    .split('\n')
    .flatMap((line, index) =>
      [...line.matchAll(COLOR)].map(
        (m) => `${index + 1}: ${m[0]} in ${line.trim()}`
      )
    );
  expect(stray).toEqual([]);
  const used = new Set(
    [...rest.matchAll(new RegExp(`var\\(--(${prefix}-[\\w-]+)`, 'g'))].map(
      (m) => m[1]
    )
  );
  for (const name of used) {
    expect(blocks[':root'].has(name), name).toBe(true);
    expect(blocks[':root.dark'].has(name), name).toBe(true);
  }
  // Own tokens come in light/dark pairs; dark may also tune third-party variables.
  const own = (block: Map<string, string>) =>
    [...block.keys()].filter((name) => name.startsWith(`${prefix}-`)).sort();
  expect(own(blocks[':root'])).toEqual(own(blocks[':root.dark']));
});
