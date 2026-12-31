// @ts-check
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ContentError } from '../content/content-errors.mjs';
import { atomicJson } from '../publish/publication-store.mjs';
import { publicationDir, workspaceDir } from './workspace-paths.mjs';

/** @import { Dirent, Stats } from 'node:fs' */

/**
 * One file the backup copies, as listed in backup.json.
 * @typedef {{ path: string, size: number, sha256: string, modifiedAt: string }} BackupFile
 * @typedef {{
 *   format: string,
 *   version: number,
 *   policy: string,
 *   consistency: string,
 *   createdAt: string,
 *   files: BackupFile[],
 *   directories: string[],
 * }} BackupManifest
 */

const FORMAT = 'notes-workspace-backup';
const WORKSPACE_DIRECTORIES = new Set([
  'pages',
  'chats',
  'history',
  'finance',
  'companion',
  'operations',
  'backups',
  // The publication directory now defaults to workspace/publications/blog.
  'publications',
]);
const PUBLICATION_DIRECTORIES = new Set(['snapshots', 'assets']);
const POLICY = 'offline-sources-v1';
/** @param {string} value */
const digest = (value) => createHash('sha256').update(value).digest('hex');
/**
 * @param {string} code
 * @param {string} message
 * @param {unknown} [cause]
 */
function error(code, message, cause) {
  const result = new ContentError(message, 409);
  result.code = code;
  if (cause) result.cause = cause;
  return result;
}
/** @param {string} value */
const folded = (value) => value.normalize('NFC').toLocaleLowerCase('en-US');
/**
 * @param {unknown} value
 * @returns {string}
 */
function relative(value) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.includes('\\') ||
    [...value].some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
    ) ||
    value.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw error('BACKUP_INVALID', '備份含無效或越界路徑');
  return value;
}
/** @param {string} value */
function excluded(value) {
  const parts = value.split('/');
  // split always returns at least one part.
  const name = /** @type {string} */ (parts.at(-1));
  return (
    parts.includes('.git') ||
    name === '.DS_Store' ||
    name === 'server-settings.json' ||
    name === 'market-settings.json' ||
    // Password hash, passkeys and sessions: secrets, never in a backup.
    value === 'workspace/auth.json' ||
    // Rebuildable caches and the error log.
    value === 'workspace/card-cache.json' ||
    value === 'workspace/logs' ||
    value.startsWith('workspace/logs/') ||
    // Runtime record of which commit the notes server ran (SRV01).
    value === 'workspace/.server-version.json' ||
    /^\.env(?:\.|$)/.test(name) ||
    (name.startsWith('.') && name.endsWith('.tmp')) ||
    /^\.(?:publication|workspace)-writer\.sqlite(?:-|$)/.test(name) ||
    (value.startsWith('workspace/chats/') &&
      /^[a-f0-9-]{36}\.mdx\.[a-f0-9-]{36}\.tmp$/.test(name)) ||
    value === 'workspace/data' ||
    value.startsWith('workspace/data/')
  );
}
/**
 * @param {string} value
 * @param {boolean} [directory]
 */
function covered(value, directory = false) {
  relative(value);
  if (excluded(value)) return false;
  const [space, first, ...rest] = value.split('/');
  if (space === 'workspace')
    return (
      (WORKSPACE_DIRECTORIES.has(first) && (directory || rest.length > 0)) ||
      (!directory &&
        ['workspaces.json', 'backup-settings.json', '.gitignore'].includes(
          first
        ) &&
        rest.length === 0)
    );
  if (space === 'publications')
    return (
      (PUBLICATION_DIRECTORIES.has(first) && (directory || rest.length > 0)) ||
      (!directory && first === 'manifest.json' && rest.length === 0)
    );
  return false;
}
/**
 * Shared source classification for the Git panel; this does not scan or write files.
 *
 * @param {string} space
 * @param {string} relativePath
 */
export function isWorkspaceSourcePath(space, relativePath) {
  if (!['workspace', 'publications'].includes(space)) return false;
  try {
    return covered(`${space}/${relativePath}`);
  } catch {
    return false;
  }
}
/**
 * @param {string} file
 * @returns {Promise<Stats | null>}
 */
async function optionalInfo(file) {
  try {
    return await lstat(file);
  } catch (cause) {
    if (/** @type {NodeJS.ErrnoException} */ (cause).code === 'ENOENT')
      return null;
    throw cause;
  }
}
/** @param {string} file */
async function regular(file) {
  const info = await lstat(file);
  if (
    (await realpath(file)) !== file ||
    !info.isFile() ||
    info.isSymbolicLink()
  )
    throw error('BACKUP_UNSAFE_FILE', `不是可安全備份的一般檔案：${file}`);
  return info;
}
/** @param {string} file */
async function fileHash(file) {
  const before = await regular(file);
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const actual = await handle.stat();
    if (actual.ino !== before.ino || actual.dev !== before.dev)
      throw error(
        'BACKUP_SOURCE_CHANGED',
        '檔案在讀取前已更換；請停止所有 writer 再備份'
      );
    const hash = createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false }))
      hash.update(chunk);
    const after = await handle.stat();
    if (
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      before.ctimeMs !== after.ctimeMs
    )
      throw error(
        'BACKUP_SOURCE_CHANGED',
        '檔案在讀取中變更；請停止所有 writer 再備份'
      );
    return {
      size: after.size,
      sha256: hash.digest('hex'),
      modifiedAt: after.mtime.toISOString(),
    };
  } finally {
    await handle.close();
  }
}
/**
 * @param {string} root
 * @param {(key: string, entry: Dirent) => Promise<boolean>} visit
 * @param {string} [prefix]
 * @returns {Promise<void>}
 */
async function walk(root, visit, prefix = '') {
  for (const entry of (
    await readdir(path.join(root, prefix), { withFileTypes: true })
  ).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (await visit(key, entry)) await walk(root, visit, key);
  }
}
/**
 * @param {string} workspace
 * @param {string} publications
 */
async function sourceInventory(workspace, publications) {
  const files = /** @type {BackupFile[]} */ ([]),
    directories = /** @type {string[]} */ ([]);
  /** @type {Record<string, string>} */
  const roots = { workspace: await realpath(workspace) };
  const pages = await optionalInfo(path.join(roots.workspace, 'pages'));
  if (!pages?.isDirectory() || pages.isSymbolicLink())
    throw error('BACKUP_SOURCE_INVALID', '工作區必須包含一般 pages 目錄');
  if (
    (await optionalInfo(publications)) &&
    !inside(roots.workspace, await realpath(publications))
  )
    roots.publications = await realpath(publications);
  for (const [namespace, root] of Object.entries(roots)) {
    await walk(root, async (key, entry) => {
      const value = `${namespace}/${key}`;
      if (excluded(value)) return false;
      if (!covered(value, entry.isDirectory()))
        throw error(
          'BACKUP_UNKNOWN_SOURCE',
          `尚未分類的來源，未建立完整備份：${value}`
        );
      if (entry.isSymbolicLink())
        throw error('BACKUP_UNSAFE_FILE', `備份不接受 symlink：${value}`);
      if (entry.isDirectory()) {
        directories.push(value);
        return true;
      }
      if (!entry.isFile())
        throw error('BACKUP_UNSAFE_FILE', `備份不接受特殊檔案：${value}`);
      files.push({ path: value, ...(await fileHash(path.join(root, key))) });
      return false;
    });
  }
  files.sort((a, b) => a.path.localeCompare(b.path, 'en'));
  directories.sort();
  validatePaths(files, directories);
  return {
    roots,
    locations: {
      workspace: roots.workspace,
      publications: await configuredPath(publications),
    },
    files,
    directories,
  };
}
/**
 * @param {unknown} files
 * @param {unknown} directories
 */
function validatePaths(files, directories) {
  if (!Array.isArray(files) || !Array.isArray(directories))
    throw error('BACKUP_INVALID', '備份清冊格式不支援');
  if (!directories.includes('workspace/pages'))
    throw error('BACKUP_INVALID', '備份缺少必要的 pages 目錄');
  const names = new Set();
  for (const [directory, items] of /** @type {Array<[boolean, any[]]>} */ ([
    [true, directories],
    [false, files],
  ])) {
    for (const item of items) {
      const key = directory ? item : item?.path;
      if (!covered(key, directory) || names.has(folded(key)))
        throw error('BACKUP_INVALID', '備份含不支援、敏感或重複路徑');
      names.add(folded(key));
      if (
        !directory &&
        (!Number.isSafeInteger(item.size) ||
          item.size < 0 ||
          !/^[a-f0-9]{64}$/.test(item.sha256) ||
          typeof item.modifiedAt !== 'string' ||
          !Number.isFinite(Date.parse(item.modifiedAt)) ||
          new Date(item.modifiedAt).toISOString() !== item.modifiedAt)
      )
        throw error('BACKUP_INVALID', '備份檔案大小或雜湊無效');
    }
  }
  const dirs = new Set([
    'workspace',
    'publications',
    ...directories.map(folded),
  ]);
  for (const key of [...directories, ...files.map((file) => file.path)]) {
    if (!dirs.has(folded(path.posix.dirname(key))))
      throw error('BACKUP_INVALID', '備份缺少父目錄或路徑互相衝突');
  }
}
/** @param {string} value */
async function configuredPath(value) {
  let current = path.resolve(value);
  const tail = [];
  while (!(await optionalInfo(current))) {
    tail.unshift(path.basename(current));
    const parent = path.dirname(current);
    if (parent === current)
      throw error('BACKUP_SOURCE_INVALID', '來源路徑無法解析');
    current = parent;
  }
  return path.join(await realpath(current), ...tail);
}
/**
 * Whether `child` is `parent` or inside it.
 * @param {string} parent
 * @param {string} child
 */
function inside(parent, child) {
  const value = path.relative(folded(parent), folded(child));
  return !value.startsWith('..') && !path.isAbsolute(value);
}
/** @param {string} destination */
async function targetPath(destination) {
  const resolved = path.resolve(destination);
  const parent = await realpath(path.dirname(resolved));
  return path.join(parent, path.basename(resolved));
}
/**
 * @param {string} a
 * @param {string} b
 */
function disjoint(a, b) {
  /**
   * @param {string} parent
   * @param {string} child
   */
  const nested = (parent, child) => {
    // Reject aliases on case-insensitive / Unicode-normalizing filesystems,
    // including a publication directory that does not exist yet.
    const value = path.relative(folded(parent), folded(child));
    return (
      !value ||
      (!value.startsWith(`..${path.sep}`) &&
        value !== '..' &&
        !path.isAbsolute(value))
    );
  };
  if (nested(a, b) || nested(b, a))
    throw error('BACKUP_PATH_OVERLAP', '來源、備份與還原目的地不可互相包含');
}
/** @param {string} destination */
async function claim(destination) {
  try {
    await mkdir(destination, { mode: 0o700 });
  } catch (cause) {
    if (/** @type {NodeJS.ErrnoException} */ (cause).code === 'EEXIST')
      throw error(
        'BACKUP_TARGET_EXISTS',
        '目的地已存在；不合併、不覆蓋，請選全新目錄'
      );
    throw cause;
  }
}
/**
 * @param {string} root
 * @param {string[]} directories
 */
async function makeDirectories(root, directories) {
  await mkdir(path.join(root, 'workspace'), { mode: 0o700 });
  await mkdir(path.join(root, 'publications'), { mode: 0o700 });
  for (const key of [...directories].sort(
    (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)
  ))
    await mkdir(path.join(root, key), { mode: 0o700 });
}
/**
 * @param {string} source
 * @param {string} destination
 * @param {BackupFile} expected
 * @param {boolean} [checkTime]
 */
async function copyChecked(source, destination, expected, checkTime = false) {
  await regular(source);
  await copyFile(source, destination, constants.COPYFILE_EXCL);
  const handle = await open(destination, 'r+');
  try {
    await handle.chmod(0o600);
    await handle.utimes(
      new Date(expected.modifiedAt),
      new Date(expected.modifiedAt)
    );
    await handle.sync();
  } finally {
    await handle.close();
  }
  const result = await fileHash(destination);
  if (result.size !== expected.size || result.sha256 !== expected.sha256)
    throw error('BACKUP_SOURCE_CHANGED', `複製內容不符：${expected.path}`);
  if (checkTime && result.modifiedAt !== expected.modifiedAt)
    throw error(
      'RESTORE_METADATA_MISMATCH',
      `目的檔案無法保留修改時間：${expected.path}`
    );
}
/**
 * @param {string} root
 * @param {string[]} directories
 */
async function syncDirectories(root, directories) {
  for (const key of [...directories]
    .sort((a, b) => b.split('/').length - a.split('/').length)
    .concat(['workspace', 'publications', ''])) {
    const handle = await open(path.join(root, key), 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  }
}
/** @param {unknown} offline */
function offlineRequired(offline) {
  if (offline !== true)
    throw error(
      'BACKUP_REQUIRES_OFFLINE',
      '請先停止筆記服務、遷移與其他檔案 writer，再以 --offline 明確執行；此工具不是線上跨檔交易'
    );
}

/**
 * Read-only, explicit source scope; never reads credential settings or caches.
 *
 * @param {{ workspace: string, publications: string }} locations
 */
export async function inventoryWorkspace({ workspace, publications }) {
  const { files, directories } = await sourceInventory(
    path.resolve(workspace),
    path.resolve(publications)
  );
  return { files, directories };
}
/**
 * @param {{
 *   workspace: string,
 *   publications: string,
 *   destination: string,
 *   offline?: unknown,
 *   serving?: boolean,
 *   beforeVerify?: () => unknown,
 * }} options
 */
export async function createWorkspaceBackup({
  workspace,
  publications,
  destination,
  offline,
  serving,
  beforeVerify,
}) {
  // serving: the notes server backs itself up; the copy only counts when
  // every file is unchanged afterwards (BACKUP_SOURCE_CHANGED otherwise).
  if (serving !== true) offlineRequired(offline);
  workspace = path.resolve(workspace);
  publications = path.resolve(publications);
  const inventory = await sourceInventory(workspace, publications);
  const output = await targetPath(destination);
  for (const root of Object.values(inventory.locations)) disjoint(root, output);
  if (!inside(inventory.locations.workspace, inventory.locations.publications))
    disjoint(inventory.locations.workspace, inventory.locations.publications);
  await claim(output);
  let confirmed = 0;
  try {
    await makeDirectories(output, inventory.directories);
    for (const file of inventory.files) {
      const [namespace, ...parts] = file.path.split('/');
      await copyChecked(
        path.join(inventory.roots[namespace], ...parts),
        path.join(output, file.path),
        file
      );
      confirmed++;
    }
    await beforeVerify?.();
    const after = await sourceInventory(workspace, publications);
    if (
      JSON.stringify([after.files, after.directories]) !==
      JSON.stringify([inventory.files, inventory.directories])
    )
      throw error(
        'BACKUP_SOURCE_CHANGED',
        '來源在備份期間變更，未建立完成清冊；請先停止所有 writer'
      );
    await syncDirectories(output, inventory.directories);
    const manifest = {
      format: FORMAT,
      version: 1,
      policy: POLICY,
      consistency: serving === true ? 'unchanged' : 'offline',
      createdAt: new Date().toISOString(),
      files: inventory.files,
      directories: inventory.directories,
    };
    await atomicJson(path.join(output, 'backup.json'), manifest);
    return {
      directory: output,
      files: confirmed,
      bytes: inventory.files.reduce((sum, file) => sum + file.size, 0),
    };
  } catch (cause) {
    throw error(
      'BACKUP_INCOMPLETE',
      `備份尚未全部確認，已確認 ${confirmed} 個檔案；副本保留於 ${output}。請先用 verify 核對，沒有有效 backup.json 的目錄不可當作完成備份，不要重送至相同目錄。${cause instanceof Error ? cause.message : String(cause)}`,
      cause
    );
  }
}
/**
 * @param {string} directory
 * @returns {Promise<{ root: string, manifest: BackupManifest }>}
 */
export async function verifyWorkspaceBackup(directory) {
  const root = await realpath(directory);
  await regular(path.join(root, 'backup.json')).catch((cause) => {
    if (cause.code === 'ENOENT')
      throw error(
        'BACKUP_INVALID',
        '找不到完成清冊 backup.json，不能當作完整備份'
      );
    throw cause;
  });
  let manifest;
  try {
    manifest = JSON.parse(
      await readFile(path.join(root, 'backup.json'), 'utf8')
    );
  } catch {
    throw error('BACKUP_INVALID', '備份清冊無法解析');
  }
  if (
    !manifest ||
    typeof manifest !== 'object' ||
    manifest.format !== FORMAT ||
    manifest.version !== 1 ||
    manifest.policy !== POLICY ||
    !['offline', 'unchanged'].includes(manifest.consistency)
  )
    throw error('BACKUP_INVALID', '不支援的備份格式或政策版本');
  validatePaths(manifest.files, manifest.directories);
  const expectedFiles = new Map(
    manifest.files.map((/** @type {BackupFile} */ file) => [file.path, file])
  );
  const expectedDirectories = new Set([
    'workspace',
    'publications',
    ...manifest.directories,
  ]);
  const seen = new Set();
  await walk(root, async (key, entry) => {
    if (key === 'backup.json') return false;
    if (entry.isSymbolicLink())
      throw error('BACKUP_UNSAFE_FILE', `備份含 symlink：${key}`);
    if (entry.isDirectory() && expectedDirectories.has(key)) {
      seen.add(key);
      return true;
    }
    const expected = expectedFiles.get(key);
    if (!entry.isFile() || !expected)
      throw error('BACKUP_INVALID', `備份含未列入清冊的項目：${key}`);
    const actual = await fileHash(path.join(root, key));
    if (actual.size !== expected.size || actual.sha256 !== expected.sha256)
      throw error('BACKUP_CORRUPT', `備份檔案損毀或內容不符：${key}`);
    seen.add(key);
    return false;
  });
  for (const key of [...expectedDirectories, ...expectedFiles.keys()])
    if (!seen.has(key)) throw error('BACKUP_CORRUPT', `備份缺檔：${key}`);
  return { root, manifest };
}
/**
 * @param {{
 *   backup: string,
 *   destination: string,
 *   offline?: unknown,
 *   beforeCopy?: (file: BackupFile, confirmed: number) => unknown,
 * }} options
 */
export async function restoreWorkspaceBackup({
  backup,
  destination,
  offline,
  beforeCopy,
}) {
  offlineRequired(offline);
  const { root, manifest } = await verifyWorkspaceBackup(backup);
  const output = await targetPath(destination);
  disjoint(root, output);
  await claim(output);
  let confirmed = 0;
  try {
    await makeDirectories(output, manifest.directories);
    for (const file of manifest.files) {
      await beforeCopy?.(file, confirmed);
      await copyChecked(
        path.join(root, file.path),
        path.join(output, file.path),
        file,
        true
      );
      confirmed++;
    }
    await syncDirectories(output, manifest.directories);
    await atomicJson(path.join(output, 'restore.json'), {
      version: 1,
      restoredAt: new Date().toISOString(),
      backupManifestDigest: digest(JSON.stringify(manifest)),
      files: confirmed,
    });
    return {
      directory: output,
      workspace: path.join(output, 'workspace'),
      publications: path.join(output, 'publications'),
      files: confirmed,
    };
  } catch (cause) {
    throw error(
      'RESTORE_INCOMPLETE',
      `還原尚未全部確認，已確認 ${confirmed} 個檔案；副本保留於 ${output}，未確認 restore.json 前不要啟動服務。請核對原因並改用全新目錄，不覆蓋既有工作區。${cause instanceof Error ? cause.message : String(cause)}`,
      cause
    );
  }
}

/**
 * Independent read-only confirmation for an interrupted restore response.
 *
 * @param {{ backup: string, destination: string }} locations
 */
export async function verifyRestoredWorkspace({ backup, destination }) {
  const { manifest } = await verifyWorkspaceBackup(backup);
  const root = await realpath(destination);
  const marker = path.join(root, 'restore.json');
  let receipt;
  try {
    await regular(marker);
    receipt = JSON.parse(await readFile(marker, 'utf8'));
  } catch (cause) {
    throw error(
      'RESTORE_UNCONFIRMED',
      '找不到有效 restore.json，這份還原尚未確認完成，請保留副本並改用全新目錄還原',
      cause
    );
  }
  if (
    !receipt ||
    receipt.version !== 1 ||
    receipt.files !== manifest.files.length ||
    receipt.backupManifestDigest !== digest(JSON.stringify(manifest))
  )
    throw error(
      'RESTORE_UNCONFIRMED',
      '還原確認標記與這份備份不一致，請保留來源後核對'
    );
  const workspace = path.join(root, 'workspace'),
    publications = path.join(root, 'publications');
  const current = await inventoryWorkspace({ workspace, publications });
  const sortedFiles = [...manifest.files].sort((a, b) =>
    a.path.localeCompare(b.path, 'en')
  );
  const sortedDirectories = [...manifest.directories].sort();
  /** @param {BackupFile} file */
  const project = (file) => ({
    path: file.path,
    size: file.size,
    sha256: file.sha256,
    modifiedAt: file.modifiedAt,
  });
  if (
    JSON.stringify(current.files.map(project)) !==
      JSON.stringify(sortedFiles.map(project)) ||
    JSON.stringify(current.directories) !== JSON.stringify(sortedDirectories)
  )
    throw error(
      'RESTORE_MISMATCH',
      '還原來源已不等同這份備份；可能有後續編輯，請核對差異，不要覆寫目前內容'
    );
  return {
    verified: true,
    files: manifest.files.length,
    workspace,
    publications,
  };
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  // Flag values: a path string, or true for --offline.
  /** @type {Record<string, any>} */
  const options = {};
  for (let at = 0; at < args.length; at++) {
    const key = args[at];
    if (
      !['--to', '--from', '--offline'].includes(key) ||
      Object.hasOwn(options, key)
    )
      throw error('BACKUP_USAGE', '不支援或重複的參數');
    if (key === '--offline') options[key] = true;
    else {
      if (!args[at + 1] || args[at + 1].startsWith('--'))
        throw error('BACKUP_USAGE', '缺少參數路徑');
      options[key] = args[++at];
    }
  }
  // `list` and `--from latest` use the folder chosen in Settings → 備份.
  if (action === 'list' || options['--from'] === 'latest') {
    const { listBackups, normalizeBackupSettings } = await import(
      './backup-schedule.mjs'
    );
    const { destination } = normalizeBackupSettings(
      JSON.parse(
        await readFile(
          path.join(workspaceDir(), 'backup-settings.json'),
          'utf8'
        ).catch(() => '{}')
      )
    );
    const backups = await listBackups(destination);
    if (action === 'list') {
      console.log(JSON.stringify({ destination, backups }, null, 2));
      return;
    }
    if (!backups[0])
      throw error('BACKUP_NOT_FOUND', `${destination} 裡沒有完成的備份`);
    options['--from'] = path.join(destination, backups[0].name);
  }
  let result;
  if (action === 'create' && options['--to'] && !options['--from'])
    result = await createWorkspaceBackup({
      workspace: workspaceDir(),
      publications: publicationDir(),
      destination: options['--to'],
      offline: options['--offline'],
    });
  else if (action === 'verify' && options['--from'] && !options['--to']) {
    const { manifest } = await verifyWorkspaceBackup(options['--from']);
    result = { verified: true, files: manifest.files.length };
  } else if (
    action === 'verify-restored' &&
    options['--from'] &&
    options['--to']
  )
    result = await verifyRestoredWorkspace({
      backup: options['--from'],
      destination: options['--to'],
    });
  else if (action === 'restore' && options['--from'] && options['--to'])
    result = await restoreWorkspaceBackup({
      backup: options['--from'],
      destination: options['--to'],
      offline: options['--offline'],
    });
  else
    throw error(
      'BACKUP_USAGE',
      'Usage: workspace:backup list | create --to <new-dir> --offline | verify --from <backup|latest> | restore --from <backup|latest> --to <new-dir> --offline | verify-restored --from <backup|latest> --to <restored-dir>'
    );
  console.log(JSON.stringify(result, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((cause) => {
    console.error(
      JSON.stringify({
        code: cause.code ?? 'BACKUP_FAILED',
        error: cause.message,
      })
    );
    process.exitCode = 1;
  });
