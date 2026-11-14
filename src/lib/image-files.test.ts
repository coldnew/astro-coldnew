import { expect, test } from 'vitest';
import { imageFileMime, isHeifImage, isImageFile } from './image-files';

test('file providers without MIME still classify JPEG, PNG and HEIC as images', () => {
  for (const type of ['', 'application/octet-stream']) {
    expect(imageFileMime({ name: '照片.JPEG', type })).toBe('image/jpeg');
    expect(imageFileMime({ name: '照片.PNG', type })).toBe('image/png');
    expect(imageFileMime({ name: '照片.HEIC', type })).toBe('image/heic');
    expect(isHeifImage({ name: '照片.heif', type })).toBe(true);
    expect(isImageFile({ name: 'notes.pdf', type })).toBe(false);
  }
});

test('explicit file types take precedence over names and include HEIF sequences', () => {
  expect(
    imageFileMime({ name: 'photo.jpg', type: 'application/pdf' })
  ).toBeNull();
  expect(imageFileMime({ name: 'converted.HEIC', type: 'image/jpeg' })).toBe(
    'image/jpeg'
  );
  expect(imageFileMime({ name: 'photo', type: 'IMAGE/JPG' })).toBe(
    'image/jpeg'
  );
  expect(isHeifImage({ name: 'photo', type: 'image/heic-sequence' })).toBe(
    true
  );
});
