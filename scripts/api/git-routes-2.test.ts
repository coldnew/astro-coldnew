import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import { GIT_TIMEOUT, scrubKeys, setup } from './git-routes.fixture';
import { JSON_TYPE, NOT_FOUND } from './route-harness';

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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
        },
        "apply {}": {
          "json": {
            "error": "還原預覽已過期或伺服器已重啟，請重新檢視。",
          },
          "status": 409,
        },
        "prepare broken": {
          "json": {
            "error": "請求內容不是有效的 JSON。",
          },
          "status": 400,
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
