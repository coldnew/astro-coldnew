import { afterEach, expect, test, vi } from 'vitest';
import { persistStorage } from './notes-pwa';

afterEach(() => vi.unstubAllGlobals());
test('persistStorage asks once, only while storage is not yet persistent', async () => {
  const storage = {
    persisted: vi.fn(async () => false),
    persist: vi.fn(async () => true),
  };
  await persistStorage(storage as unknown as StorageManager);
  expect(storage.persist).toHaveBeenCalledTimes(1);
  storage.persisted.mockResolvedValue(true);
  await persistStorage(storage as unknown as StorageManager);
  expect(storage.persist).toHaveBeenCalledTimes(1);
  storage.persisted.mockRejectedValue(new Error('blocked'));
  await expect(
    persistStorage(storage as unknown as StorageManager)
  ).resolves.toBeUndefined();
  await expect(persistStorage(undefined)).resolves.toBeUndefined();
});
