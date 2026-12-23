import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import {
  addRemote,
  advanceRemote,
  GIT_TIMEOUT,
  NOTE,
  scrubKeys,
  setup,
} from './git-routes.fixture';
import { JSON_TYPE } from './route-harness';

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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
        },
        "apply empty": {
          "json": {
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
        },
        "dismiss empty": {
          "json": {
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
        },
        "prepare empty": {
          "json": {
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
        },
        "recover empty": {
          "json": {
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
          "error": "找不到要求的檔案。",
        },
        "status": 404,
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
