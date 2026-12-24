import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, expect, test } from 'vitest';
import { createChatStore } from '../ai/chat-store.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { createDatabases } from '../content/databases.mjs';
import { createLinkRenameOperations } from '../content/link-rename-operations.mjs';
import { createNoteHistory } from '../content/note-history.mjs';
import { createFinanceStore } from '../finance/finance-store.mjs';
import { createPublicationStore } from '../publish/publication-store.mjs';
import {
  createWorkspaceBackup,
  inventoryWorkspace,
  restoreWorkspaceBackup,
  verifyRestoredWorkspace,
  verifyWorkspaceBackup,
} from './workspace-backup.mjs';
import { createWorkspaceRegistry } from './workspace-registry.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function setup() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'workspace-backup-'))
  );
  roots.push(root);
  const workspace = path.join(root, 'working'),
    publications = path.join(root, 'public');
  await mkdir(path.join(workspace, 'pages'), { recursive: true });
  await mkdir(publications);
  const backup = path.join(root, 'backup'),
    output = path.join(root, 'restored');
  const create = (extra = {}) =>
    createWorkspaceBackup({
      workspace,
      publications,
      destination: backup,
      offline: true,
      ...extra,
    });
  const restore = (extra = {}) =>
    restoreWorkspaceBackup({
      backup,
      destination: output,
      offline: true,
      ...extra,
    });
  return { root, workspace, publications, backup, output, create, restore };
}
async function put(root: string, name: string, bytes: string | Buffer) {
  await mkdir(path.dirname(path.join(root, name)), { recursive: true });
  await writeFile(path.join(root, name), bytes);
}
const absent = async (file: string) =>
  expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' });

test('offline round-trip restores exact sources, IDs, redirects, history, chats, public selection and rebuilt financial records', async () => {
  const f = await setup();
  await put(
    f.workspace,
    'pages/.layout.json',
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const pages = createContentStore(path.join(f.workspace, 'pages'));
  const parent = await pages.save({
    frontmatter: {
      title: 'Original',
      workspaceId: 'personal',
      custom: { keep: null },
    },
    markdown: '<Unknown value={items.map(x => x)} />\n\n中文🙂',
  });
  const renamed = await pages.save({
    ...parent,
    frontmatter: { title: 'Renamed' },
    markdown: parent.markdown,
  });
  const child = await pages.save({
    frontmatter: {
      title: 'Child',
      workspaceId: 'personal',
      parentId: parent.id,
    },
    markdown: `[parent](page:${parent.id}#heading)`,
  });
  await put(
    f.workspace,
    'pages/blog/image.svg',
    '<svg xmlns="http://www.w3.org/2000/svg"/>'
  );
  const article = await pages.save({
    frontmatter: { title: 'Public', workspaceId: 'blog' },
    markdown: 'PUBLIC A ![image](image.svg)',
  });
  const pub = createPublicationStore(f.publications, {
    notesRoot: path.join(f.workspace, 'pages'),
  });
  const first = await pub.publish(article, { slug: 'stable' });
  const working = await pages.save({
    ...article,
    markdown: 'PRIVATE B ![image](image.svg)',
  });
  const withdrawnNote = await pages.save({
    frontmatter: { title: 'Withdrawn', workspaceId: 'blog' },
    markdown: 'Old withdrawn body',
  });
  const withdrawn = await pub.publish(withdrawnNote);
  await pub.withdraw(withdrawnNote.id, withdrawn.publication.snapshot);
  const trashed = await pages.save({
    frontmatter: { title: 'Trash', workspaceId: 'personal' },
    markdown: 'Keep trash body',
  });
  await pages.trash(trashed);
  const registry = createWorkspaceRegistry(f.workspace);
  await registry.create('研究');
  const history = createNoteHistory(path.join(f.workspace, 'history'));
  const historyId = await history.checkpoint(
    parent.id,
    await readFile(path.join(f.workspace, 'pages', renamed.path), 'utf8'),
    { force: true }
  );
  const chats = createChatStore(path.join(f.workspace, 'chats'));
  const chat = await chats.create('私人對話');
  await chats.update(chat.id, (current) => ({
    ...current,
    messages: [
      {
        role: 'user',
        content: '保存引用',
        at: '2026-11-10T00:00:00.000Z',
        sources: [parent.id],
      },
    ],
  }));
  const deleted = await chats.create('已刪對話');
  await chats.remove(deleted.id);
  await put(
    f.workspace,
    'operations/saves/intent.json',
    '{"stage":"written","id":"keep"}'
  );
  await put(f.workspace, 'operations/trash/intent.json', '{"stage":"partial"}');
  await put(
    f.workspace,
    'backups/note-move-old/only-copy.mdx',
    'only surviving recovery copy'
  );
  await put(
    f.workspace,
    'pages/personal/binary.dat',
    Buffer.from([0, 255, 3, 22])
  );
  await put(f.workspace, 'pages/meta.json', '{"future":null}');
  await put(f.workspace, 'pages/.legacy-import.json', '{"version":1}');
  await put(f.workspace, 'pages/.unfinished.tmp', 'not a complete source');
  await put(
    f.workspace,
    'server-settings.json',
    '{"apiKey":"NEVER_BACKUP_KEY"}'
  );
  await put(f.workspace, '.server-version.json', '{"commit":null}');
  const finance = await createFinanceStore(f.workspace);
  let financial: unknown;
  try {
    const account = finance.createAccount('personal', {
      id: randomUUID(),
      name: '銀行',
      currency: 'TWD',
      opening: '1000.29',
    });
    const entry = finance.createTransaction(
      'personal',
      {
        id: randomUUID(),
        accountId: account.id,
        kind: 'expense',
        amount: '12.34',
        date: '2026-11-10',
        category: '飲食',
        memo: '中文🙂',
      },
      parent.id
    );
    const receipt = Buffer.from('receipt bytes');
    const file = `${createHash('sha256').update(receipt).digest('hex')}.pdf`;
    await put(f.workspace, `finance/receipts/${file}`, receipt);
    finance.addReceipt('personal', {
      transactionId: entry.id,
      file,
      name: '收據.pdf',
      size: receipt.length,
    });
    const { exportedAt, ...records } = finance.exportData('personal');
    financial = records;
  } finally {
    finance.close();
  }
  const original = await inventoryWorkspace({
    workspace: f.workspace,
    publications: f.publications,
  });
  await f.create();
  const verified = await verifyWorkspaceBackup(f.backup);
  expect(verified.manifest.files).toEqual(original.files);
  expect(
    verified.manifest.files.some((file) =>
      /server-settings|server-version|data\/|unfinished\.tmp|publication-writer/.test(
        file.path
      )
    )
  ).toBe(false);
  const restored = await f.restore();
  expect(
    (await verifyRestoredWorkspace({ backup: f.backup, destination: f.output }))
      .verified
  ).toBe(true);
  expect(await inventoryWorkspace(restored)).toEqual(original);
  await absent(path.join(restored.workspace, 'data'));
  await absent(path.join(restored.workspace, 'server-settings.json'));
  const restoredPages = createContentStore(
    path.join(restored.workspace, 'pages')
  );
  expect((await restoredPages.read(parent.path)).id).toBe(parent.id);
  expect((await restoredPages.read(parent.path)).path).toBe(renamed.path);
  expect((await restoredPages.read(renamed.path)).markdown).toBe(
    parent.markdown
  );
  expect((await restoredPages.read(child.path)).frontmatter.parentId).toBe(
    parent.id
  );
  expect((await restoredPages.read(child.path)).markdown).toContain(
    `page:${parent.id}#heading`
  );
  expect((await restoredPages.read(working.path)).markdown).toContain(
    'PRIVATE B'
  );
  const restoredPub = createPublicationStore(restored.publications, {
    notesRoot: path.join(restored.workspace, 'pages'),
  });
  expect((await restoredPub.active())[0].snapshot).toBe(
    first.publication.snapshot
  );
  expect((await restoredPub.active())[0].data.markdown).toContain('PUBLIC A');
  expect(
    (await restoredPub.manifest()).withdrawn[withdrawnNote.id].snapshot
  ).toBe(withdrawn.publication.snapshot);
  expect(
    (await restoredPages.read(trashed.path)).frontmatter.deletedAt
  ).toBeTruthy();
  expect(await createWorkspaceRegistry(restored.workspace).list()).toEqual(
    await registry.list()
  );
  expect(
    (
      await createNoteHistory(path.join(restored.workspace, 'history')).read(
        parent.id,
        historyId
      )
    ).markdown
  ).toBe(parent.markdown);
  expect(
    await createChatStore(path.join(restored.workspace, 'chats')).read(chat.id)
  ).toEqual(await chats.read(chat.id));
  expect(
    await readFile(
      path.join(restored.workspace, 'chats/.deleted', `${deleted.id}.mdx`)
    )
  ).toEqual(
    await readFile(
      path.join(f.workspace, 'chats/.deleted', `${deleted.id}.mdx`)
    )
  );
  const rebuilt = await createFinanceStore(restored.workspace);
  try {
    const { exportedAt, ...records } = rebuilt.exportData('personal');
    expect(records).toEqual(financial);
  } finally {
    rebuilt.close();
  }
  expect(
    (await stat(path.join(restored.workspace, 'data/finance.sqlite'))).isFile()
  ).toBe(true);
  expect(
    await readFile(path.join(restored.workspace, 'finance/ledger.json'))
  ).toEqual(await readFile(path.join(f.workspace, 'finance/ledger.json')));
  expect(
    (await stat(path.join(restored.workspace, 'pages', renamed.path))).mode &
      0o777
  ).toBe(0o600);
  const laterPath = path.join(restored.workspace, 'pages', child.path);
  await writeFile(laterPath, 'EXPLICIT LATER EDIT');
  await expect(
    verifyRestoredWorkspace({ backup: f.backup, destination: f.output })
  ).rejects.toMatchObject({ code: 'RESTORE_MISMATCH' });
  expect(await readFile(laterPath, 'utf8')).toBe('EXPLICIT LATER EDIT');
});

test('offline acknowledgement and a genuinely new destination are required', async () => {
  const f = await setup();
  await expect(f.create({ offline: false })).rejects.toMatchObject({
    code: 'BACKUP_REQUIRES_OFFLINE',
  });
  await absent(f.backup);
  await f.create();
  const before = await readFile(path.join(f.backup, 'backup.json'));
  await expect(f.create()).rejects.toMatchObject({
    code: 'BACKUP_TARGET_EXISTS',
  });
  expect(await readFile(path.join(f.backup, 'backup.json'))).toEqual(before);
  await mkdir(f.output);
  await put(f.output, 'keep', 'existing user data');
  await expect(f.restore()).rejects.toMatchObject({
    code: 'BACKUP_TARGET_EXISTS',
  });
  expect(await readFile(path.join(f.output, 'keep'), 'utf8')).toBe(
    'existing user data'
  );
});

test('overlapping source and output paths, including absent publication roots, are rejected before creation', async () => {
  const f = await setup();
  await expect(
    f.create({ destination: path.join(f.workspace, 'backup') })
  ).rejects.toMatchObject({ code: 'BACKUP_PATH_OVERLAP' });
  await rm(f.publications, { recursive: true });
  await expect(f.create({ destination: f.publications })).rejects.toMatchObject(
    { code: 'BACKUP_PATH_OVERLAP' }
  );
  await expect(
    f.create({ destination: path.join(path.dirname(f.publications), 'PUBLIC') })
  ).rejects.toMatchObject({ code: 'BACKUP_PATH_OVERLAP' });
  await absent(f.publications);
});

// createdAt is the file's birth time; a restore writes new files.
const withoutCreatedAt = (pages: Record<string, unknown>[]) =>
  pages.map(({ createdAt: _createdAt, ...page }) => page);

test('unknown source locations and symlinks are not silently omitted or followed', async () => {
  const f = await setup();
  await put(f.workspace, 'unclassified.json', 'unknown source');
  await expect(f.create()).rejects.toMatchObject({
    code: 'BACKUP_UNKNOWN_SOURCE',
  });
  await absent(f.backup);
  await rm(path.join(f.workspace, 'unclassified.json'));
  await put(f.root, 'outside', 'private outside');
  await symlink(
    path.join(f.root, 'outside'),
    path.join(f.workspace, 'pages/link.png')
  );
  await expect(f.create()).rejects.toMatchObject({
    code: 'BACKUP_UNSAFE_FILE',
  });
  await absent(f.backup);
  expect(await readFile(path.join(f.root, 'outside'), 'utf8')).toBe(
    'private outside'
  );
});

test('source changes prevent a completion manifest and partial copies never verify as a complete backup', async () => {
  const f = await setup();
  await put(f.workspace, 'pages/note.mdx', 'before');
  await expect(
    f.create({
      beforeVerify: () =>
        writeFile(path.join(f.workspace, 'pages/note.mdx'), 'after'),
    })
  ).rejects.toMatchObject({
    code: 'BACKUP_INCOMPLETE',
    cause: { code: 'BACKUP_SOURCE_CHANGED' },
  });
  await expect(verifyWorkspaceBackup(f.backup)).rejects.toMatchObject({
    code: 'BACKUP_INVALID',
  });
  await absent(path.join(f.backup, 'backup.json'));
  expect(await readFile(path.join(f.workspace, 'pages/note.mdx'), 'utf8')).toBe(
    'after'
  );
  await f.create({ destination: path.join(f.root, 'fresh-backup') });
});

test('corruption or extra files prevent restoration before claiming its destination', async () => {
  const f = await setup();
  await put(f.workspace, 'pages/note.mdx', 'before');
  await f.create();
  await put(f.backup, 'workspace/pages/note.mdx', 'tamper');
  await expect(f.restore()).rejects.toMatchObject({ code: 'BACKUP_CORRUPT' });
  await absent(f.output);
  await put(f.backup, 'workspace/pages/note.mdx', 'before');
  await put(f.backup, 'workspace/pages/extra.mdx', 'extra');
  await expect(f.restore()).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
  await absent(f.output);
});

test('malicious manifests cannot restore credentials, traversal paths, aliases or unknown versions', async () => {
  const f = await setup();
  await put(f.workspace, 'pages/note.mdx', 'before');
  await f.create();
  const file = path.join(f.backup, 'backup.json');
  const initial = JSON.parse(await readFile(file, 'utf8'));
  for (const change of [
    { version: 900 },
    { files: [{ ...initial.files[0], path: 'workspace/../outside' }] },
    {
      files: [{ ...initial.files[0], path: 'workspace/server-settings.json' }],
    },
    {
      files: [
        ...initial.files,
        {
          ...initial.files[0],
          path: initial.files[0].path.replace('note.mdx', 'NOTE.mdx'),
        },
      ],
    },
    { directories: [...initial.directories, 'workspace/pages/note.mdx'] },
  ]) {
    await writeFile(file, JSON.stringify({ ...initial, ...change }));
    await expect(f.restore()).rejects.toMatchObject({ code: 'BACKUP_INVALID' });
    await absent(f.output);
  }
});

test('a real read-only restore directory reports partial completion, preserves copies and allows a fresh destination', async () => {
  const f = await setup();
  await put(f.workspace, 'pages/a.mdx', 'first complete');
  await put(f.workspace, 'pages/b.mdx', 'second complete');
  await f.create();
  const locked = path.join(f.output, 'workspace/pages');
  try {
    await expect(
      f.restore({
        beforeCopy: async (_file, confirmed) => {
          if (confirmed === 1) await chmod(locked, 0o500);
        },
      })
    ).rejects.toMatchObject({
      code: 'RESTORE_INCOMPLETE',
      message: expect.stringContaining('已確認 1 個檔案'),
    });
    expect(await readFile(path.join(locked, 'a.mdx'), 'utf8')).toBe(
      'first complete'
    );
    await absent(path.join(f.output, 'restore.json'));
    await expect(
      verifyRestoredWorkspace({ backup: f.backup, destination: f.output })
    ).rejects.toMatchObject({ code: 'RESTORE_UNCONFIRMED' });
    await expect(f.restore()).rejects.toMatchObject({
      code: 'BACKUP_TARGET_EXISTS',
    });
  } finally {
    await chmod(locked, 0o700);
  }
  await f.restore({ destination: path.join(f.root, 'fresh-restore') });
  expect(
    await readFile(path.join(f.backup, 'workspace/pages/b.mdx'), 'utf8')
  ).toBe('second complete');
});

for (const action of ['create', 'restore']) {
  test(`actual SIGKILL during ${action} leaves no completion marker and a fresh destination can recover`, async () => {
    const f = await setup();
    await put(f.workspace, 'pages/a.mdx', 'complete A 中文🙂');
    await put(f.workspace, 'pages/b.mdx', 'complete B');
    if (action === 'restore') await f.create();
    const marker = path.join(f.root, 'ready');
    const moduleUrl = new URL('./workspace-backup.mjs', import.meta.url).href;
    const script = `
      import { createWorkspaceBackup, restoreWorkspaceBackup } from ${JSON.stringify(moduleUrl)};
      import { writeFile } from 'node:fs/promises';
      const [workspace, publications, backup, output, marker, action] = process.argv.slice(1);
      const pause = async () => { await writeFile(marker, 'ready'); await new Promise(() => setInterval(() => {}, 1000)); };
      if (action === 'create') await createWorkspaceBackup({ workspace, publications, destination: backup, offline: true, beforeVerify: pause });
      else await restoreWorkspaceBackup({ backup, destination: output, offline: true, beforeCopy: async (_, confirmed) => { if (confirmed === 1) await pause(); } });`;
    const child = spawn(
      'rtk',
      [
        'proxy',
        process.execPath,
        '--input-type=module',
        '-e',
        script,
        f.workspace,
        f.publications,
        f.backup,
        f.output,
        marker,
        action,
      ],
      { detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    if (!child.pid) throw new Error('Could not start backup writer');
    const writerPid = child.pid;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    let errors = '';
    child.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await readFile(marker);
          break;
        } catch {}
        if (attempt > 100 || child.exitCode !== null)
          throw new Error(errors || 'Backup writer did not reach boundary');
        await delay(50);
      }
      process.kill(-writerPid, 'SIGKILL');
      await exited;
      if (action === 'create') {
        await absent(path.join(f.backup, 'backup.json'));
        await expect(verifyWorkspaceBackup(f.backup)).rejects.toMatchObject({
          code: 'BACKUP_INVALID',
        });
        await f.create({ destination: path.join(f.root, 'fresh-backup') });
      } else {
        await absent(path.join(f.output, 'restore.json'));
        expect(
          await readFile(path.join(f.output, 'workspace/pages/a.mdx'), 'utf8')
        ).toBe('complete A 中文🙂');
        await f.restore({ destination: path.join(f.root, 'fresh-restore') });
      }
      expect(
        await readFile(path.join(f.workspace, 'pages/a.mdx'), 'utf8')
      ).toBe('complete A 中文🙂');
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        process.kill(-writerPid, 'SIGKILL');
        await exited;
      }
    }
  }, 15000);
}

test('backup and blank restore preserve interrupted database and link rename reconciliation results', async () => {
  const f = await setup();
  await put(
    f.workspace,
    'pages/.layout.json',
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const store = createContentStore(path.join(f.workspace, 'pages'));
  const directory = path.join(f.workspace, 'operations/databases');
  const db = createDatabases({
    store,
    save: (payload: Record<string, unknown>) => store.save(payload),
  });
  const database = await db.create({
    title: 'Database',
    workspaceId: 'personal',
  });
  const first = await db.addRow(database.id, {
    title: 'First',
    values: { 狀態: '進行中' },
  });
  const second = await db.addRow(database.id, {
    title: 'Second',
    values: { 狀態: '完成' },
  });
  await store.save({
    path: first.path,
    revision: first.revision,
    markdown: '<Unknown value={items.map(x => x)} />\n\n中文🙂',
    frontmatter: { custom: { keep: null } },
  });
  const interrupted = createDatabases({
    store,
    operationsDirectory: directory,
    save: (payload: {
      prepareWrite?: (confirmation: { id: string }) => Promise<void>;
    }) =>
      store.save({
        ...payload,
        prepareWrite: async (confirmation: { id: string }) => {
          await payload.prepareWrite?.(confirmation);
          if (confirmation.id === second.id)
            throw new Error('Fixture disk write failure after receipt');
        },
      }),
  });
  await expect(
    interrupted.changeSchema(database.id, {
      type: 'rename',
      from: '狀態',
      to: '進度',
    })
  ).rejects.toMatchObject({ code: 'DATABASE_SCHEMA_PARTIAL' });
  const beforeReport = (await interrupted.get(database.id)).recovery;
  expect(beforeReport).toHaveLength(1);
  expect(beforeReport[0]).toMatchObject({ confirmed: 1, prepared: 2 });
  expect(beforeReport[0].targets).toContainEqual(
    expect.objectContaining({ id: first.id, status: 'written' })
  );
  expect(beforeReport[0].targets).toContainEqual(
    expect.objectContaining({ id: second.id, status: 'unchanged' })
  );
  const main = await store.save({
    frontmatter: { title: 'Rename old', workspaceId: 'personal' },
    markdown: 'Unchanged main.',
  });
  for (const title of ['Reference A', 'Reference B'])
    await store.save({
      frontmatter: { title, workspaceId: 'personal' },
      markdown: `[Rename old](page:${main.id})\n\n<Unknown value={items.map(x => x)} />`,
    });
  let checked = 0;
  const linkRenames = createLinkRenameOperations({
    directory: path.join(f.workspace, 'operations/link-renames'),
    store,
    checkpoint: async () => {
      if (++checked === 2) throw new Error('Interrupted secondary link write');
    },
  });
  expect(
    await linkRenames.save(
      {
        path: main.path,
        revision: main.revision,
        frontmatter: { title: 'Rename new' },
      },
      main
    )
  ).toMatchObject({ linkRenamePending: true });
  const linkReport = await linkRenames.list('personal');
  expect(linkReport).toHaveLength(1);
  const originalSources = await store.list();
  const originalInventory = await inventoryWorkspace({
    workspace: f.workspace,
    publications: f.publications,
  });
  const result = await f.create();
  const verified = await verifyWorkspaceBackup(f.backup);
  const operationId = beforeReport[0].id;
  const included = verified.manifest.files.map(
    (file: { path: string }) => file.path
  );
  for (const suffix of [
    `${operationId}.json`,
    `${operationId}/1.json`,
    `${operationId}/2.json`,
    `${operationId}/confirmed.json`,
  ])
    expect(included).toContain(`workspace/operations/databases/${suffix}`);
  expect(included.some((file: string) => file.includes('writer.sqlite'))).toBe(
    false
  );
  for (const suffix of [
    `${linkReport[0].id}.json`,
    `${linkReport[0].id}/1.json`,
    `${linkReport[0].id}/2.json`,
    `${linkReport[0].id}/confirmed.json`,
  ])
    expect(included).toContain(`workspace/operations/link-renames/${suffix}`);
  expect(result).toBeTruthy();
  const restored = await f.restore();
  expect(
    (await verifyRestoredWorkspace({ backup: f.backup, destination: f.output }))
      .verified
  ).toBe(true);
  const restoredStore = createContentStore(
    path.join(restored.workspace, 'pages')
  );
  const restoredDb = createDatabases({
    store: restoredStore,
    save: (payload: Record<string, unknown>) => restoredStore.save(payload),
    operationsDirectory: path.join(restored.workspace, 'operations/databases'),
  });
  expect((await restoredDb.get(database.id)).recovery).toEqual(beforeReport);
  const restoredLinks = createLinkRenameOperations({
    directory: path.join(restored.workspace, 'operations/link-renames'),
    store: restoredStore,
    checkpoint: async () => {},
  });
  expect(await restoredLinks.list('personal')).toEqual(linkReport);
  expect(withoutCreatedAt(await restoredStore.list())).toEqual(
    withoutCreatedAt(originalSources)
  );
  expect(await inventoryWorkspace(restored)).toEqual(originalInventory);
  // An explicit review is possible after the coordinator DB was excluded and rebuilt.
  await restoredDb.reviewOperation(database.id, operationId);
  expect((await restoredDb.get(database.id)).recovery).toEqual([]);
  expect(withoutCreatedAt(await restoredStore.list())).toEqual(
    withoutCreatedAt(originalSources)
  );
  expect(await store.list()).toEqual(originalSources);
  expect((await interrupted.get(database.id)).recovery).toEqual(beforeReport);
  await restoredLinks.review(main.id, linkReport[0].id);
  expect(await restoredLinks.list('personal')).toEqual([]);
  expect(await linkRenames.list('personal')).toEqual(linkReport);
  expect(withoutCreatedAt(await restoredStore.list())).toEqual(
    withoutCreatedAt(originalSources)
  );
});
