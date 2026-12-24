import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { assetFiles } from '../../scripts/publish/publication-store.mjs';
import mdxComponents from '../mdx-components';
import { repoLabel } from './ArchifyDiagram';
import {
  diagramProgress,
  diagramStatus,
  diagramSteps,
  NO_PROGRESS,
} from './cms/diagram-steps';
import { loadMdx, saveMdx } from './cms/mdx-adapter';

const line =
  '<ArchifyDiagram src="app/diagrams/demo-1a2b3c4d.archify.html" candidate="app/diagrams/demo-1a2b3c4d.archify.json" title="Demo 架構" type="architecture" repo="~/Workspace/demo" commit="76176bc14b607475545db1ff14c679c62491fbfb" date="2026-11-18" />';

test('an archify diagram is an editor block and its MDX round-trips unchanged', () => {
  const source = `前文\n\n${line}\n\n<ArchifyDiagram src="a.archify.html" future="x" />\n\n<ArchifyDiagram src={page.src} />\n`;
  const loaded = loadMdx(source);
  expect(Object.values(loaded.value).map((block) => block.type)).toEqual([
    'Paragraph',
    'KnowledgeArchifyDiagram',
    // Unknown props and expressions stay exactly as written.
    'KnowledgeSource',
    'KnowledgeSource',
  ]);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
});

test('the shared component is a sandboxed frame without same-origin', async () => {
  const { default: Content } = await evaluate(line, { ...runtime });
  const html = renderToStaticMarkup(
    createElement(Content, { components: mdxComponents })
  );
  expect(html).toContain(
    '<iframe src="app/diagrams/demo-1a2b3c4d.archify.html"'
  );
  expect(html).toContain('sandbox="allow-scripts"');
  expect(html).not.toContain('allow-same-origin');
  expect(html).toContain('title="互動圖：Demo 架構"');
  expect(html).toContain('>76176bc</code>');
  expect(html).toContain('<time dateTime="2026-11-18">');
  expect(html).toContain('開新分頁');
  // A local repository shows only its folder name, never the private path.
  expect(html).toContain('<span>demo</span>');
  expect(html).not.toContain('~/Workspace');
  expect(html).not.toContain('.archify.json');
  expect(html).not.toContain('<script');
});

test('repository labels and links', () => {
  expect(repoLabel('https://github.com/tt-a1i/archify.git')).toBe(
    'github.com/tt-a1i/archify'
  );
  expect(repoLabel('/Users/me/Workspace/secret-app/')).toBe('secret-app');
  expect(repoLabel('')).toBe('');
});

test('progress follows repo → compose → validate (repairs) → done', () => {
  let progress = NO_PROGRESS;
  const labels = () =>
    diagramSteps(progress)
      .map((step) => `${step.label}:${step.state}`)
      .join(' ');
  progress = diagramProgress(progress, { step: 'repo' });
  expect(labels()).toBe(
    '讀取 repo:active 撰寫圖表:pending 驗證:pending 完成:pending'
  );
  progress = diagramProgress(progress, { step: 'compose', attempt: 1 });
  progress = diagramProgress(progress, { step: 'validate', attempt: 1 });
  progress = diagramProgress(progress, { step: 'invalid', attempt: 1 });
  expect(diagramStatus(progress)).toBe('驗證未通過，修正中…');
  progress = diagramProgress(progress, { step: 'compose', attempt: 2 });
  expect(labels()).toBe(
    '讀取 repo:done 修正圖表（第 1 次）:active 驗證（第 1 次修正）:pending 完成:pending'
  );
  progress = diagramProgress(progress, { step: 'validate', attempt: 2 });
  expect(diagramStatus(progress)).toBe('驗證（第 1 次修正）…');
  progress = diagramProgress(progress, { step: 'done', attempt: 2 });
  expect(diagramSteps(progress).every((step) => step.state === 'done')).toBe(
    true
  );
  expect(diagramProgress(progress, { step: 'unknown' })).toBe(progress);
});

test('publishing copies the diagram HTML, not its private candidate', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'archify-publish-'));
  try {
    await mkdir(path.join(root, 'app', 'diagrams'), { recursive: true });
    await writeFile(
      path.join(root, 'app/diagrams/demo-1a2b3c4d.archify.html'),
      '<html></html>'
    );
    await writeFile(
      path.join(root, 'app/diagrams/demo-1a2b3c4d.archify.json'),
      '{}'
    );
    const files = await assetFiles(
      { path: 'app.mdx', markdown: `${line}\n`, frontmatter: {} },
      root
    );
    expect(files.map((file: { path: string }) => file.path)).toEqual([
      'app/diagrams/demo-1a2b3c4d.archify.html',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
