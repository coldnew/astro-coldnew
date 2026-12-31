import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorText, fetchJson, fileToBase64 } from './request-utils';

afterEach(() => {
  vi.unstubAllGlobals();
});

const respond = (status: number, body: string) =>
  vi.fn(async () => new Response(body, { status }));

describe('errorText', () => {
  it('says a failed connection in words, whichever browser wrote it', () => {
    for (const message of ['Load failed', 'Failed to fetch'])
      expect(errorText(new TypeError(message))).toBe(
        '連不到筆記服務，請稍後再試'
      );
    expect(errorText(new Error('Load failed'))).toBe('Load failed');
  });

  it('drops a leading three-digit status', () => {
    expect(errorText(new Error('409: Page changed'))).toBe('Page changed');
    expect(errorText('500: Broken')).toBe('Broken');
  });

  it('keeps messages without that exact prefix', () => {
    expect(errorText(new Error('Offline'))).toBe('Offline');
    expect(errorText(new Error('409 Page changed'))).toBe('409 Page changed');
    expect(errorText(new Error('409:Page changed'))).toBe('409:Page changed');
    expect(errorText(new Error('1409: Odd'))).toBe('1409: Odd');
    expect(errorText(new Error('See 404: gone'))).toBe('See 404: gone');
  });

  it('only drops the first prefix', () => {
    expect(errorText(new Error('502: 404: gone'))).toBe('404: gone');
  });

  it('stringifies anything that is not an Error', () => {
    expect(errorText(undefined)).toBe('undefined');
    expect(errorText(null)).toBe('null');
    expect(errorText(404)).toBe('404');
    expect(errorText({ message: '409: x' })).toBe('[object Object]');
    expect(errorText(new Error(''))).toBe('');
  });
});

describe('fetchJson', () => {
  it('returns the parsed body and passes the request through', async () => {
    const fetch = respond(200, '{"ok":true}');
    vi.stubGlobal('fetch', fetch);
    const init = { method: 'POST', body: '{}' };
    await expect(fetchJson('/api/x', init)).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('/api/x', init);
  });

  it('throws the status and the server error', async () => {
    vi.stubGlobal('fetch', respond(409, '{"error":"Page changed"}'));
    await expect(fetchJson('/api/x')).rejects.toThrow('409: Page changed');
  });

  it('uses a generic message when the body names no error', async () => {
    vi.stubGlobal('fetch', respond(500, '{}'));
    await expect(fetchJson('/api/x')).rejects.toThrow(
      '500: CMS request failed'
    );
    vi.stubGlobal('fetch', respond(500, '{"error":null}'));
    await expect(fetchJson('/api/x')).rejects.toThrow(
      '500: CMS request failed'
    );
  });

  it('keeps an empty error text as it is', async () => {
    vi.stubGlobal('fetch', respond(400, '{"error":""}'));
    await expect(fetchJson('/api/x')).rejects.toThrow(/^400: $/);
  });

  it('fails on a body that is not JSON, whatever the status', async () => {
    vi.stubGlobal('fetch', respond(200, 'plain'));
    await expect(fetchJson('/api/x')).rejects.toBeInstanceOf(SyntaxError);
    vi.stubGlobal('fetch', respond(502, '<html>Bad gateway</html>'));
    await expect(fetchJson('/api/x')).rejects.toBeInstanceOf(SyntaxError);
  });

  it('fails on a failed response with a null body', async () => {
    vi.stubGlobal('fetch', respond(500, 'null'));
    await expect(fetchJson('/api/x')).rejects.toBeInstanceOf(TypeError);
  });

  it('words a network failure, still as a TypeError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    await expect(fetchJson('/api/x')).rejects.toThrow(
      expect.objectContaining({
        name: 'TypeError',
        message: '連不到筆記服務，這項功能要連線後才能用',
      })
    );
  });
});

describe('fileToBase64', () => {
  /** A FileReader that finishes with a fixed result or error. */
  const stubReader = (result: unknown, error?: Error) => {
    const read = vi.fn();
    class FakeReader {
      result: unknown = null;
      error: Error | null = null;
      private listeners: Record<string, () => void> = {};
      addEventListener(type: string, listener: () => void) {
        this.listeners[type] = listener;
      }
      readAsDataURL(file: unknown) {
        read(file);
        queueMicrotask(() => {
          if (error) {
            this.error = error;
            this.listeners.error?.();
          } else {
            this.result = result;
            this.listeners.load?.();
          }
        });
      }
    }
    vi.stubGlobal('FileReader', FakeReader);
    return read;
  };
  const file = { name: 'a.png' } as File;

  it('returns the data after the comma of a data URL', async () => {
    const read = stubReader('data:image/png;base64,QUJD');
    await expect(fileToBase64(file)).resolves.toBe('QUJD');
    expect(read).toHaveBeenCalledWith(file);
  });

  it('is empty for an empty file', async () => {
    stubReader('data:application/octet-stream;base64,');
    await expect(fileToBase64(file)).resolves.toBe('');
    stubReader(null);
    await expect(fileToBase64(file)).resolves.toBe('');
  });

  it('returns a result without a comma whole', async () => {
    stubReader('QUJD');
    await expect(fileToBase64(file)).resolves.toBe('QUJD');
  });

  it('keeps only the part between the first and second comma', async () => {
    stubReader('data:text/plain,a,b');
    await expect(fileToBase64(file)).resolves.toBe('a');
  });

  it('rejects with the reader error', async () => {
    const failure = new Error('unreadable');
    stubReader(null, failure);
    await expect(fileToBase64(file)).rejects.toBe(failure);
  });
});
