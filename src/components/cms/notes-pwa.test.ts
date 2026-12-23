import { afterEach, expect, test, vi } from 'vitest';
import {
  applyNotesUpdate,
  persistStorage,
  registerNotesPwa,
} from './notes-pwa';

afterEach(() => vi.unstubAllGlobals());
function setup(secure = true) {
  const window = Object.assign(new EventTarget(), {
    isSecureContext: secure,
    location: { reload: vi.fn() },
  });
  const document = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
  });
  const registration = Object.assign(new EventTarget(), {
    waiting: null as object | null,
    installing: null as object | null,
    active: {} as object | null,
    update: vi.fn(async () => {}),
  });
  const register = vi.fn(async () => registration);
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', document);
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  return { window, document, registration, register };
}
test('registers only in secure contexts with an uncached stable worker URL', async () => {
  let f = setup(false);
  registerNotesPwa(vi.fn())();
  expect(f.register).not.toHaveBeenCalled();
  f = setup();
  const stop = registerNotesPwa(vi.fn());
  await Promise.resolve();
  expect(f.register).toHaveBeenCalledWith('/notes-sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  f.document.dispatchEvent(new Event('visibilitychange'));
  expect(f.registration.update).toHaveBeenCalledOnce();
  stop();
  f.window.dispatchEvent(new Event('online'));
  expect(f.registration.update).toHaveBeenCalledOnce();
});
test('announces waiting updates without forcing reload or posting activation messages', async () => {
  const f = setup();
  const postMessage = vi.fn();
  f.registration.waiting = { postMessage };
  const notice = vi.fn();
  const stop = registerNotesPwa(notice);
  await Promise.resolve();
  expect(notice).toHaveBeenCalledWith('update');
  expect(postMessage).not.toHaveBeenCalled();
  expect(f.window.location.reload).not.toHaveBeenCalled();
  stop();
});
test('registration errors and late completion are harmless to editing', async () => {
  const f = setup();
  f.register.mockRejectedValue(new Error('Storage refused'));
  const notice = vi.fn();
  const stop = registerNotesPwa(notice);
  await vi.waitFor(() => expect(notice).toHaveBeenCalledWith('unavailable'));
  stop();
  f.register.mockResolvedValue(f.registration);
  f.registration.waiting = {};
  const late = vi.fn();
  registerNotesPwa(late)();
  await Promise.resolve();
  expect(late).not.toHaveBeenCalled();
});

test('update now activates the waiting worker and reloads only after the switch', async () => {
  const f = setup();
  vi.stubGlobal('navigator', {
    serviceWorker: { getRegistration: vi.fn(async () => f.registration) },
  });
  const waiting = Object.assign(new EventTarget(), {
    state: 'installed',
    postMessage: vi.fn(),
  });
  f.registration.waiting = waiting;
  await applyNotesUpdate();
  expect(waiting.postMessage).toHaveBeenCalledWith('notes-skip-waiting');
  waiting.state = 'activating';
  waiting.dispatchEvent(new Event('statechange'));
  expect(f.window.location.reload).not.toHaveBeenCalled();
  waiting.state = 'activated';
  waiting.dispatchEvent(new Event('statechange'));
  expect(f.window.location.reload).toHaveBeenCalledOnce();
});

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
