import { mkdtemp, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { imageType, logoCandidates, readLogo } from './finance-logos.mjs';

const PNG = Buffer.concat([
  Buffer.from('89504e470d0a1a0a', 'hex'),
  Buffer.alloc(16),
]);

it('fetches a logo once, tries listed then OTC, and remembers a miss', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'logos-'));
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(url);
    if (url.endsWith('/6488.TWO.png')) return new Response(PNG);
    if (url.endsWith('/BRK-B.png'))
      return new Response('<svg onload=alert(1)>');
    return new Response('not found', { status: 404 });
  }) as never;
  expect(logoCandidates('BRK.B')).toEqual(['BRK-B']);
  expect(logoCandidates('6488')).toEqual(['6488.TW', '6488.TWO']);
  const first = await readLogo(dir, '6488', { fetchImpl });
  expect(first.type).toBe('image/png');
  expect(calls.map((url) => url.split('/').pop())).toEqual([
    '6488.TW.png',
    '6488.TWO.png',
  ]);
  // Cached: no second request.
  await readLogo(dir, '6488', { fetchImpl });
  expect(calls).toHaveLength(2);
  // An SVG (scriptable) is not a logo; nor is a 404. Both are remembered.
  await expect(readLogo(dir, 'BRK.B', { fetchImpl })).rejects.toThrow(
    '沒有這檔的標誌'
  );
  await expect(readLogo(dir, '0050', { fetchImpl })).rejects.toThrow(
    '沒有這檔的標誌'
  );
  const before = calls.length;
  await expect(readLogo(dir, '0050', { fetchImpl })).rejects.toThrow(
    '沒有這檔的標誌'
  );
  expect(calls).toHaveLength(before);
  // After a week it is asked again.
  await expect(
    readLogo(dir, '0050', { fetchImpl, now: Date.now() + 8 * 86400_000 })
  ).rejects.toThrow('沒有這檔的標誌');
  expect(calls.length).toBeGreaterThan(before);
  expect((await readdir(dir)).sort()).toEqual([
    '0050.none',
    '6488.png',
    'BRK.B.none',
  ]);
  expect(() => readLogo(dir, '../x', { fetchImpl })).toThrow('代號無效');
  expect(imageType(Buffer.from('ffd8ffe0', 'hex'))).toBe('jpg');
  expect(imageType(Buffer.from('<svg'))).toBe('');
});
