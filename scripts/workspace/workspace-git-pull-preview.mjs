// @ts-check
/** @import { GitCommand, GitCommandOptions, GitContext, GitFail, MatterWithEngines } from './workspace-git-types' */
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';

const RAW = { env: { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1' } };
const LIMIT = 16 * 1024 * 1024;
const NOTE_LIMIT = 512 * 1024;
const OID = '[a-f0-9]{40}(?:[a-f0-9]{24})?';
const FILE = new Set(['100644', '100755']);
const hash = (/** @type {string | Buffer} */ bytes) =>
  createHash('sha256').update(bytes).digest('hex');
const slash = (/** @type {string} */ value) => value.split(path.sep).join('/');
const fold = (/** @type {string} */ value) =>
  value.normalize('NFC').toLowerCase();

/**
 * @typedef {{ mode: string, oid: string }} TreeEntry
 * @typedef {{ action: string | undefined, path: string, original?: string, before: TreeEntry | null, after: TreeEntry | null }} PullChange
 */

/**
 * A bounded raw-tree review. Never checks out, filters, evaluates MDX or fetches.
 *
 * @param {{ command: GitCommand, fail: GitFail }} services
 */
export function createWorkspaceGitPullPreview({ command, fail }) {
  /**
   * @template {GitCommandOptions} O
   * @param {GitContext} ctx
   * @param {string[]} args
   * @param {O} [options]
   * @returns {Promise<O extends { bytes: true } ? Buffer : string>}
   */
  const run = (ctx, args, options = /** @type {O} */ ({})) =>
    // The overload follows `options.bytes`, which TypeScript cannot see
    // through the spread of a generic object.
    /** @type {Promise<any>} */ (
      command(ctx.root, args, false, { ...RAW, ...options })
    );
  /** @param {unknown} value */
  function safe(value) {
    if (
      typeof value !== 'string' ||
      !value ||
      value.includes('\\') ||
      path.posix.isAbsolute(value) ||
      [...value].some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      ) ||
      value.split('/').length > 64 ||
      value.split('/').some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          Buffer.byteLength(part) > 255 ||
          part
            .replace(/[. ]+$/, '')
            .split(':')[0]
            .toLowerCase() === '.git' ||
          /^git~\d+$/i.test(part)
      )
    )
      throw fail('候選版本含有無法安全核對的路徑。');
    return value;
  }
  /** @param {string} file */
  async function info(file) {
    try {
      return await lstat(file);
    } catch (error) {
      if (
        ['ENOENT', 'ENOTDIR'].includes(
          /** @type {string} */ (
            /** @type {NodeJS.ErrnoException} */ (error).code
          )
        )
      )
        return null;
      throw fail('本機路徑無法安全核對，未準備拉取。');
    }
  }
  /**
   * @param {GitContext} ctx
   * @param {string} id
   */
  async function tree(ctx, id) {
    const raw = await run(ctx, ['ls-tree', '-r', '-z', '--full-tree', id], {
      utf8Fatal: true,
      maxOutputBytes: LIMIT,
    });
    /** @type {Map<string, TreeEntry>} */
    const result = new Map(),
      /** @type {Map<string, string>} */
      folded = new Map(),
      /** @type {Set<string>} */
      directories = new Set();
    for (const row of raw.split('\0').filter(Boolean)) {
      const match = new RegExp(
        `^(\\d{6}) (blob|commit) (${OID})\\t([\\s\\S]+)$`
      ).exec(row);
      if (!match) throw fail('候選 Git tree 格式無法核對。');
      const value = safe(match[4]);
      if (result.has(value) || directories.has(value))
        throw fail('候選 tree 含有重複或互相阻擋的檔案路徑。');
      const parts = value.split('/');
      for (let i = 1; i <= parts.length; i++) {
        const prefix = parts.slice(0, i).join('/');
        if (folded.has(fold(prefix)) && folded.get(fold(prefix)) !== prefix)
          throw fail('候選路徑有大小寫或 Unicode 正規化碰撞，未準備拉取。');
        folded.set(fold(prefix), prefix);
        if (i < parts.length) {
          if (result.has(prefix)) throw fail('候選檔案會阻擋另一個候選目錄。');
          directories.add(prefix);
        }
      }
      result.set(value, { mode: match[1], oid: match[3] });
      if (result.size > 50000) throw fail('候選檔案數量超過完整預覽上限。');
    }
    return result;
  }
  /** @param {string} raw */
  function changes(raw) {
    const fields = raw.split('\0'),
      /** @type {PullChange[]} */
      result = [];
    for (let at = 0; at < fields.length && fields[at]; ) {
      const match = new RegExp(
        `^:(\\d{6}) (\\d{6}) (${OID}) (${OID}) ([AMDRT])\\d*$`
      ).exec(fields[at++]);
      if (!match) throw fail('Git 變更格式無法核對，未提供部分清單。');
      const original = safe(fields[at++]);
      const target = match[5] === 'R' ? safe(fields[at++]) : original;
      result.push({
        action: /** @type {Record<string, string>} */ ({
          A: 'add',
          M: 'modify',
          D: 'delete',
          R: 'rename',
          T: 'type',
        })[match[5]],
        path: target,
        ...(target !== original ? { original } : {}),
        before:
          match[1] === '000000' ? null : { mode: match[1], oid: match[3] },
        after: match[2] === '000000' ? null : { mode: match[2], oid: match[4] },
      });
      if (result.length > 1000)
        throw fail('變更數量超過完整預覽上限，未省略部分檔案。');
    }
    return result;
  }
  /**
   * @param {Buffer} bytes
   * @param {string} value
   */
  function note(bytes, value) {
    let raw;
    try {
      raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw fail(`筆記不是有效 UTF-8：${value}`);
    }
    if (raw.includes('\0')) throw fail(`筆記含二進位資料：${value}`);
    const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
    /** @type {Record<string, any>} */
    let data = {};
    if (header) {
      try {
        data = /** @type {MatterWithEngines} */ (matter).engines.yaml.parse(
          header[1]
        );
      } catch {
        throw fail(`筆記 YAML 無法核對：${value}`);
      }
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw fail(`筆記屬性不是 YAML 物件：${value}`);
    } else if (raw.startsWith('---'))
      throw fail(`筆記 frontmatter 無法安全辨識，未執行其他語言：${value}`);
    if (
      data.id !== undefined &&
      (typeof data.id !== 'string' ||
        !data.id.trim() ||
        data.id.length > 200 ||
        /[\r\n\0]/.test(data.id))
    )
      throw fail(`筆記 ID 無法核對：${value}`);
    if (
      data.workspaceId !== undefined &&
      (typeof data.workspaceId !== 'string' ||
        !/^[a-z0-9-]{1,80}$/.test(data.workspaceId))
    )
      throw fail(`筆記工作區無法核對：${value}`);
    return {
      id: data.id ?? null,
      legacy: data.id === undefined,
      workspaceId: data.workspaceId ?? null,
      title: typeof data.title === 'string' ? data.title.slice(0, 240) : null,
      sourceHash: hash(bytes),
    };
  }
  /**
   * @param {GitContext} ctx
   * @param {string[]} ids
   * @returns {Promise<Map<string, Buffer>>}
   */
  async function blobs(ctx, ids) {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return new Map();
    if (wanted.length > 10000) throw fail('筆記數量超過完整身分核對上限。');
    const input = `${wanted.join('\n')}\n`;
    const sizes = (
      await run(ctx, ['cat-file', '--batch-check'], {
        input,
        maxOutputBytes: LIMIT,
      })
    )
      .trimEnd()
      .split('\n');
    let total = 0;
    if (sizes.length !== wanted.length) throw fail('Git 筆記物件清單不完整。');
    for (const [i, row] of sizes.entries()) {
      const match = new RegExp(`^(${OID}) blob (\\d+)$`).exec(row);
      if (!match || match[1] !== wanted[i] || Number(match[2]) > NOTE_LIMIT)
        throw fail('筆記物件無法核對或超過單篇 512 KiB 上限。');
      total += Number(match[2]) + 160;
    }
    if (total > LIMIT) throw fail('筆記資料超過本次完整核對 16 MiB 上限。');
    const buffer = await run(ctx, ['cat-file', '--batch'], {
      input,
      bytes: true,
      maxOutputBytes: LIMIT,
    });
    const result = new Map();
    let at = 0;
    for (const id of wanted) {
      const end = buffer.indexOf(10, at);
      const match = new RegExp(`^(${OID}) blob (\\d+)$`).exec(
        buffer.subarray(at, end).toString('ascii')
      );
      if (end < at || !match || match[1] !== id)
        throw fail('Git 筆記批次回應無法核對。');
      const size = Number(match[2]);
      at = end + 1;
      if (
        size > NOTE_LIMIT ||
        at + size >= buffer.length ||
        buffer[at + size] !== 10
      )
        throw fail('Git 筆記批次資料不完整。');
      result.set(id, buffer.subarray(at, at + size));
      at += size + 1;
    }
    if (at !== buffer.length) throw fail('Git 筆記批次回應包含額外資料。');
    return result;
  }
  /**
   * @param {GitContext} ctx
   * @param {string} value
   */
  async function diskNote(ctx, value) {
    const full = path.join(ctx.root, value);
    if ((await info(full))?.nlink !== 1)
      throw fail('本機 ignored 筆記不是獨立一般檔案。');
    const handle = await open(
      full,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const before = await handle.stat();
      if (!before.isFile() || before.size > NOTE_LIMIT || before.nlink !== 1)
        throw fail('本機 ignored 筆記無法安全核對。');
      const bytes = Buffer.alloc(before.size + 1);
      let length = 0;
      while (length < bytes.length) {
        const read = await handle.read(
          bytes,
          length,
          bytes.length - length,
          length
        );
        if (!read.bytesRead) break;
        length += read.bytesRead;
      }
      const after = await handle.stat();
      if (
        length !== before.size ||
        before.ctimeMs !== after.ctimeMs ||
        before.mtimeMs !== after.mtimeMs
      )
        throw fail('本機 ignored 筆記在核對中改變。');
      return note(bytes.subarray(0, length), value);
    } finally {
      await handle.close();
    }
  }
  /**
   * @param {GitContext} ctx
   * @param {{ head: string, tracking: string }} snapshot
   */
  return async function pullPreview(ctx, snapshot) {
    const { head, tracking } = snapshot;
    const grafts = (
      await run(ctx, ['rev-parse', '--git-path', 'info/grafts'])
    ).trim();
    if (await info(path.resolve(ctx.root, grafts)))
      throw fail('Git 使用舊 grafts，無法證明原始快轉關係。');
    if (
      (await command(
        ctx.root,
        [
          '-c',
          'core.commitGraph=false',
          'merge-base',
          '--is-ancestor',
          head,
          tracking,
        ],
        true,
        RAW
      )) === null
    )
      throw fail('候選版本不是原始 fast-forward，未準備拉取。');
    const flags = await run(ctx, ['ls-files', '-v', '-z'], {
      maxOutputBytes: LIMIT,
    });
    if (
      flags
        .split('\0')
        .some((row) => row && (row[0] === 'S' || /[a-z]/.test(row[0])))
    )
      throw fail(
        'index 含 skip-worktree／assume-unchanged，無法保護被隱藏的本機內容。'
      );
    const before = await tree(ctx, head),
      after = await tree(ctx, tracking);
    const list = changes(
      await run(
        ctx,
        [
          'diff',
          '--raw',
          '-z',
          '--no-abbrev',
          '--no-ext-diff',
          '--no-textconv',
          '--no-color',
          '--find-renames=50%',
          head,
          tracking,
          '--',
        ],
        { utf8Fatal: true, maxOutputBytes: LIMIT }
      )
    );
    const workspace = slash(path.relative(ctx.root, ctx.roots[0].directory));
    const pages = workspace ? `${workspace}/pages/` : 'pages/';
    const isNote = (/** @type {string} */ value) =>
      fold(value).startsWith(fold(pages)) &&
      /\.mdx?$/.test(value) &&
      !value
        .split('/')
        .slice(pages.split('/').length - 1)
        .some((part) => part.startsWith('.'));
    const reserved = (/** @type {string} */ value) => {
      const relative = workspace
        ? fold(value).startsWith(`${fold(workspace)}/`)
          ? value.split('/').slice(workspace.split('/').length).join('/')
          : null
        : value;
      const local = relative === null ? null : fold(relative);
      return (
        local !== null &&
        (/^(?:history|saves|operations|data)\//.test(local) ||
          local
            .split('/')
            .some(
              (part) =>
                /^\.workspace-(?:writer\.sqlite|transition\.json)(?:$|[-.])/.test(
                  part
                ) || /^\.\.(?:workspace-transition\.json)\./.test(part)
            ) ||
          /^pages\/(?:\.move\.json|\.layout\.json)$/.test(local))
      );
    };
    const protectedRoots = ctx.roots.flatMap(({ directory }) => {
      const rel = slash(path.relative(ctx.root, directory));
      return [
        rel,
        ...(directory === ctx.roots[0].directory ? [pages.slice(0, -1)] : []),
      ].filter(Boolean);
    });
    for (const change of list) {
      for (const value of /** @type {string[]} */ (
        [change.path, change.original].filter(Boolean)
      )) {
        if (
          reserved(value) ||
          protectedRoots.some(
            (root) =>
              fold(root) === fold(value) ||
              fold(root).startsWith(`${fold(value)}/`)
          )
        )
          throw fail(`候選變更會影響保留的工作區／runtime 路徑：${value}`);
      }
      if (
        [change.before, change.after].some(
          (entry) => entry && !FILE.has(entry.mode)
        )
      )
        throw fail('候選變更包含 symlink／submodule 或特殊檔案，未準備拉取。');
    }
    const oldFolded = new Map(
      [...before.keys()].map((value) => [fold(value), value])
    );
    const removed = (/** @type {string} */ value) =>
      before.has(value) && !after.has(value);
    let visited = 0;
    /** @param {string} value */
    async function directoryClear(value) {
      for (const entry of await readdir(path.join(ctx.root, value))) {
        const child = `${value}/${entry}`,
          stat = await info(path.join(ctx.root, child));
        if (++visited > 50000) throw fail('本機目錄核對超過上限。');
        if (stat?.isDirectory()) await directoryClear(child);
        else if (!stat?.isFile() || stat.nlink !== 1 || !removed(child))
          throw fail(`候選檔案會覆蓋本機內容（包含 ignored）：${child}`);
      }
    }
    /**
     * @param {string} value
     * @param {boolean} destination
     */
    async function diskPath(value, destination) {
      const parts = value.split('/');
      let current = '';
      for (let i = 0; i < parts.length; i++) {
        current += `${current ? '/' : ''}${parts[i]}`;
        const stat = await info(path.join(ctx.root, current));
        if (!stat) return;
        if (
          stat.isSymbolicLink() ||
          (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))
        )
          throw fail(`本機路徑不是獨立一般檔案：${current}`);
        if (i < parts.length - 1) {
          if (stat.isDirectory()) continue;
          if (removed(current)) return;
          throw fail(`候選路徑被本機檔案阻擋：${current}`);
        }
        if (!destination || before.has(value)) return;
        if (stat.isDirectory()) {
          await directoryClear(value);
          return;
        }
        const old = oldFolded.get(fold(value));
        const original =
          old && removed(old) ? await info(path.join(ctx.root, old)) : null;
        if (!original || original.ino !== stat.ino || original.dev !== stat.dev)
          throw fail(`候選檔案會覆蓋本機內容（包含 ignored）：${value}`);
      }
    }
    for (const change of list) {
      if (change.before) await diskPath(change.original ?? change.path, false);
      if (change.after) await diskPath(change.path, true);
    }
    const ids = [...after.entries()]
      .filter(([value]) => isNote(value))
      .map(([, entry]) => entry.oid);
    for (const change of list)
      if (change.before && isNote(change.original ?? change.path))
        ids.push(change.before.oid);
    const contents = await blobs(ctx, ids),
      /** @type {Map<string, string>} */
      seen = new Map(),
      /** @type {Map<string, ReturnType<typeof note>>} */
      metadata = new Map();
    for (const [value, entry] of after)
      if (isNote(value)) {
        if (!FILE.has(entry.mode)) throw fail('筆記來源包含非一般檔案。');
        // `blobs` returned every requested oid or threw.
        const data = note(
          /** @type {Buffer} */ (contents.get(entry.oid)),
          value
        );
        metadata.set(value, data);
        if (data.id && seen.has(data.id))
          throw fail(`候選版本包含重複筆記 ID：${seen.get(data.id)}／${value}`);
        if (data.id) seen.set(data.id, value);
      }
    const ignored = (
      await run(
        ctx,
        [
          'ls-files',
          '--others',
          '--ignored',
          '--exclude-standard',
          '-z',
          '--',
          pages,
        ],
        { utf8Fatal: true, maxOutputBytes: LIMIT }
      )
    )
      .split('\0')
      .filter((value) => value && isNote(safe(value)));
    /** @type {[string, string][]} */
    const witnesses = [];
    let ignoredSize = 0;
    for (const value of ignored) {
      await diskPath(value, false);
      const data = await diskNote(ctx, value);
      const current = await info(path.join(ctx.root, value));
      if (!current) throw fail('本機 ignored 筆記在核對中移動或刪除。');
      ignoredSize += current.size;
      if (ignored.length > 5000 || ignoredSize > LIMIT)
        throw fail('本機 ignored 筆記超過完整核對上限。');
      if (data.id && seen.has(data.id))
        throw fail(
          `候選筆記 ID 與本機 ignored 筆記衝突：${seen.get(data.id)}／${value}`
        );
      if (data.id) seen.set(data.id, value);
      witnesses.push([value, data.sourceHash]);
    }
    return {
      version: 1,
      from: head,
      to: tracking,
      fromTree: (await run(ctx, ['rev-parse', `${head}^{tree}`])).trim(),
      toTree: (await run(ctx, ['rev-parse', `${tracking}^{tree}`])).trim(),
      changes: list.map((change) => ({
        ...change,
        ...(change.before && isNote(change.original ?? change.path)
          ? {
              beforeNote: note(
                /** @type {Buffer} */ (contents.get(change.before.oid)),
                change.original ?? change.path
              ),
            }
          : {}),
        ...(metadata.has(change.path)
          ? { afterNote: metadata.get(change.path) }
          : {}),
      })),
      ignoredNotesHash: hash(JSON.stringify(witnesses)),
    };
  };
}
