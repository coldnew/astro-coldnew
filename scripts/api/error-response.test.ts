import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { ContentError } from '../content/content-errors.mjs';
import { errorResponse } from './error-response.mjs';

const missing = path.join(os.tmpdir(), 'error-response-missing', 'x.mdx');

test('a missing file answers 404 without the server path', async () => {
  const error = await readFile(missing).catch((cause) => cause);
  expect(error.code).toBe('ENOENT');
  const response = errorResponse(error);
  expect(response).toEqual({
    status: 404,
    body: { error: '找不到要求的檔案。' },
  });
  expect(JSON.stringify(response)).not.toContain(os.tmpdir());
});

test('other filesystem errors keep their status but not their path', () => {
  const error = Object.assign(
    new Error(`EACCES: permission denied, open '${missing}'`),
    { code: 'EACCES', syscall: 'open', path: missing }
  );
  expect(errorResponse(error)).toEqual({
    status: 500,
    body: { error: '檔案操作失敗（EACCES）。' },
  });
});

test('a filesystem error relayed by a worker keeps its code only', () => {
  const error = Object.assign(
    new ContentError(
      `ENOENT: no such file or directory, open '${missing}'`,
      409
    ),
    { code: 'ENOENT' }
  );
  expect(errorResponse(error)).toEqual({
    status: 404,
    body: { error: '找不到要求的檔案。', code: 'ENOENT' },
  });
});

test('content errors and other errors keep their message', () => {
  const coded = Object.assign(new ContentError('已鎖定', 409), {
    code: 'LOCKED',
  });
  expect(errorResponse(coded)).toEqual({
    status: 409,
    body: { error: '已鎖定', code: 'LOCKED' },
  });
  expect(errorResponse(new Error('boom'))).toEqual({
    status: 500,
    body: { error: 'boom' },
  });
  expect(errorResponse('nope')).toEqual({
    status: 500,
    body: { error: 'CMS request failed' },
  });
});
