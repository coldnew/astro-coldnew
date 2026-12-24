import { Buffer } from 'node:buffer';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';
import {
  applyNotionImport,
  cleanNotionRowMarkdown,
  coercePropertyValue,
  extractNotionId,
  inferPropertyType,
  planNotionImport,
  rewriteNotionMarkdown,
  stripNotionId,
  unpackZip,
} from './notion-importer.mjs';

/**
 * Creates a valid in-memory ZIP buffer with Deflate compression for testing.
 */
function createZipArchive(
  files: Array<{ path: string; content: string | Buffer; method?: number }>
) {
  const localChunks: Buffer[] = [];
  const cdChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const isDir = file.path.endsWith('/');
    const rawData = Buffer.isBuffer(file.content)
      ? file.content
      : Buffer.from(file.content || '', 'utf8');

    const method = isDir ? 0 : (file.method ?? 8);
    const compressedData =
      method === 8 ? zlib.deflateRawSync(rawData) : rawData;

    const pathBuf = Buffer.from(file.path, 'utf8');
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(method, 8); // compression method
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(0, 14); // crc32
    localHeader.writeUInt32LE(compressedData.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(pathBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    const localOffset = offset;
    localChunks.push(localHeader, pathBuf, compressedData);
    offset += localHeader.length + pathBuf.length + compressedData.length;

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0); // cd signature
    cdHeader.writeUInt16LE(20, 4); // version made by
    cdHeader.writeUInt16LE(20, 6); // version needed
    cdHeader.writeUInt16LE(0, 8); // flags
    cdHeader.writeUInt16LE(method, 10); // method
    cdHeader.writeUInt16LE(0, 12); // mod time
    cdHeader.writeUInt16LE(0, 14); // mod date
    cdHeader.writeUInt32LE(0, 16); // crc32
    cdHeader.writeUInt32LE(compressedData.length, 20);
    cdHeader.writeUInt32LE(rawData.length, 24);
    cdHeader.writeUInt16LE(pathBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30); // extra len
    cdHeader.writeUInt16LE(0, 32); // comment len
    cdHeader.writeUInt16LE(0, 34); // disk num
    cdHeader.writeUInt16LE(0, 36); // internal attr
    cdHeader.writeUInt32LE(0, 38); // external attr
    cdHeader.writeUInt32LE(localOffset, 42); // local header offset

    cdChunks.push(cdHeader, pathBuf);
  }

  const cdOffset = offset;
  const cdData = Buffer.concat(cdChunks);
  const cdSize = cdData.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // eocd signature
  eocd.writeUInt16LE(0, 4); // disk num
  eocd.writeUInt16LE(0, 6); // cd disk num
  eocd.writeUInt16LE(files.length, 8); // total entries on disk
  eocd.writeUInt16LE(files.length, 10); // total entries
  eocd.writeUInt32LE(cdSize, 12); // cd size
  eocd.writeUInt32LE(cdOffset, 16); // cd offset
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localChunks, cdData, eocd]);
}

describe('Notion ID and Path Parsing', () => {
  it('strips 32-hex ID from titles and filenames', () => {
    expect(
      stripNotionId('My Project Plan 3a2c58f0b7df4b9e9b048d08cb504780')
    ).toBe('My Project Plan');
    expect(stripNotionId('Tasks-3a2c58f0b7df4b9e9b048d08cb504780')).toBe(
      'Tasks'
    );
    expect(stripNotionId('Just A Page')).toBe('Just A Page');
    expect(
      stripNotionId('API Guide 8f9b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d')
    ).toBe('API Guide');
  });

  it('extracts Notion ID from filenames and paths', () => {
    expect(extractNotionId('My Page 3a2c58f0b7df4b9e9b048d08cb504780.md')).toBe(
      '3a2c58f0b7df4b9e9b048d08cb504780'
    );
    expect(
      extractNotionId('Tasks 8f9b1c2d-3e4f-5a6b-7c8d-9e0f1a2b3c4d.csv')
    ).toBe('8f9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d');
    expect(extractNotionId('NoIdHere.md')).toBeNull();
  });
});

describe('ZIP Unpacker', () => {
  it('extracts files compressed with Deflate (method 8)', () => {
    const zipBuf = createZipArchive([
      { path: 'hello.txt', content: 'Hello World from Deflate!' },
      { path: 'sub/note.md', content: '# Sub Note\n\nContent here.' },
    ]);

    const entries = unpackZip(zipBuf);
    expect(entries).toHaveLength(2);
    expect(entries[0].path).toBe('hello.txt');
    expect(entries[0].data.toString('utf8')).toBe('Hello World from Deflate!');
    expect(entries[1].path).toBe('sub/note.md');
    expect(entries[1].data.toString('utf8')).toBe(
      '# Sub Note\n\nContent here.'
    );
  });

  it('extracts files stored without compression (method 0)', () => {
    const zipBuf = createZipArchive([
      { path: 'raw.txt', content: 'Uncompressed raw string', method: 0 },
    ]);

    const entries = unpackZip(zipBuf);
    expect(entries).toHaveLength(1);
    expect(entries[0].data.toString('utf8')).toBe('Uncompressed raw string');
  });

  it('rejects path traversal in ZIP archive', () => {
    const malicious = createZipArchive([
      { path: '../evil.sh', content: 'rm -rf /' },
    ]);
    expect(() => unpackZip(malicious)).toThrow('ZIP 內包含不安全的路徑');
  });
});

describe('Notion Column Types and Property Coercion', () => {
  it('infers checkbox, number, date, select, and text correctly', () => {
    expect(inferPropertyType(['Yes', 'No', 'Yes'])).toBe('checkbox');
    expect(inferPropertyType(['10', '25.5', '100'])).toBe('number');
    expect(inferPropertyType(['2026-11-11', '2026-12-01'])).toBe('date');
    expect(
      inferPropertyType(['https://example.com', 'https://github.com'])
    ).toBe('url');
    expect(inferPropertyType(['Design, Engineering', 'Product'])).toBe(
      'multi_select'
    );
    expect(inferPropertyType(['In Progress', 'Done', 'In Progress'])).toBe(
      'select'
    );
  });

  it('coerces cell values to CMS property values', () => {
    expect(coercePropertyValue('number', '42')).toBe(42);
    expect(coercePropertyValue('checkbox', 'Yes')).toBe(true);
    expect(coercePropertyValue('checkbox', 'No')).toBe(false);
    expect(coercePropertyValue('date', '2026-11-11 -> 2026-11-15')).toBe(
      '2026-11-11'
    );
    expect(coercePropertyValue('multi_select', 'Tag1, Tag2')).toEqual([
      'Tag1',
      'Tag2',
    ]);
    expect(coercePropertyValue('text', 'Hello')).toBe('Hello');
  });
});

describe('Notion Row Markdown Cleanup', () => {
  it('removes Notion property header metadata block from row markdown', () => {
    const raw = `# Task Detail
Status: Done
Priority: High
Date: November 11, 2026
---
Here is the actual note content.
Second line of details.`;

    const cleaned = cleanNotionRowMarkdown(raw);
    expect(cleaned).toBe(
      'Here is the actual note content.\nSecond line of details.'
    );
  });
});

describe('Notion Import Planner', () => {
  it('analyzes Notion zip structure and generates accurate plan', async () => {
    const zipBuf = createZipArchive([
      {
        path: 'Architecture 3a2c58f0b7df4b9e9b048d08cb504780.md',
        content: '# System Architecture\n\nOverview of the platform.',
      },
      {
        path: 'Architecture 3a2c58f0b7df4b9e9b048d08cb504780/diagram.png',
        content: Buffer.from('fake-png-bytes'),
      },
      {
        path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv',
        content:
          'Name,Status,Priority\nDeploy v1,Done,P0\nWrite Tests,In Progress,P1',
      },
      {
        path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b/Deploy v1 11223344556677889900aabbccddeeff.md',
        content: '# Deploy v1\n\nDeployment checklists.',
      },
    ]);

    const plan = await planNotionImport(zipBuf);
    expect(plan.valid).toBe(true);
    expect(plan.summary.totalPages).toBe(1); // Architecture
    expect(plan.summary.totalDatabases).toBe(1); // Tasks
    expect(plan.summary.totalDatabaseRows).toBe(2);
    expect(plan.summary.totalAttachments).toBe(1); // diagram.png

    expect(plan.databases[0].title).toBe('Tasks');
    expect(plan.databases[0].properties).toHaveLength(2);
    expect(plan.databases[0].properties[0].name).toBe('Status');
    expect(plan.databases[0].properties[1].name).toBe('Priority');
  });
});

describe('Link and Asset Rewriting', () => {
  it('rewrites Notion relative links to CMS internal page links', () => {
    const rawMd =
      'Check out [Architecture Plan](Architecture%203a2c58f0b7df4b9e9b048d08cb504780.md) for details.';
    const idMap = new Map([
      ['3a2c58f0b7df4b9e9b048d08cb504780', 'cms-uuid-123'],
    ]);
    const assetMap = new Map<string, string>();

    const rewritten = rewriteNotionMarkdown(rawMd, idMap, assetMap);
    expect(rewritten).toBe(
      'Check out [Architecture Plan](page:cms-uuid-123) for details.'
    );
  });

  it('rewrites image references to local CMS attachment URLs', () => {
    const rawMd =
      '![Platform Diagram](Architecture%203a2c58f0b7df4b9e9b048d08cb504780/diagram.png)';
    const idMap = new Map<string, string>();
    const assetMap = new Map([
      [
        'Architecture 3a2c58f0b7df4b9e9b048d08cb504780/diagram.png',
        '/blog/_notion/diagram.png',
      ],
    ]);

    const rewritten = rewriteNotionMarkdown(rawMd, idMap, assetMap);
    expect(rewritten).toBe('![Platform Diagram](/blog/_notion/diagram.png)');
  });
});

describe('applyNotionImport', () => {
  it('atomically creates databases, rows, and pages with published: false and remapped links', async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'notion-import-test-'));
    await mkdir(path.join(tempDir, 'pages'), { recursive: true });
    const store = createContentStore(tempDir);

    const zipBuf = createZipArchive([
      {
        path: 'Architecture 3a2c58f0b7df4b9e9b048d08cb504780.md',
        content:
          '# Architecture\n\nSee [Tasks](Tasks%204f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv) and ![Diagram](diagram.png).',
      },
      {
        path: 'diagram.png',
        content: Buffer.from('image-bytes-mock'),
      },
      {
        path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv',
        content:
          'Name,Status,Priority\nBuild Core,Done,P0\nReview,In Progress,P1',
      },
      {
        path: 'Tasks 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b/Build Core 11223344556677889900aabbccddeeff.md',
        content: '# Build Core\nStatus: Done\n---\nDetailed core build notes.',
      },
    ]);

    try {
      const result = await applyNotionImport(store, null, zipBuf, {
        targetDirectory: tempDir,
      });

      expect(result.success).toBe(true);
      expect(result.importedDatabasesCount).toBe(1);
      expect(result.importedAttachmentsCount).toBe(1);

      // Verify all created pages in content store
      const list = await store.list();
      expect(list.length).toBeGreaterThanOrEqual(4); // 1 db, 2 rows, 1 page

      // Check all pages have published: false
      for (const p of list) {
        expect(p.frontmatter.published).toBe(false);
      }

      // Check the regular page
      const archPage = list.find((p) => p.frontmatter.title === 'Architecture');
      expect(archPage).toBeDefined();
      expect(archPage?.markdown).toContain(
        '![Diagram](/blog/_notion/diagram.png)'
      );
      expect(archPage?.markdown).toContain('(page:');

      // Check the database page
      const dbPage = list.find((p) => p.frontmatter.title === 'Tasks');
      expect(dbPage).toBeDefined();
      expect(dbPage?.frontmatter.database).toBeDefined();
      expect(dbPage?.frontmatter.database.properties).toHaveLength(2);

      // Check the row pages
      const coreRow = list.find((p) => p.frontmatter.title === 'Build Core');
      expect(coreRow).toBeDefined();
      expect(coreRow?.frontmatter.parentId).toBe(dbPage?.id);
      expect(coreRow?.frontmatter.properties?.Status).toBe('Done');
      expect(coreRow?.markdown).toBe('Detailed core build notes.\n');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

describe('Notion Importer HTTP API', () => {
  it('serves POST /api/workspace/notion/plan and /api/workspace/notion/apply', async () => {
    const tempDir = await mkdtemp(path.join(tmpdir(), 'notion-api-test-'));
    const pages = path.join(tempDir, 'pages');
    await mkdir(pages, { recursive: true });

    const api = createWorkspaceApi({
      root: pages,
      publicationsRoot: path.join(tempDir, 'publications'),
    });

    const server = createServer((req, res) => {
      void api.handle(req, res, () => {
        res.statusCode = 404;
        res.end();
      });
    });

    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Missing port');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const zipBuf = createZipArchive([
      {
        path: 'Guide 3a2c58f0b7df4b9e9b048d08cb504780.md',
        content: '# User Guide\n\nWelcome.',
      },
      {
        path: 'Roadmap 4f5e6a7b8c9d0e1f2a3b4c5d6e7f8a9b.csv',
        content: 'Name,Phase\nMVP,Q1\nScale,Q2',
      },
    ]);

    try {
      // 1. Plan endpoint with JSON base64 payload
      const planRes = await fetch(`${baseUrl}/api/workspace/notion/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64: zipBuf.toString('base64') }),
      });
      expect(planRes.status).toBe(200);
      const planData = await planRes.json();
      expect(planData.plan.valid).toBe(true);
      expect(planData.plan.summary.totalPages).toBe(1);
      expect(planData.plan.summary.totalDatabases).toBe(1);

      // 2. Apply endpoint
      const applyRes = await fetch(`${baseUrl}/api/workspace/notion/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64: zipBuf.toString('base64') }),
      });
      expect(applyRes.status).toBe(200);
      const applyData = await applyRes.json();
      expect(applyData.result.success).toBe(true);
      expect(applyData.result.importedDatabasesCount).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
