import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createErrorLog } from './error-log.mjs';

test('failures are kept newest first, survive a restart and stay bounded', () => {
  const file = path.join(
    mkdtempSync(path.join(os.tmpdir(), 'elog-')),
    'logs',
    'errors.jsonl'
  );
  const log = createErrorLog(file, { max: 3 });
  for (const n of [1, 2, 3, 4, 5, 6, 7])
    log.add({ source: 'server', message: `m${n}`, status: 500, path: '/x' });
  expect(log.list().map((e) => e.message)).toEqual(['m7', 'm6', 'm5']);
  // The file was compacted once it passed twice the limit.
  expect(
    readFileSync(file, 'utf8').trim().split('\n').length
  ).toBeLessThanOrEqual(6);
  expect(createErrorLog(file, { max: 3 }).list()[0].message).toBe('m7');
  log.add({ source: 'client', message: 'x'.repeat(5000), bogus: 1 } as never);
  const [last] = log.list();
  expect(last.message).toHaveLength(2000);
  expect(last).not.toHaveProperty('bogus');
  log.clear();
  expect(createErrorLog(file).list()).toEqual([]);
});
