import { expect, test } from 'vitest';
import { errorResponse } from './error-response.mjs';
import { parseJsonBody, parseJsonObject } from './json-body.mjs';
import { startApi } from './route-harness';

// Every POST route that reads fields from a JSON body answers 400 for text
// that is not JSON and for JSON that is not an object, never 500.

const INVALID = { error: '請求內容不是有效的 JSON。' };
const NOT_OBJECT = { error: '請求內容必須是 JSON 物件。' };

const ROUTES = [
  'bookmark',
  'github',
  'card-cache',
  'chats',
  'chat/rename',
  'settings',
  'ai/diagram/save',
  'ai/inline',
  'ai/summary',
  'ai/models',
  'ai',
  'database',
  'database/row',
  'finance/receipts/delete',
  'finance/budget',
  'git/prepare',
  'git/remote/prepare',
  'git/remote/check',
  'git/remote/fetch',
  'git/remote/recover-fetch',
  'git/remote/push',
  'git/remote/recover-push',
  'git/remote/pull',
  'git/remote/recover-pull',
  'git/remote/review-push',
  'git/remote/cancel',
  'git/restore/prepare',
  'git/restore/apply',
  'git/apply',
  'git/recover',
  'git/dismiss',
  'leetcode',
  'leetcode/import',
  'leetcode/run',
  'history/restore',
  'mentions/link',
  'move',
  'publication-preview',
  'publish',
  'unpublish',
  'presence',
  'trash/review',
  'trash',
  'restore',
  'purge',
  'trash/empty',
  'trash/recovery/retry',
  'inbox',
  'daily',
  'workspaces',
  'workspaces/settings',
  'blueprints/plan',
  'blueprints/apply',
  'blueprints/export',
  'transfer',
  'index/task',
  'link-renames/review',
  'save',
  'post',
  'upload',
];

test('a body that is not JSON answers 400 on every JSON route', async () => {
  const f = await startApi({});
  const answers: Record<string, unknown> = {};
  for (const route of ROUTES)
    answers[route] = await f.post(`/api/cms/${route}`, '{not json');
  expect(answers).toEqual(
    Object.fromEntries(
      ROUTES.map((route) => [route, { status: 400, json: INVALID }])
    )
  );
});

test('null, arrays and scalars answer 400 on every JSON route', async () => {
  const f = await startApi({});
  for (const body of ['null', '[]', '3', '"text"']) {
    const answers: Record<string, unknown> = {};
    for (const route of ROUTES)
      answers[route] = await f.post(`/api/cms/${route}`, body);
    expect(answers, body).toEqual(
      Object.fromEntries(
        ROUTES.map((route) => [route, { status: 400, json: NOT_OBJECT }])
      )
    );
  }
});

test('the zip import JSON form refuses invalid JSON with 400', async () => {
  const f = await startApi({});
  expect(
    await f.json('POST', '/api/cms/notion/plan', '{not json', {
      'Content-Type': 'application/json',
    })
  ).toEqual({ status: 400, json: INVALID });
});

test('only body parsing turns a SyntaxError into 400', () => {
  expect(() => parseJsonBody('{')).toThrow(INVALID.error);
  expect(parseJsonBody('', { empty: '{}' })).toEqual({});
  expect(parseJsonBody('null')).toBeNull();
  expect(() => parseJsonObject('null')).toThrow(NOT_OBJECT.error);
  const other = (() => {
    try {
      JSON.parse('{');
    } catch (error) {
      return error;
    }
  })();
  expect(other).toBeInstanceOf(SyntaxError);
  expect(errorResponse(other).status).toBe(500);
});
