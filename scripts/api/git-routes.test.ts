import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, onTestFinished, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the Git routes (`git/status`, commits, `git/remote/*`,
// `git/restore/*`, diffs): matching, status codes, bodies and error format as
// seen on the wire, so the routes can move without changing behavior.

const execute = promisify(execFile);
// Every request here runs Git in worker processes, which is slow under load.
const GIT_TIMEOUT = 60000;
const NOTE = '---\nid: stable\ntitle: Note\n---\nFirst line\n';
const setup = () =>
  startApi({ git: true, files: { 'note.mdx': NOTE, 'other.mdx': 'Other\n' } });

/** A bare repository the workspace tracks as `fixture`. */
async function addRemote(f: Awaited<ReturnType<typeof setup>>) {
  const remote = await mkdtemp(path.join(os.tmpdir(), 'api-routes-remote-'));
  onTestFinished(() => rm(remote, { recursive: true, force: true }));
  await f.runGit('init', '--bare', '-q', remote);
  await f.runGit('remote', 'add', 'fixture', remote);
  const branch = (await f.runGit('branch', '--show-current')).trim();
  await f.runGit('push', '-q', '-u', 'fixture', branch);
  return { remote, branch };
}

/** Another clone pushes one commit to the remote. */
async function advanceRemote(remote: string, branch: string) {
  const peer = await mkdtemp(path.join(os.tmpdir(), 'api-routes-peer-'));
  onTestFinished(() => rm(peer, { recursive: true, force: true }));
  const git = async (...args: string[]) =>
    (await execute('rtk', ['proxy', 'git', ...args], { cwd: peer })).stdout;
  await git('clone', '-q', '--branch', branch, remote, '.');
  await git('config', 'user.name', 'Peer');
  await git('config', 'user.email', 'peer@example.invalid');
  await writeFile(path.join(peer, 'remote-only.txt'), 'remote');
  await git('add', '.');
  await git('commit', '-qm', 'Remote next');
  await git('push', '-q', 'origin', branch);
  return (await git('rev-parse', 'HEAD')).trim();
}

test(
  'git/status lists changes and pending commits; prepare, apply, recover and dismiss run one commit',
  async () => {
    const f = await setup();
    expect(await f.get('/api/cms/git/status')).toMatchInlineSnapshot(`
    {
      "json": {
        "branch": "main",
        "files": [],
        "hasHead": true,
        "pending": [],
        "publicationIncluded": false,
        "remote": {
          "ahead": null,
          "behind": null,
          "observation": "local-tracking",
          "remote": null,
          "scope": "repository",
          "state": "unconfigured",
          "upstream": null,
        },
      },
      "status": 200,
    }
  `);
    await writeFile(path.join(f.pages, 'note.mdx'), `${NOTE}Second line\n`);
    const status = await f.get('/api/workspace/git/status');
    expect(status).toMatchInlineSnapshot(`
    {
      "json": {
        "branch": "main",
        "files": [
          {
            "index": " ",
            "path": "workspace/pages/note.mdx",
            "worktree": "M",
          },
        ],
        "hasHead": true,
        "pending": [],
        "publicationIncluded": false,
        "remote": {
          "ahead": null,
          "behind": null,
          "observation": "local-tracking",
          "remote": null,
          "scope": "repository",
          "state": "unconfigured",
          "upstream": null,
        },
      },
      "status": 200,
    }
  `);
    const prepared = await f.call(
      'POST',
      '/api/cms/git/prepare',
      JSON.stringify({ paths: ['workspace/pages/note.mdx'] })
    );
    expect(prepared.status).toBe(200);
    expect(prepared.headers['content-type']).toBe(JSON_TYPE);
    const plan = JSON.parse(prepared.body);
    expect(Object.keys(plan).sort()).toMatchInlineSnapshot(`
    [
      "diff",
      "files",
      "head",
      "id",
      "ref",
      "token",
    ]
  `);
    const confirmation = { id: plan.id, token: plan.token, message: 'Edit' };
    // A wrong token is refused without committing.
    expect(
      await f.post('/api/cms/git/apply', { ...confirmation, token: 'x' })
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "code": "WORKSPACE_GIT_STALE",
        "error": "提交確認不符，請重新準備。",
      },
      "status": 409,
    }
  `);
    const applied = await f.post('/api/cms/git/apply', confirmation);
    expect(applied).toMatchInlineSnapshot(`
    {
      "json": {
        "commit": "<sha1>",
        "id": "<uuid>",
        "replayed": false,
      },
      "status": 200,
    }
  `);
    expect((await f.runGit('log', '--format=%s', '-1')).trim()).toBe('Edit');
    expect(
      await f.post('/api/cms/git/recover', confirmation)
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "commit": "<sha1>",
        "id": "<uuid>",
        "state": "committed",
      },
      "status": 200,
    }
  `);
    expect(
      await f.post('/api/cms/git/dismiss', confirmation)
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "code": "WORKSPACE_GIT_STALE",
        "error": "待核對要求已變更，未停止追蹤。",
      },
      "status": 409,
    }
  `);
    expect(await f.get('/api/cms/git/status')).toMatchInlineSnapshot(`
    {
      "json": {
        "branch": "main",
        "files": [],
        "hasHead": true,
        "pending": [],
        "publicationIncluded": false,
        "remote": {
          "ahead": null,
          "behind": null,
          "observation": "local-tracking",
          "remote": null,
          "scope": "repository",
          "state": "unconfigured",
          "upstream": null,
        },
      },
      "status": 200,
    }
  `);
  },
  GIT_TIMEOUT
);

test(
  'commit routes report bad input in the shared error format',
  async () => {
    const f = await setup();
    const attempts: Record<string, unknown> = {};
    for (const route of ['prepare', 'apply', 'recover', 'dismiss']) {
      attempts[`${route} {}`] = await f.post(`/api/cms/git/${route}`, {});
      attempts[`${route} broken`] = await f.post(
        `/api/cms/git/${route}`,
        '{not json'
      );
      attempts[`${route} empty`] = await f.post(`/api/cms/git/${route}`);
    }
    expect(attempts).toMatchInlineSnapshot(`
    {
      "apply broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "apply empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "apply {}": {
        "json": {
          "code": "WORKSPACE_GIT_STALE",
          "error": "請填寫 1 至 10000 字元的提交訊息。",
        },
        "status": 409,
      },
      "dismiss broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "dismiss empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "dismiss {}": {
        "json": {
          "code": "WORKSPACE_GIT_STALE",
          "error": "無效的 Git 提交確認。",
        },
        "status": 409,
      },
      "prepare broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "prepare empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "prepare {}": {
        "json": {
          "code": "WORKSPACE_GIT_STALE",
          "error": "請選擇 1 至 100 個不重複的來源檔案。",
        },
        "status": 409,
      },
      "recover broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "recover empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "recover {}": {
        "json": {
          "code": "WORKSPACE_GIT_STALE",
          "error": "無效的 Git 提交確認。",
        },
        "status": 409,
      },
    }
  `);
  },
  GIT_TIMEOUT
);

test(
  'git/file, git/commit and git/page return diffs and history',
  async () => {
    const f = await setup();
    await writeFile(path.join(f.pages, 'note.mdx'), `${NOTE}Second line\n`);
    const head = (await f.runGit('rev-parse', 'HEAD')).trim();
    const file = await f.get(
      '/api/cms/git/file?file=workspace%2Fpages%2Fnote.mdx'
    );
    expect(file).toMatchInlineSnapshot(`
    {
      "json": {
        "commits": [
          {
            "author": "Fixture",
            "date": "<time>",
            "id": "<sha1>",
            "path": "workspace/pages/note.mdx",
            "subject": "Initial",
          },
        ],
        "path": "workspace/pages/note.mdx",
        "staged": "",
        "untracked": null,
        "working": "diff --git a/workspace/pages/note.mdx b/workspace/pages/note.mdx
    index df53ce6..2168fe9 100644
    --- a/workspace/pages/note.mdx
    +++ b/workspace/pages/note.mdx
    @@ -3,3 +3,4 @@ id: stable
     title: Note
     ---
     First line
    +Second line
    ",
      },
      "status": 200,
    }
  `);
    expect(await f.get('/api/cms/git/page?path=note.mdx&id=stable')).toEqual(
      file
    );
    expect(
      await f.get(
        `/api/workspace/git/commit?file=workspace%2Fpages%2Fnote.mdx&id=${head}`
      )
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "diff": "diff --git a/workspace/pages/note.mdx b/workspace/pages/note.mdx
    new file mode 100644
    index 0000000..df53ce6
    --- /dev/null
    +++ b/workspace/pages/note.mdx
    @@ -0,0 +1,5 @@
    +---
    +id: stable
    +title: Note
    +---
    +First line
    ",
        "id": "<sha1>",
        "path": "workspace/pages/note.mdx",
      },
      "status": 200,
    }
  `);
    expect({
      file: await f.get('/api/cms/git/file'),
      fileOutside: await f.get('/api/cms/git/file?file=..%2Fsecret'),
      commit: await f.get('/api/cms/git/commit'),
      commitUnknown: await f.get(
        '/api/cms/git/commit?file=workspace%2Fpages%2Fnote.mdx&id=nope'
      ),
      page: await f.get('/api/cms/git/page'),
      pageMissing: await f.get('/api/cms/git/page?path=gone.mdx&id=gone'),
    }).toMatchInlineSnapshot(`
    {
      "commit": {
        "json": {
          "code": "WORKSPACE_GIT_UNAVAILABLE",
          "error": "無效的提交版本。",
        },
        "status": 409,
      },
      "commitUnknown": {
        "json": {
          "code": "WORKSPACE_GIT_UNAVAILABLE",
          "error": "無效的提交版本。",
        },
        "status": 409,
      },
      "file": {
        "json": {
          "code": "WORKSPACE_GIT_UNAVAILABLE",
          "error": "此路徑不在允許的筆記來源範圍內。",
        },
        "status": 409,
      },
      "fileOutside": {
        "json": {
          "code": "WORKSPACE_GIT_UNAVAILABLE",
          "error": "此路徑不在允許的筆記來源範圍內。",
        },
        "status": 409,
      },
      "page": {
        "json": {
          "code": "WORKSPACE_GIT_UNAVAILABLE",
          "error": "請指定目前筆記的來源路徑。",
        },
        "status": 409,
      },
      "pageMissing": {
        "json": {
          "code": "ENOENT",
          "error": "ENOENT: no such file or directory, open '<root>/workspace/pages/gone.mdx'",
        },
        "status": 409,
      },
    }
  `);
  },
  GIT_TIMEOUT
);

test(
  'remote plan routes prepare, check, transfer, review and clean up plans',
  async () => {
    const f = await setup();
    const { remote, branch } = await addRemote(f);
    const remoteRoute = (name: string, data?: unknown) =>
      data === undefined
        ? f.get(`/api/cms/git/remote/${name}`)
        : f.post(`/api/cms/git/remote/${name}`, data);
    const raw = async (name: string, data: unknown) =>
      JSON.parse(
        (
          await f.call(
            'POST',
            `/api/workspace/git/remote/${name}`,
            JSON.stringify(data)
          )
        ).body
      );
    expect(await remoteRoute('plans')).toMatchInlineSnapshot(`
    {
      "json": {
        "plans": [],
      },
      "status": 200,
    }
  `);

    // Push: one local commit goes out.
    await writeFile(path.join(f.pages, 'other.mdx'), 'Other changed\n');
    await f.runGit('commit', '-qam', 'Local next');
    const push = await raw('prepare', { operation: 'push' });
    expect(Object.keys(push).sort()).toMatchInlineSnapshot(`
    [
      "ahead",
      "behind",
      "configHash",
      "createdAt",
      "dirty",
      "endpointsHash",
      "head",
      "id",
      "indexHash",
      "operation",
      "ref",
      "remote",
      "root",
      "scope",
      "state",
      "target",
      "targetRef",
      "token",
      "tracking",
      "upstream",
      "version",
      "worktreeHash",
    ]
  `);
    expect((await remoteRoute('plans')).json).toMatchObject({
      plans: [{ id: '<uuid>', operation: 'push' }],
    });
    expect((await remoteRoute('check', push)).status).toBe(200);
    const pushed = await remoteRoute('push', push);
    expect(pushed).toMatchObject({ status: 200, json: { state: 'succeeded' } });
    expect(Object.keys(pushed.json as object).sort()).toMatchInlineSnapshot(`
    [
      "ahead",
      "behind",
      "configHash",
      "createdAt",
      "dirty",
      "endpointsHash",
      "head",
      "id",
      "indexHash",
      "message",
      "operation",
      "ref",
      "remote",
      "result",
      "root",
      "scope",
      "state",
      "target",
      "targetRef",
      "token",
      "tracking",
      "upstream",
      "version",
      "worktreeHash",
    ]
  `);
    expect(await remoteRoute('recover-push', push)).toMatchObject({
      status: 200,
      json: { state: 'succeeded' },
    });
    expect(await remoteRoute('review-push', push)).toMatchInlineSnapshot(`
    {
      "json": {
        "code": "WORKSPACE_GIT_REMOTE_STALE",
        "error": "請明確確認結束追蹤；這不代表遠端已接受提交。",
      },
      "status": 409,
    }
  `);
    const cleanup = await raw('cleanup-preview', { id: push.id });
    expect(scrubKeys(cleanup)).toMatchInlineSnapshot(`
    [
      "evidence",
      "id",
      "operation",
      "state",
      "token",
    ]
  `);
    expect(await remoteRoute('cleanup', cleanup)).toMatchInlineSnapshot(`
    {
      "json": {
        "id": "<uuid>",
        "removed": true,
      },
      "status": 200,
    }
  `);
    expect(
      await f.get('/api/cms/git/remote/plans?includeCancelled=1')
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "plans": [],
      },
      "status": 200,
    }
  `);

    // Fetch, then pull, a commit another clone pushed.
    const next = await advanceRemote(remote, branch);
    const fetch = await raw('prepare', { operation: 'fetch' });
    expect(await remoteRoute('fetch', fetch)).toMatchObject({
      status: 200,
      json: { state: 'succeeded', result: { trackingApplied: true } },
    });
    expect(await remoteRoute('recover-fetch', fetch)).toMatchObject({
      status: 200,
      json: { state: 'succeeded' },
    });
    const pull = await raw('prepare', { operation: 'pull' });
    const confirmation = { id: pull.id, token: pull.token };
    expect(
      await remoteRoute('pull', { ...confirmation, token: '0'.repeat(64) })
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "code": "WORKSPACE_GIT_REMOTE_STALE",
        "error": "遠端工作紀錄與預覽不符，未開始操作。",
      },
      "status": 409,
    }
  `);
    expect(await remoteRoute('pull', confirmation)).toMatchObject({
      status: 200,
      json: { state: 'succeeded', result: { commit: '<sha1>' } },
    });
    expect(await remoteRoute('recover-pull', confirmation)).toMatchObject({
      status: 200,
      json: { state: 'succeeded' },
    });
    expect((await f.runGit('rev-parse', 'HEAD')).trim()).toBe(next);

    // A cancelled plan disappears unless asked for.
    const cancelled = await raw('prepare', { operation: 'fetch' });
    expect(await remoteRoute('cancel', cancelled)).toMatchObject({
      status: 200,
      json: { state: 'cancelled' },
    });
    expect(
      (
        (await f.get('/api/cms/git/remote/plans?includeCancelled=1')).json as {
          plans: { state: string }[];
        }
      ).plans.map((plan) => plan.state)
    ).toMatchInlineSnapshot(`
    [
      "cancelled",
      "succeeded",
      "succeeded",
    ]
  `);
    expect(
      (
        (await f.get('/api/cms/git/remote/plans?includeCancelled=true'))
          .json as {
          plans: { state: string }[];
        }
      ).plans.map((plan) => plan.state)
    ).toMatchInlineSnapshot(`
    [
      "succeeded",
      "succeeded",
    ]
  `);
  },
  GIT_TIMEOUT
);

const scrubKeys = (value: Record<string, unknown>) => Object.keys(value).sort();

test(
  'remote setup routes register a remote, create a branch and choose the upstream',
  async () => {
    const f = await setup();
    const remote = await mkdtemp(path.join(os.tmpdir(), 'api-routes-remote-'));
    onTestFinished(() => rm(remote, { recursive: true, force: true }));
    await f.runGit('init', '--bare', '-q', remote);
    const raw = async (name: string, data: unknown) =>
      JSON.parse(
        (
          await f.call(
            'POST',
            `/api/cms/git/remote/${name}`,
            JSON.stringify(data)
          )
        ).body
      );
    const registration = await raw('setup-preview', {
      name: 'first',
      url: remote,
    });
    expect(scrubKeys(registration)).toMatchInlineSnapshot(`
    [
      "name",
      "root",
      "token",
      "url",
    ]
  `);
    expect((await f.runGit('remote')).trim()).toBe('');
    expect(
      await f.post('/api/workspace/git/remote/setup', registration)
    ).toMatchObject({ status: 200, json: { configured: true } });
    expect((await f.runGit('remote')).trim()).toBe('first');
    const creation = await raw('prepare', {
      operation: 'create-branch',
      remote: 'first',
      branch: 'first-note',
    });
    expect(
      await f.post('/api/cms/git/remote/create-branch', creation)
    ).toMatchObject({ status: 200, json: { state: 'succeeded' } });
    const selection = { remote: 'first', branch: 'first-note' };
    const selected = await raw('prepare', { operation: 'fetch', selection });
    expect(await f.post('/api/cms/git/remote/fetch', selected)).toMatchObject({
      status: 200,
      json: { state: 'succeeded' },
    });
    const upstream = await raw('upstream-preview', selection);
    expect(scrubKeys(upstream)).toMatchInlineSnapshot(`
    [
      "branch",
      "current",
      "oid",
      "ref",
      "remote",
      "root",
      "target",
      "token",
    ]
  `);
    expect(
      await f.post('/api/cms/git/remote/upstream', upstream)
    ).toMatchObject({
      status: 200,
      json: { configured: true },
    });
    expect(
      (await f.runGit('rev-parse', '--abbrev-ref', '@{upstream}')).trim()
    ).toBe('first/first-note');
  },
  GIT_TIMEOUT
);

test(
  'remote routes report bad input in the shared error format',
  async () => {
    const f = await setup();
    const attempts: Record<string, unknown> = {};
    for (const route of [
      'prepare',
      'check',
      'fetch',
      'recover-fetch',
      'push',
      'recover-push',
      'setup-preview',
      'setup',
      'upstream-preview',
      'upstream',
      'create-branch',
      'pull',
      'recover-pull',
      'review-push',
      'cleanup-preview',
      'cleanup',
      'cancel',
    ]) {
      attempts[`${route} {}`] = await f.post(
        `/api/cms/git/remote/${route}`,
        {}
      );
      attempts[`${route} broken`] = await f.post(
        `/api/cms/git/remote/${route}`,
        '{not json'
      );
    }
    expect(attempts).toMatchInlineSnapshot(`
    {
      "cancel broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "cancel {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "check broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "check {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "cleanup broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "cleanup {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "cleanup-preview broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "cleanup-preview {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "create-branch broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "create-branch {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "fetch broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "fetch {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "prepare broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "prepare {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "不支援的 Git 遠端操作。",
        },
        "status": 409,
      },
      "pull broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "pull {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "拉取需要有效的獨立工作程序與確認。",
        },
        "status": 409,
      },
      "push broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "push {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "recover-fetch broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "recover-fetch {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "recover-pull broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "recover-pull {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "核對拉取需要有效的獨立工作程序與確認。",
        },
        "status": 409,
      },
      "recover-push broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "recover-push {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端操作確認。",
        },
        "status": 409,
      },
      "review-push broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "review-push {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "請明確確認結束追蹤；這不代表遠端已接受提交。",
        },
        "status": 409,
      },
      "setup broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "setup {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的遠端設定確認。",
        },
        "status": 409,
      },
      "setup-preview broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "setup-preview {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "請輸入有效的 Git 遠端名稱。",
        },
        "status": 409,
      },
      "upstream broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "upstream {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "無效的上游設定確認。",
        },
        "status": 409,
      },
      "upstream-preview broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "upstream-preview {}": {
        "json": {
          "code": "WORKSPACE_GIT_REMOTE_STALE",
          "error": "請指定 Git 遠端與分支。",
        },
        "status": 409,
      },
    }
  `);
    // The setup routes accept only a JSON object.
    for (const route of [
      'setup-preview',
      'setup',
      'upstream-preview',
      'upstream',
      'create-branch',
    ])
      for (const payload of ['null', '[]', '"text"', '1'])
        expect(
          await f.wire('POST', `/api/cms/git/remote/${route}`, payload),
          `${route} ${payload}`
        ).toEqual({
          status: 400,
          type: JSON_TYPE,
          body: JSON.stringify({ error: '無效的 Git 設定要求。' }),
        });
  },
  GIT_TIMEOUT
);

test(
  'git/restore prepares and applies a note version from a commit',
  async () => {
    const f = await setup();
    const head = (await f.runGit('rev-parse', 'HEAD')).trim();
    const saved = await f.post('/api/cms/post', {
      path: 'note.mdx',
      revision: JSON.parse(
        (await f.wire('GET', '/api/cms/post?path=note.mdx')).body
      ).post.revision,
      frontmatter: {},
      markdown: 'Rewritten\n',
    });
    expect(saved.status).toBe(200);
    await f.runGit('commit', '-qam', 'Rewrite');
    const page = JSON.parse(
      (await f.wire('GET', '/api/cms/post?path=note.mdx')).body
    ).post;
    const input = {
      path: page.path,
      pageId: page.id,
      revision: page.revision,
      commitId: head,
    };
    const prepared = await f.call(
      'POST',
      '/api/cms/git/restore/prepare',
      JSON.stringify(input)
    );
    expect(prepared.status).toBe(200);
    const preview = JSON.parse(prepared.body);
    expect(scrubKeys(preview)).toMatchInlineSnapshot(`
    [
      "assets",
      "commitId",
      "currentMarkdown",
      "historicalPath",
      "id",
      "legacyIdentity",
      "markdown",
      "pageId",
      "path",
      "previousTitle",
      "revision",
      "sourceHash",
      "title",
      "token",
    ]
  `);
    expect(preview.markdown).toBe('First line\n');
    expect(
      await f.post('/api/cms/git/restore/apply', { id: preview.id, token: 'x' })
    ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "還原預覽已過期或伺服器已重啟，請重新檢視。",
      },
      "status": 409,
    }
  `);
    const applied = await f.call(
      'POST',
      '/api/workspace/git/restore/apply',
      JSON.stringify({ id: preview.id, token: preview.token })
    );
    expect(applied.status).toBe(200);
    const result = JSON.parse(applied.body);
    expect(scrubKeys(result)).toMatchInlineSnapshot(`
    [
      "post",
      "replayed",
      "requestId",
      "restoredFrom",
    ]
  `);
    expect(result.restoredFrom).toBe(head);
    expect(result.post).toMatchObject({
      id: 'stable',
      path: 'note.mdx',
      markdown: 'First line\n',
      previewUrl: '/preview?page=stable',
    });
    expect(await readFile(path.join(f.pages, 'note.mdx'), 'utf8')).toContain(
      'First line'
    );
    expect({
      'prepare {}': await f.post('/api/cms/git/restore/prepare', {}),
      'prepare broken': await f.post('/api/cms/git/restore/prepare', '{no'),
      'prepare unknown commit': await f.post('/api/cms/git/restore/prepare', {
        ...input,
        commitId: '0'.repeat(40),
      }),
      'apply {}': await f.post('/api/cms/git/restore/apply', {}),
      'apply broken': await f.post('/api/cms/git/restore/apply', '{no'),
      'apply again': await f.post('/api/cms/git/restore/apply', {
        id: preview.id,
        token: preview.token,
      }),
    }).toMatchInlineSnapshot(`
    {
      "apply again": {
        "json": {
          "error": "這次還原已送出，請重新讀取目前筆記核對，不要重送舊要求。",
        },
        "status": 409,
      },
      "apply broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "apply {}": {
        "json": {
          "error": "還原預覽已過期或伺服器已重啟，請重新檢視。",
        },
        "status": 409,
      },
      "prepare broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "prepare unknown commit": {
        "json": {
          "error": "筆記已變更，請重新讀取並檢視還原內容。",
        },
        "status": 409,
      },
      "prepare {}": {
        "json": {
          "error": "請指定目前筆記的路徑與穩定 ID。",
        },
        "status": 409,
      },
    }
  `);
  },
  GIT_TIMEOUT
);

test(
  'git paths with another method or shape fall through to the API 404',
  async () => {
    const f = await setup();
    for (const [method, route, payload] of [
      ['POST', '/api/cms/git/status', '{}'],
      ['GET', '/api/cms/git/prepare', undefined],
      ['POST', '/api/cms/git/remote/plans', '{}'],
      ['GET', '/api/cms/git/remote/prepare', undefined],
      ['GET', '/api/cms/git/remote/check', undefined],
      ['GET', '/api/cms/git/remote/fetch', undefined],
      ['GET', '/api/cms/git/remote/recover-fetch', undefined],
      ['GET', '/api/cms/git/remote/push', undefined],
      ['GET', '/api/cms/git/remote/recover-push', undefined],
      ['GET', '/api/cms/git/remote/setup-preview', undefined],
      ['PUT', '/api/cms/git/remote/setup', '{}'],
      ['GET', '/api/cms/git/remote/upstream-preview', undefined],
      ['GET', '/api/cms/git/remote/upstream', undefined],
      ['GET', '/api/cms/git/remote/create-branch', undefined],
      ['GET', '/api/cms/git/remote/pull', undefined],
      ['GET', '/api/cms/git/remote/recover-pull', undefined],
      ['GET', '/api/cms/git/remote/review-push', undefined],
      ['GET', '/api/cms/git/remote/cleanup-preview', undefined],
      ['GET', '/api/cms/git/remote/cleanup', undefined],
      ['GET', '/api/cms/git/remote/cancel', undefined],
      ['GET', '/api/cms/git/restore/prepare', undefined],
      ['GET', '/api/cms/git/restore/apply', undefined],
      ['GET', '/api/cms/git/apply', undefined],
      ['GET', '/api/cms/git/recover', undefined],
      ['GET', '/api/cms/git/dismiss', undefined],
      ['POST', '/api/cms/git/file', '{}'],
      ['POST', '/api/cms/git/commit', '{}'],
      ['POST', '/api/cms/git/page', '{}'],
      // Unknown actions never read the body: broken JSON is still a 404.
      ['POST', '/api/cms/git/remote/apply', '{not json'],
      ['POST', '/api/cms/git/remote/', '{not json'],
      ['POST', '/api/cms/git/remote', '{not json'],
      ['POST', '/api/cms/git/remote/setup/', '{not json'],
      ['POST', '/api/cms/git/remote/Setup', '{not json'],
      ['POST', '/api/cms/git/remote/toString', '{not json'],
      ['POST', '/api/cms/git/restore', '{}'],
      ['POST', '/api/cms/git/restore/nope', '{}'],
      ['GET', '/api/cms/git', undefined],
      ['GET', '/api/cms/git/', undefined],
      ['GET', '/api/cms/git/status/', undefined],
      ['GET', '/api/workspace/git/nope', undefined],
      ['DELETE', '/api/cms/git/status', undefined],
    ] as const)
      expect(
        await f.wire(method, route, payload),
        `${method} ${route}`
      ).toEqual(NOT_FOUND);
  },
  GIT_TIMEOUT
);

test(
  'git writes refuse another origin before reading the body',
  async () => {
    const f = await setup();
    for (const route of [
      'git/prepare',
      'git/apply',
      'git/remote/prepare',
      'git/remote/setup',
      'git/remote/apply',
      'git/restore/apply',
    ])
      expect(
        await f.wire('POST', `/api/cms/${route}`, '{not json', {
          Origin: 'http://evil.example',
        }),
        route
      ).toEqual({
        status: 403,
        type: JSON_TYPE,
        body: '{"error":"Cross-origin writes are not allowed"}',
      });
    expect(
      await f.wire('GET', '/api/cms/git/status', undefined, {
        Origin: 'http://evil.example',
      })
    ).toMatchObject({ status: 200 });
  },
  GIT_TIMEOUT
);
