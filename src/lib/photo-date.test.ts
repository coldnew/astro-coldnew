import sharp from 'sharp';
import { expect, test } from 'vitest';
import { photoTakenDay } from './photo-date';

const photo = (exif?: Record<string, Record<string, string>>) => {
  const image = sharp({
    create: { width: 4, height: 4, channels: 3, background: '#f80' },
  }).jpeg();
  return (exif ? image.withExif(exif) : image).toBuffer();
};
const bytes = (buffer: Buffer) => Uint8Array.from(buffer).buffer;

test('a photo gives the day it was taken, not when it was edited', async () => {
  const buffer = await photo({
    IFD0: { DateTime: '2026:12:25 09:00:00' },
    IFD2: { DateTimeOriginal: '2026:12:20 18:30:00' },
  });
  expect(photoTakenDay(bytes(buffer))).toBe('2026-12-20');
});

test('a photo without a taken date gives nothing', async () => {
  expect(photoTakenDay(bytes(await photo()))).toBeUndefined();
  expect(photoTakenDay(new ArrayBuffer(8))).toBeUndefined();
});
