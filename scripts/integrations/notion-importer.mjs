// @ts-check
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseCsv, unguard } from '../../src/lib/csv.ts';
import { localDay } from '../../src/lib/local-day.mjs';
import {
  ATTACHMENT_EXTENSIONS,
  attachmentKind,
} from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';
import { ContentError } from '../content/content-errors.mjs';

/** @import { ContentStore, NotePayload, StoredPage } from '../content/note-types.d.ts' */

/**
 * @typedef {{ path: string, isDir: boolean, data: Buffer, size: number }} ZipEntry
 * @typedef {{ name: string, type: string }} NotionProperty
 * @typedef {{
 *   notionId: string | null,
 *   title: string,
 *   csvPath: string,
 *   rowsCount: number,
 *   properties: NotionProperty[],
 *   cmsId?: string,
 * }} NotionDatabasePlan
 * @typedef {{
 *   notionId: string | null,
 *   parentNotionId: string | null,
 *   title: string,
 *   path: string,
 *   size: number,
 *   isDatabaseRow: boolean,
 *   cmsId?: string,
 * }} NotionPagePlan
 * @typedef {{
 *   path: string,
 *   name: string,
 *   size: number,
 *   kind: string,
 * }} NotionAttachmentPlan
 * @typedef {{
 *   valid: boolean,
 *   summary: {
 *     totalPages: number,
 *     totalDatabases: number,
 *     totalDatabaseRows: number,
 *     totalAttachments: number,
 *   },
 *   databases: NotionDatabasePlan[],
 *   pages: NotionPagePlan[],
 *   attachments: NotionAttachmentPlan[],
 *   warnings: string[],
 * }} NotionImportPlan
 * @typedef {{
 *   success: boolean,
 *   createdPagesCount: number,
 *   importedDatabasesCount: number,
 *   importedAttachmentsCount: number,
 *   createdPages: Array<{ id: string, title: unknown, path: string }>,
 * }} NotionImportResult
 */

/**
 * Notion 32-character hexadecimal ID suffix pattern:
 * e.g. "My Page Title 3a2c58f0b7df4b9e9b048d08cb504780.md"
 * e.g. "Database-3a2c58f0b7df4b9e9b048d08cb504780"
 */
const NOTION_ID_REGEX = /[ _-]?([0-9a-f]{32})$/i;
const UUID_REGEX =
  /[ _-]?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Strips Notion's 32-hex ID or UUID from a title or folder name.
 * e.g. "Design System 3a2c58f0b7df4b9e9b048d08cb504780" -> "Design System"
 *
 * @param {string | null | undefined} rawName
 * @returns {string}
 */
export function stripNotionId(rawName) {
  if (!rawName) return '';
  const decoded = decodeSafe(rawName);
  let cleaned = decoded.replace(UUID_REGEX, '').trim();
  cleaned = cleaned.replace(NOTION_ID_REGEX, '').trim();
  return cleaned || decoded;
}

/**
 * Extracts Notion 32-hex ID or UUID from a filename or URL-encoded string.
 *
 * @param {string | null | undefined} rawName
 * @returns {string | null}
 */
export function extractNotionId(rawName) {
  if (!rawName) return null;
  const decoded = decodeSafe(rawName);
  const ext = path.extname(decoded);
  const base = ext ? decoded.slice(0, -ext.length) : decoded;

  const matchUuid = base.match(UUID_REGEX);
  if (matchUuid) return matchUuid[1].toLowerCase().replace(/-/g, '');

  const matchHex = base.match(NOTION_ID_REGEX);
  if (matchHex) return matchHex[1].toLowerCase();

  return null;
}

/** @param {string} str */
function decodeSafe(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/**
 * Pure Node.js ZIP archive unpacker.
 * Parses End of Central Directory (EOCD) and Central Directory to extract all files.
 * Supports compression method 0 (Store) and 8 (Deflate).
 *
 * @param {Buffer} buffer - The raw zip buffer
 * @returns {ZipEntry[]}
 */
export function unpackZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new ContentError('無效的 ZIP 檔案格式', 400);
  }

  // Find End of Central Directory Record (EOCD signature 0x06054b50)
  let eocdOffset = -1;
  const maxSearch = Math.min(buffer.length - 22, 65557);
  for (
    let i = buffer.length - 22;
    i >= buffer.length - 22 - maxSearch && i >= 0;
    i--
  ) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new ContentError('找不到 ZIP 中央目錄（EOCD）', 400);
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  let currentOffset = cdOffset;
  const entries = [];

  for (let i = 0; i < totalEntries; i++) {
    if (currentOffset + 46 > buffer.length) break;
    const signature = buffer.readUInt32LE(currentOffset);
    if (signature !== 0x02014b50) break;

    const compressionMethod = buffer.readUInt16LE(currentOffset + 10);
    const compressedSize = buffer.readUInt32LE(currentOffset + 20);
    const uncompressedSize = buffer.readUInt32LE(currentOffset + 24);
    const fileNameLen = buffer.readUInt16LE(currentOffset + 28);
    const extraLen = buffer.readUInt16LE(currentOffset + 30);
    const commentLen = buffer.readUInt16LE(currentOffset + 32);
    const localHeaderOffset = buffer.readUInt32LE(currentOffset + 42);

    const fileNameRaw = buffer.toString(
      'utf8',
      currentOffset + 46,
      currentOffset + 46 + fileNameLen
    );
    const entryPath = fileNameRaw.replace(/\\/g, '/');

    // Security check: reject path traversal
    if (
      entryPath.includes('../') ||
      entryPath.startsWith('/') ||
      entryPath.startsWith('..')
    ) {
      throw new ContentError(`ZIP 內包含不安全的路徑：${entryPath}`, 400);
    }

    const isDir = entryPath.endsWith('/');

    let data = /** @type {Buffer} */ (Buffer.alloc(0));
    if (!isDir && localHeaderOffset + 30 <= buffer.length) {
      const localSig = buffer.readUInt32LE(localHeaderOffset);
      if (localSig === 0x04034b50) {
        const localFileNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataOffset =
          localHeaderOffset + 30 + localFileNameLen + localExtraLen;

        const compressedData = buffer.subarray(
          dataOffset,
          dataOffset + compressedSize
        );
        if (compressionMethod === 0) {
          data = compressedData;
        } else if (compressionMethod === 8) {
          try {
            data = zlib.inflateRawSync(compressedData);
          } catch (err) {
            throw new ContentError(
              `ZIP 檔案解壓失敗 (${entryPath}): ${/** @type {Error} */ (err).message}`,
              400
            );
          }
        }
      }
    }

    entries.push({
      path: entryPath,
      isDir,
      data,
      size: uncompressedSize,
    });

    currentOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

/**
 * Infers a property type from sampled string values (Notion CSV columns).
 *
 * @param {Array<string | null | undefined>} values
 * @returns {string}
 */
export function inferPropertyType(values) {
  const nonEmpty = values.map((v) => (v ?? '').trim()).filter(Boolean);
  if (nonEmpty.length === 0) return 'text';

  // Checkbox
  if (
    nonEmpty.every((v) =>
      /^(yes|no|true|false|1|0|checked|unchecked)$/i.test(v)
    )
  ) {
    return 'checkbox';
  }

  // Number
  if (nonEmpty.every((v) => !Number.isNaN(Number(v)))) {
    return 'number';
  }

  // Date (ISO-like: 2026-11-11, 2026/11/11, or date ranges)
  if (nonEmpty.every((v) => /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(v))) {
    return 'date';
  }

  // URL
  if (nonEmpty.every((v) => /^https?:\/\//i.test(v))) {
    return 'url';
  }

  // Multi-select (contains comma separated items)
  if (nonEmpty.some((v) => v.includes(','))) {
    return 'multi_select';
  }

  // Select (low unique distinct values)
  const unique = new Set(nonEmpty);
  if (unique.size <= Math.min(10, Math.ceil(nonEmpty.length * 0.4))) {
    return 'select';
  }

  return 'text';
}

/**
 * Coerces cell string value to CMS property value based on type.
 *
 * @param {string} type
 * @param {string | null | undefined} raw
 * @returns {string | number | boolean | string[] | null}
 */
export function coercePropertyValue(type, raw) {
  const cell = unguard((raw ?? '').trim());
  if (!cell) return null;

  switch (type) {
    case 'number': {
      const num = Number(cell);
      return Number.isNaN(num) ? null : num;
    }
    case 'checkbox':
      return /^(yes|true|1|checked)$/i.test(cell);
    case 'date': {
      // If date range "2026-01-01 -> 2026-01-05", take start date
      const match = cell.match(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/);
      return match ? match[0].replace(/\//g, '-') : null;
    }
    case 'multi_select': {
      const items = cell
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return items.length > 0 ? items : null;
    }
    default:
      return cell;
  }
}

/**
 * Cleans Notion markdown row text. Notion often prepends properties to row markdown:
 * e.g.
 *   # Row Title
 *   Property 1: Value
 *   Property 2: Value
 *   ---
 *   Actual row content...
 *
 * @param {string | null | undefined} rawMarkdown
 * @returns {string}
 */
export function cleanNotionRowMarkdown(rawMarkdown) {
  if (!rawMarkdown) return '';
  const lines = rawMarkdown.split('\n');
  let startIdx = 0;

  // Skip title header (# ...)
  if (lines[0]?.startsWith('# ')) {
    startIdx = 1;
  }

  // Skip leading blank lines
  while (startIdx < lines.length && !lines[startIdx].trim()) {
    startIdx++;
  }

  // If there are key: value lines followed by horizontal rule, skip them
  let hrIndex = -1;
  for (let i = startIdx; i < Math.min(startIdx + 20, lines.length); i++) {
    if (/^---|^___|^\*\*\*/.test(lines[i].trim())) {
      hrIndex = i;
      break;
    }
  }

  if (hrIndex !== -1) {
    // Only skip if the lines between startIdx and hrIndex look like metadata lines
    const candidateLines = lines.slice(startIdx, hrIndex);
    const looksLikeProps = candidateLines.every(
      (l) => !l.trim() || /^[a-zA-Z0-9_\u4e00-\u9fa5\s]+:\s*/.test(l.trim())
    );
    if (looksLikeProps) {
      startIdx = hrIndex + 1;
    }
  }

  return lines.slice(startIdx).join('\n').trim();
}

/**
 * Dry-run plan analysis of a Notion export ZIP.
 *
 * @param {Buffer} zipBuffer - Raw bytes of uploaded zip file
 * @returns {Promise<NotionImportPlan>}
 */
export async function planNotionImport(zipBuffer) {
  const entries = unpackZip(zipBuffer);

  const pages = [];
  const databases = [];
  const attachments = [];
  /** @type {string[]} */
  const warnings = [];

  // Index entries by decoded path
  const pathMap = new Map();
  for (const entry of entries) {
    if (!entry.isDir) {
      pathMap.set(decodeSafe(entry.path), entry);
    }
  }

  // Identify databases: folders containing a .csv file
  const csvEntries = entries.filter(
    (e) => !e.isDir && e.path.toLowerCase().endsWith('.csv')
  );
  const dbDirSet = new Set();

  for (const csvEntry of csvEntries) {
    const csvPath = decodeSafe(csvEntry.path);
    const dir = path.dirname(csvPath);
    const fileName = path.basename(csvPath, '.csv');
    const title = stripNotionId(fileName);
    const notionId = extractNotionId(fileName) || extractNotionId(dir);

    dbDirSet.add(dir);
    // In Notion exports, the folder containing row markdown files often shares
    // the same name as the CSV file (without .csv).
    const correspondingDir = dir === '.' ? fileName : `${dir}/${fileName}`;
    dbDirSet.add(correspondingDir);

    // Parse CSV
    const csvText = csvEntry.data.toString('utf8');
    const [header = [], ...rows] = parseCsv(csvText);
    const colNames = header.map((c) => c.trim()).filter(Boolean);

    let titleColIndex = colNames.findIndex((c) =>
      ['name', 'title', '名稱', '標題'].includes(c.toLowerCase())
    );
    if (titleColIndex < 0) titleColIndex = 0;

    /** @type {NotionProperty[]} */
    const properties = [];
    colNames.forEach((name, at) => {
      if (at === titleColIndex) return;
      const values = rows.map((r) => r[at] ?? '');
      properties.push({
        name,
        type: inferPropertyType(values),
      });
    });

    databases.push({
      notionId,
      title,
      csvPath,
      rowsCount: rows.length,
      properties,
    });
  }

  // Identify regular pages and attachments
  for (const entry of entries) {
    if (entry.isDir) continue;
    const entryPath = decodeSafe(entry.path);
    const ext = path.extname(entryPath).toLowerCase();

    // Skip CSV files (already handled as databases)
    if (ext === '.csv') continue;

    // Check if it's an attachment
    if (ATTACHMENT_EXTENSIONS.has(ext)) {
      attachments.push({
        path: entryPath,
        name: path.basename(entryPath),
        size: entry.size,
        kind: attachmentKind(ext),
      });
      continue;
    }

    // Markdown files
    if (ext === '.md' || ext === '.markdown' || ext === '.mdx') {
      const fileName = path.basename(entryPath, ext);
      const title = stripNotionId(fileName);
      const notionId = extractNotionId(fileName);
      const dir = path.dirname(entryPath);
      const parentNotionId = extractNotionId(dir);

      // Check if it's inside a database folder
      const isDbRow = Array.from(dbDirSet).some(
        (dbDir) =>
          dbDir !== '.' && (entryPath.startsWith(`${dbDir}/`) || dir === dbDir)
      );

      pages.push({
        notionId,
        parentNotionId,
        title: title || '未命名',
        path: entryPath,
        size: entry.size,
        isDatabaseRow: isDbRow,
      });
    }
  }

  return {
    valid: true,
    summary: {
      totalPages: pages.filter((p) => !p.isDatabaseRow).length,
      totalDatabases: databases.length,
      totalDatabaseRows: databases.reduce((sum, d) => sum + d.rowsCount, 0),
      totalAttachments: attachments.length,
    },
    databases,
    pages: pages.filter((p) => !p.isDatabaseRow),
    attachments,
    warnings,
  };
}

/**
 * Rewrites internal Notion links and image references in Markdown.
 *
 * @param {string} markdown - Original Markdown content
 * @param {Map<string, string>} notionIdToPageId - Notion ID -> CMS Page UUID
 * @param {Map<string, string>} assetPathMap - Original asset relative path -> CMS asset URL
 * @returns {string} Rewritten Markdown
 */
export function rewriteNotionMarkdown(
  markdown,
  notionIdToPageId,
  assetPathMap
) {
  if (!markdown) return '';

  // Rewrite images: ![alt](path/to/image.png)
  let result = markdown.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (match, alt, target) => {
      const decoded = decodeSafe(target.trim());
      for (const [rawAssetPath, cmsUrl] of assetPathMap.entries()) {
        if (
          decoded === rawAssetPath ||
          decoded.endsWith(`/${rawAssetPath}`) ||
          rawAssetPath.endsWith(`/${decoded}`)
        ) {
          return `![${alt}](${cmsUrl})`;
        }
      }
      return match;
    }
  );

  // Rewrite page links: [Link text](relative/path/Page%20Title%203a2c58f0b7df4b9e9b048d08cb504780.md)
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, text, target) => {
    // If it's already an external link, anchor, or special protocol, keep it
    if (/^(https?:\/\/|mailto:|tel:|#|page:)/i.test(target.trim())) {
      return match;
    }

    const decoded = decodeSafe(target.trim());
    const targetNotionId = extractNotionId(decoded);

    if (targetNotionId && notionIdToPageId.has(targetNotionId)) {
      const cmsId = notionIdToPageId.get(targetNotionId);
      return `[${text}](page:${cmsId})`;
    }

    return match;
  });

  return result;
}

/**
 * Applies the Notion export ZIP import into the target workspace.
 *
 * @param {ContentStore} store - ContentStore instance for the workspace
 * @param {unknown} _databasesService - Databases service instance (unused)
 * @param {Buffer} zipBuffer - Raw bytes of zip archive
 * @param {object} [options] - Import options
 * @param {string} [options.targetDirectory] - Base directory for writing attachments
 * @param {string} [options.workspaceId] - Workspace the imported pages join
 * @returns {Promise<NotionImportResult>}
 */
export async function applyNotionImport(
  store,
  _databasesService,
  zipBuffer,
  options = {}
) {
  const entries = unpackZip(zipBuffer);
  const entryMap = new Map();
  for (const entry of entries) {
    if (!entry.isDir) {
      entryMap.set(decodeSafe(entry.path), entry);
    }
  }

  const plan = await planNotionImport(zipBuffer);

  // Maps Notion ID -> CMS Page UUID
  const notionIdToPageId = new Map();
  // Maps Notion asset relative path -> CMS asset URL
  const assetPathMap = new Map();

  // 1. Process attachments
  const importedAttachments = [];
  const targetDir = options.targetDirectory || (await store.read('/')).path;
  const workspaceId = options.workspaceId || 'blog';

  for (const att of plan.attachments) {
    const entry = entryMap.get(att.path);
    if (!entry) continue;

    const ext = path.extname(att.name).toLowerCase();
    const cleanBase =
      stripNotionId(path.basename(att.name, ext)) || 'attachment';
    const cleanName = `${cleanBase}${ext}`;

    try {
      const savedFileName = await writeAttachment(
        targetDir,
        path.join(targetDir, '_notion'),
        cleanName,
        entry.data,
        { deduplicate: true }
      );
      const cmsUrl = `/blog/_notion/${savedFileName}`;
      assetPathMap.set(att.path, cmsUrl);
      assetPathMap.set(att.name, cmsUrl);
      importedAttachments.push({
        original: att.path,
        cmsUrl,
      });
    } catch {
      // If writing to disk fails or directory not writable, record fallback
      assetPathMap.set(att.path, att.path);
    }
  }

  // Pre-generate CMS IDs for all standard pages and databases to allow bi-directional linking
  for (const page of plan.pages) {
    const cmsId = randomUUID();
    if (page.notionId) {
      notionIdToPageId.set(page.notionId, cmsId);
    }
    page.cmsId = cmsId;
  }

  for (const db of plan.databases) {
    const cmsDbId = randomUUID();
    if (db.notionId) {
      notionIdToPageId.set(db.notionId, cmsDbId);
    }
    db.cmsId = cmsDbId;
  }

  const createdPages = [];

  // 2. Create Databases and their rows
  for (const db of plan.databases) {
    const csvEntry = entryMap.get(db.csvPath);
    if (!csvEntry) continue;

    const [header = [], ...rows] = parseCsv(csvEntry.data.toString('utf8'));
    const colNames = header.map((c) => c.trim()).filter(Boolean);

    let titleColIndex = colNames.findIndex((c) =>
      ['name', 'title', '名稱', '標題'].includes(c.toLowerCase())
    );
    if (titleColIndex < 0) titleColIndex = 0;

    /** @type {Array<{ at: number, property: NotionProperty }>} */
    const columns = [];
    colNames.forEach((name, at) => {
      if (at === titleColIndex) return;
      const propDef = db.properties.find((p) => p.name === name);
      if (propDef) {
        columns.push({ at, property: propDef });
      }
    });

    // Create database parent page
    const dbPagePayload = {
      id: db.cmsId,
      createId: db.cmsId,
      frontmatter: {
        title: db.title,
        workspaceId,
        date: localDay(),
        published: false, // ALWAYS private
        database: {
          properties: db.properties,
          views: [
            {
              name: '全部',
              type: 'table',
              properties: db.properties.map((p) => p.name),
            },
          ],
        },
      },
      markdown: '',
    };

    const createdDbPage = await store.save(dbPagePayload);
    createdPages.push(createdDbPage);

    // Look for row markdown files inside database directory
    const dbDir = path.dirname(db.csvPath);
    const dbFolder = path.basename(db.csvPath, '.csv');
    /** @type {NotePayload[]} */
    const rowPayloads = [];

    rows.forEach((rowRecord, rowIdx) => {
      const rawTitle = unguard((rowRecord[titleColIndex] ?? '').trim());
      const title = rawTitle || `未命名 ${rowIdx + 1}`;

      /** @type {Record<string, unknown>} */
      const properties = {};
      for (const { at, property } of columns) {
        const val = coercePropertyValue(property.type, rowRecord[at] ?? '');
        if (val !== null && val !== false) {
          properties[property.name] = val;
        }
      }

      // Check if there's a matching row markdown file
      let rowMarkdown = '';
      for (const [p, entry] of entryMap.entries()) {
        const isInDbFolder =
          (dbDir !== '.' && p.startsWith(`${dbDir}/`)) ||
          p.startsWith(`${dbFolder}/`) ||
          (p.includes('/') && path.dirname(p).includes(db.title));
        if (isInDbFolder && p.endsWith('.md')) {
          const entryFileName = path.basename(p, '.md');
          if (
            stripNotionId(entryFileName) === title ||
            entryFileName.includes(title)
          ) {
            rowMarkdown = cleanNotionRowMarkdown(entry.data.toString('utf8'));
            break;
          }
        }
      }

      // Rewrite links and images in row markdown
      const cleanedRowMd = rewriteNotionMarkdown(
        rowMarkdown,
        notionIdToPageId,
        assetPathMap
      );

      const rowId = randomUUID();
      rowPayloads.push({
        id: rowId,
        createId: rowId,
        frontmatter: {
          title,
          workspaceId,
          date: localDay(),
          published: false, // ALWAYS private
          parentId: createdDbPage.id,
          properties,
        },
        markdown: cleanedRowMd ? `${cleanedRowMd}\n` : '',
      });
    });

    if (rowPayloads.length > 0) {
      const createdRows = await store.createMany(rowPayloads);
      createdPages.push(...createdRows);
    }
  }

  // 3. Create regular pages with hierarchy
  const pagePayloads = [];

  for (const page of plan.pages) {
    const entry = entryMap.get(page.path);
    const rawMarkdown = entry ? entry.data.toString('utf8') : '';
    const rewrittenMarkdown = rewriteNotionMarkdown(
      rawMarkdown,
      notionIdToPageId,
      assetPathMap
    );

    const parentId = page.parentNotionId
      ? notionIdToPageId.get(page.parentNotionId) || null
      : null;

    pagePayloads.push({
      id: page.cmsId,
      createId: page.cmsId,
      frontmatter: {
        title: page.title,
        workspaceId,
        date: localDay(),
        published: false, // ALWAYS private
        ...(parentId ? { parentId } : {}),
      },
      markdown: rewrittenMarkdown ? `${rewrittenMarkdown}\n` : '',
    });
  }

  if (pagePayloads.length > 0) {
    const saved = await store.createMany(pagePayloads);
    createdPages.push(...saved);
  }

  return {
    success: true,
    createdPagesCount: createdPages.length,
    importedDatabasesCount: plan.databases.length,
    importedAttachmentsCount: importedAttachments.length,
    createdPages: createdPages.map((p) => ({
      id: p.id,
      title: p.frontmatter.title,
      path: p.path,
    })),
  };
}
