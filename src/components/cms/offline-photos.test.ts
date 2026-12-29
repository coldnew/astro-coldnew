import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { handOff, offlineFolder, photoAddress } from './offline-photos';

const page = '1c9f867b-6018-49f1-8612-8d9ee3c4e4e6';
const digest = 'a'.repeat(64);

it('gives a photo the address the server will store it under', () => {
  expect(photoAddress(page, digest, 'IMG_0001.JPG', 'image/jpeg')).toEqual({
    url: `/blog/_offline/${page}/${digest}.jpg`,
    extension: '.jpg',
  });
  // iOS camera captures can arrive without a usable name.
  expect(photoAddress(page, digest, 'image', 'image/png')?.url).toBe(
    `/blog/_offline/${page}/${digest}.png`
  );
  expect(
    photoAddress(page, digest, 'IMG_0001.HEIC', 'image/heic')
  ).toBeUndefined();
});

it('names the folder like the server does, also for older note ids', async () => {
  expect(await offlineFolder(page)).toBe(page);
  const legacy = 'legacy:personal/sample';
  const server = `p${createHash('sha256').update(legacy).digest('hex').slice(0, 40)}`;
  expect(await offlineFolder(legacy)).toBe(server);
  expect(server).toMatch(/^[a-zA-Z0-9_-]{1,128}$/);
});

it('in the iPhone app, hands photos over and drops the ones it reports uploaded', async () => {
  const photo = (name: string) => ({
    url: `/blog/_offline/${page}/${name}.jpg`,
    page,
    workspaceId: 'w1',
    digest: name,
    extension: '.jpg',
    type: 'image/jpeg',
    bytes: new TextEncoder().encode(name).buffer as ArrayBuffer,
  });
  const sent: unknown[] = [];
  const native = {
    postMessage: async (message: unknown) => {
      if ((message as { type: string }).type === 'uploaded')
        return [photo('a').url];
      sent.push(message);
      return true;
    },
  };
  const removed: string[] = [];
  const count = await handOff(native, [photo('a'), photo('b')], async (url) =>
    removed.push(url)
  );
  expect(count).toBe(1);
  expect(removed).toEqual([photo('a').url]);
  expect(sent).toEqual([
    {
      type: 'upload',
      key: photo('b').url,
      path: `/api/workspace/upload/offline?id=${page}&workspaceId=w1&name=b.jpg&digest=b`,
      data: btoa('b'),
    },
  ]);
});
