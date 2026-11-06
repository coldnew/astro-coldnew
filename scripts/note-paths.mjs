import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import matter from 'gray-matter';
import { ContentError } from './content-errors.mjs';

export function titleFileName(value) {
  let title = String(value)
    .normalize('NFC')
    .toLowerCase()
    .trim()
    // biome-ignore lint/suspicious/noControlCharactersInRegex: filesystem names must reject control bytes.
    .replace(/[\\/:*?"<>|#%\u0000-\u001f\u007f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[. -]+|[. -]+$/g, '');
  let short = '';
  for (const char of title) {
    if (Buffer.byteLength(short + char) > 180) break;
    short += char;
  }
  title = short;
  if (!title || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(title))
    title = `note-${title || 'untitled'}`;
  return title;
}
export const validWorkspaceId = (value) =>
  typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
export async function atomicNoteJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`
  );
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, {
      flag: 'wx',
    });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}
export async function pathRedirects(root) {
  try {
    const value = JSON.parse(
      await readFile(path.join(root, '.paths.json'), 'utf8')
    );
    if (
      value.version !== 1 ||
      !value.redirects ||
      Array.isArray(value.redirects) ||
      typeof value.redirects !== 'object'
    )
      throw Error('Invalid redirects');
    for (const [old, entry] of Object.entries(value.redirects)) {
      if (
        !old ||
        typeof entry.id !== 'string' ||
        typeof entry.target !== 'string' ||
        (!entry.target.endsWith('.mdx') && !entry.target.endsWith('.md'))
      )
        throw Error('Invalid redirects');
    }
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, redirects: {} };
    throw new ContentError('筆記路徑索引損壞，請從 Git 還原 .paths.json', 409);
  }
}
export function chooseTitlePath(workspaceId, title, extension, occupied, id) {
  if (!validWorkspaceId(workspaceId))
    throw new ContentError('Invalid workspace ID');
  const stem = titleFileName(title);
  for (let index = 1; index < 10000; index++) {
    const target = `${workspaceId}/${stem}${index === 1 ? '' : `-${index}`}${extension}`;
    const owner = occupied.get(
      target.normalize('NFC').toLocaleLowerCase('en-US')
    );
    if (owner === undefined || owner === id) return target;
  }
  throw new ContentError('同名筆記過多，請使用不同標題', 409);
}

/**
 * js-yaml 3 (bundled with gray-matter) writes emoji as "\\U0001F4D8". Put the
 * character back inside its double-quoted scalar so the file stays readable;
 * an escaped backslash before "U" is left alone.
 */
export function readableYaml(header) {
  // Backslash escapes exist only inside double-quoted scalars.
  return header.replace(/"(?:[^"\\\n]|\\.)*"/g, (quoted) =>
    quoted.replace(/\\(\\|U([0-9A-Fa-f]{8}))/g, (sequence, _, hex) =>
      hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : sequence
    )
  );
}
export function stringifyNote(markdown, metadata) {
  const escaped = matter.stringify('', metadata);
  const readable = readableYaml(escaped);
  // Use the readable form only when it means exactly the same data.
  const header = isDeepStrictEqual(matter(readable).data, matter(escaped).data)
    ? readable
    : escaped;
  const content = matter(header).content;
  return header.slice(0, header.length - content.length) + markdown;
}
