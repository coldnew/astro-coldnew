import { afterEach, describe, expect, it, vi } from 'vitest';
import { financeRequest } from './use-finance';

afterEach(() => {
  vi.unstubAllGlobals();
});

const respond = (status: number, body: string, type = 'application/json') =>
  vi.fn(
    async () =>
      new Response(body, { status, headers: { 'Content-Type': type } })
  );

describe('financeRequest', () => {
  it('GETs with the workspace in the query and returns the body', async () => {
    const fetch = respond(200, '{"accounts":[]}');
    vi.stubGlobal('fetch', fetch);
    await expect(
      financeRequest('personal', '/accounts', undefined, { month: '2026-11' })
    ).resolves.toEqual({ accounts: [] });
    expect(fetch).toHaveBeenCalledWith(
      '/api/workspace/finance/accounts?workspace=personal&month=2026-11',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('POSTs the payload with the workspace', async () => {
    const fetch = respond(200, '{"ok":true}');
    vi.stubGlobal('fetch', fetch);
    await financeRequest('personal', '/budget', { amount: '10' });
    expect(fetch).toHaveBeenCalledWith(
      '/api/workspace/finance/budget',
      expect.objectContaining({
        method: 'POST',
        body: '{"amount":"10","workspace":"personal"}',
      })
    );
  });

  it('explains a write that cannot wait offline instead of "Load failed"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Load failed');
      })
    );
    await expect(
      financeRequest('personal', '/accounts/update', { id: 'a' })
    ).rejects.toThrow(
      expect.objectContaining({
        name: 'TypeError',
        message: expect.stringContaining('目前離線，這項修改要連線後才能做'),
      })
    );
  });

  it('shows the server message of a JSON error', async () => {
    vi.stubGlobal('fetch', respond(400, '{"error":"日期無效"}'));
    await expect(financeRequest('personal', '/budget', {})).rejects.toThrow(
      /^日期無效$/
    );
  });

  it('shows a zh-TW status message when the error is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      respond(502, '<html>Bad gateway</html>', 'text/html')
    );
    await expect(financeRequest('personal', '/overview')).rejects.toThrow(
      /^理財資料暫時無法使用（HTTP 502）$/
    );
    vi.stubGlobal('fetch', respond(500, ''));
    await expect(financeRequest('personal', '/overview')).rejects.toThrow(
      /^理財資料暫時無法使用（HTTP 500）$/
    );
  });

  it('shows the status message when a JSON error names no message', async () => {
    for (const body of ['{}', '{"error":""}', 'null', '[]']) {
      vi.stubGlobal('fetch', respond(503, body));
      await expect(
        financeRequest('personal', '/overview'),
        body
      ).rejects.toThrow(/^理財資料暫時無法使用（HTTP 503）$/);
    }
  });

  it('reports a success response that is not JSON in zh-TW', async () => {
    vi.stubGlobal('fetch', respond(200, 'plain', 'text/plain'));
    await expect(financeRequest('personal', '/overview')).rejects.toThrow(
      /^理財資料格式無效，請重新整理。$/
    );
  });
});
