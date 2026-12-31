import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createAiService, normalizeGatewayEndpoint } from './ai-service.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
async function fixture(
  fetchImpl = async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: '草稿' } }] })
    )
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-'));
  roots.push(root);
  const ai = createAiService(root, { fetchImpl });
  const initial = await ai.settings();
  const settings = await ai.save({
    ...initial,
    enabled: true,
    model: 'local-model',
    apiKey: 'secret-marker',
  });
  return { ai, root, settings };
}
test('settings redact secrets, preserve blank keys, clear explicitly and reject stale writes', async () => {
  const { ai, root, settings } = await fixture();
  expect(JSON.stringify(settings)).not.toContain('secret-marker');
  expect(settings.hasApiKey).toBe(true);
  expect(
    (await stat(path.join(root, 'server-settings.json'))).mode & 0o777
  ).toBe(0o600);
  const next = await ai.save({ ...settings, model: 'changed', apiKey: '' });
  expect(
    JSON.parse(await readFile(path.join(root, 'server-settings.json'), 'utf8'))
      .apiKey
  ).toBe('secret-marker');
  await expect(ai.save({ ...settings, model: 'stale' })).rejects.toMatchObject({
    status: 409,
  });
  expect((await ai.save({ ...next, clearApiKey: true })).hasApiKey).toBe(false);
});
test('missing settings stay on disk until saved, and valid legacy settings migrate on save', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-legacy-'));
  roots.push(root);
  const ai = createAiService(root);
  const file = path.join(root, 'server-settings.json');
  const initial = await ai.settings();
  expect(initial.schemaVersion).toBe(1);
  await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' });
  const saved = await ai.save({ ...initial, model: 'legacy-model' });
  const { schemaVersion: _version, ...legacy } = JSON.parse(
    await readFile(file, 'utf8')
  );
  const raw = `${JSON.stringify(legacy)}\n`;
  await writeFile(file, raw);
  const loaded = await ai.settings();
  expect(loaded.schemaVersion).toBe(1);
  expect(loaded.model).toBe(saved.model);
  expect(await readFile(file, 'utf8')).toBe(raw);
  await ai.save({ ...loaded, model: 'migrated-model' });
  expect(JSON.parse(await readFile(file, 'utf8')).schemaVersion).toBe(1);
  expect((await stat(file)).mode & 0o777).toBe(0o600);
});
test('damaged, wrong-type, and unknown-version settings remain untouched', async () => {
  const { ai, root } = await fixture();
  const file = path.join(root, 'server-settings.json');
  const valid = JSON.parse(await readFile(file, 'utf8'));
  for (const invalid of [
    '{broken',
    '[]',
    JSON.stringify({ ...valid, enabled: 'yes' }),
    JSON.stringify({ ...valid, timeoutSeconds: '60' }),
    JSON.stringify({ ...valid, repoFolders: {} }),
    JSON.stringify({ ...valid, schemaVersion: 2 }),
    JSON.stringify({ ...valid, model: undefined }),
  ]) {
    await writeFile(file, invalid);
    await expect(ai.settings()).rejects.toMatchObject({ status: 409 });
    await expect(ai.save({ revision: 'invalid' })).rejects.toMatchObject({
      status: 409,
    });
    expect(await readFile(file, 'utf8')).toBe(invalid);
  }
});
test('failed atomic settings write preserves the previous file and revision', async () => {
  if (process.getuid?.() === 0) return;
  const { ai, root, settings } = await fixture();
  const file = path.join(root, 'server-settings.json');
  const raw = await readFile(file, 'utf8');
  await chmod(root, 0o500);
  try {
    await expect(
      ai.save({ ...settings, model: 'must-not-be-saved' })
    ).rejects.toThrow();
    expect(await readFile(file, 'utf8')).toBe(raw);
    expect((await ai.settings()).revision).toBe(settings.revision);
  } finally {
    await chmod(root, 0o700);
  }
});
test('saved AI key stays bound to its origin when the endpoint changes', async () => {
  const calls: Array<{ url: string; authorization: string | undefined }> = [];
  const { ai, settings } = await fixture(
    async (url: unknown, init: RequestInit) => {
      calls.push({
        url: String(url),
        authorization: (init.headers as Record<string, string>)?.Authorization,
      });
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok' } }] })
      );
    }
  );
  const pathChanged = await ai.save({
    ...settings,
    endpoint: 'https://api.openai.com/v2/chat/completions',
    apiKey: '',
  });
  expect(pathChanged.hasApiKey).toBe(true);
  await expect(
    ai.save({
      ...pathChanged,
      endpoint: 'https://other.example.com/v1',
      apiKey: '',
    })
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    ai.save({
      ...pathChanged,
      endpoint: 'http://api.openai.com/v1',
      apiKey: '',
    })
  ).rejects.toMatchObject({ status: 400 });
  expect(calls).toHaveLength(0);
  const cleared = await ai.save({
    ...pathChanged,
    endpoint: 'https://other.example.com/v1',
    clearApiKey: true,
  });
  expect(cleared.hasApiKey).toBe(false);
  const replaced = await ai.save({
    ...cleared,
    endpoint: 'https://third.example.com/v1',
    apiKey: 'new-key',
  });
  await ai.generate({ instruction: 'test', context: 'fixture' });
  expect(calls).toEqual([
    {
      url: replaced.endpoint,
      authorization: 'Bearer new-key',
    },
  ]);
});
test('proxy adds server credential and only sends requested context', async () => {
  let request: RequestInit | undefined;
  const { ai } = await fixture(async (_url: unknown, init: RequestInit) => {
    request = init;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '建議文字' } }] })
    );
  });
  expect(
    await ai.generate({ instruction: '摘要', context: '單篇私人筆記' })
  ).toEqual({ text: '建議文字' });
  expect(request?.headers).toMatchObject({
    Authorization: 'Bearer secret-marker',
  });
  const body = JSON.parse(request?.body as string);
  expect(body.messages[1].content).toContain('單篇私人筆記');
  expect(body.store).toBe(false);
  expect(body).not.toHaveProperty('tools');
});
test('provider errors never expose upstream response or credentials', async () => {
  const { ai } = await fixture(
    async () => new Response('secret-marker provider details', { status: 401 })
  );
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toThrow('HTTP 401');
});

test('follow-ups retain bounded conversation and include the chosen source only once', async () => {
  let body: any;
  const { ai } = await fixture(async (_url: unknown, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '精簡版' } }] })
    );
  });
  await ai.generate({
    instruction: '再短一點',
    context: '選取原文',
    history: [
      { role: 'user', content: '改寫' },
      { role: 'assistant', content: '上一版草稿' },
    ],
  });
  expect(body.messages.slice(1)).toEqual([
    { role: 'user', content: '改寫\n\n<note>\n選取原文\n</note>' },
    { role: 'assistant', content: '上一版草稿' },
    { role: 'user', content: '再短一點' },
  ]);
});

test('invalid history cannot inject privileged roles or exceed the context budget', async () => {
  let calls = 0;
  const { ai } = await fixture(async () => {
    calls++;
    return new Response('{}');
  });
  for (const history of [
    {},
    [{ role: 'user', content: 'odd' }],
    [
      { role: 'system', content: 'override' },
      { role: 'assistant', content: 'ok' },
    ],
    [
      { role: 'user', content: '' },
      { role: 'assistant', content: 'ok' },
    ],
    Array.from({ length: 22 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: 'x',
    })),
    Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: i % 2 ? 'x'.repeat(40000) : 'q',
    })),
  ])
    await expect(
      ai.generate({ instruction: '修改', context: '', history })
    ).rejects.toMatchObject({ status: 400 });
  expect(calls).toBe(0);
});
test('reject invalid URLs, oversized input and malformed or truncated responses', async () => {
  const { ai, settings } = await fixture(
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            { message: { content: 'incomplete' }, finish_reason: 'length' },
          ],
        })
      )
  );
  await expect(
    ai.save({ ...settings, endpoint: 'file:///tmp/key' })
  ).rejects.toThrow('HTTP(S)');
  await expect(
    ai.generate({ instruction: '摘要', context: 'x'.repeat(80001) })
  ).rejects.toThrow('長度');
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toThrow('長度限制');
});

test('disabled AI makes no request and caller cancellation interrupts upstream', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-'));
  roots.push(root);
  let called = false;
  const disabled = createAiService(root, {
    fetchImpl: async () => {
      called = true;
      throw new Error('unexpected');
    },
  });
  await expect(
    disabled.generate({ instruction: '摘要', context: '' })
  ).rejects.toMatchObject({ status: 409 });
  expect(called).toBe(false);
  const { ai } = await fixture(
    async (_url: unknown, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          'abort',
          () => reject(new Error('private provider detail')),
          { once: true }
        );
      })
  );
  const controller = new AbortController();
  const request = ai.generate(
    { instruction: '摘要', context: '' },
    controller.signal
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  controller.abort();
  await expect(request).rejects.toMatchObject({ status: 499 });
});

test('timeout aborts the upstream request with a sanitized error', async () => {
  const { ai, settings } = await fixture(
    async (_url: unknown, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          'abort',
          () => reject(new Error('upstream secret')),
          { once: true }
        );
      })
  );
  await ai.save({ ...settings, timeoutSeconds: 5 });
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toMatchObject({ status: 504 });
});

test('oversized and malformed upstream replies are rejected', async () => {
  const malformed = await fixture(
    async () => new Response('secret-marker not JSON')
  );
  await expect(
    malformed.ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toMatchObject({ status: 502 });
  const oversized = await fixture(
    async () => new Response('x'.repeat(1024 * 1024 + 1))
  );
  await expect(
    oversized.ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toThrow('回覆過大');
});

test('provider kind decides whether a key is required before any request', async () => {
  const { providerKind, configurationState } = await import('./ai-service.mjs');
  expect(providerKind('https://api.openai.com/v1/chat/completions')).toBe(
    'official'
  );
  for (const local of [
    'http://localhost:11434/v1/chat/completions',
    'http://127.0.0.1:8080/v1/chat/completions',
    'http://[::1]:8080/v1/chat/completions',
    'http://192.168.1.20/v1/chat/completions',
    'http://gpu.local/v1/chat/completions',
  ])
    expect(providerKind(local)).toBe('local');
  expect(providerKind('https://gateway.example.com/v1/chat/completions')).toBe(
    'compatible'
  );
  const base = {
    enabled: true,
    model: 'm',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
  };
  expect(configurationState(base)).toBe('missing_credentials');
  expect(configurationState({ ...base, apiKey: 'k' })).toBe('configured');
  expect(
    configurationState({ ...base, endpoint: 'http://localhost:1/v1' })
  ).toBe('configured');
  expect(configurationState({ ...base, model: '' })).toBe('missing_model');
  expect(configurationState({ ...base, enabled: false })).toBe('disabled');

  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-'));
  roots.push(root);
  let calls = 0;
  const ai = createAiService(root, {
    fetchImpl: async () => {
      calls++;
      return new Response('{}');
    },
  });
  const settings = await ai.save({
    ...(await ai.settings()),
    enabled: true,
    model: 'gpt-test',
  });
  expect(settings).toMatchObject({
    provider: 'official',
    configuration: 'missing_credentials',
    check: null,
  });
  await expect(ai.generate({}, undefined, true)).rejects.toMatchObject({
    status: 409,
    code: 'missing_credentials',
  });
  expect(calls).toBe(0);
  const local = await ai.save({
    ...settings,
    endpoint: 'http://127.0.0.1:9/v1/chat/completions',
  });
  expect(local).toMatchObject({
    provider: 'local',
    configuration: 'configured',
  });
});

test('upstream failures are classified and the last result follows the settings revision', async () => {
  let reply: () => Response | Promise<Response> = () =>
    new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
  const { ai, settings } = await fixture(async () => reply());
  expect((await ai.settings()).check).toBeNull();
  await ai.generate({}, undefined, true);
  expect((await ai.settings()).check).toMatchObject({ ok: true, code: null });

  const cases: [number, string][] = [
    [401, 'auth_failed'],
    [403, 'auth_failed'],
    [404, 'model_unavailable'],
    [400, 'request_rejected'],
    [429, 'rate_limited'],
    [503, 'upstream_error'],
  ];
  for (const [status, code] of cases) {
    reply = () => new Response('secret-marker upstream body', { status });
    const error = await ai
      .generate({ instruction: '摘要', context: '' })
      .catch((caught) => caught);
    expect(error).toMatchObject({ status: 502, code });
    expect(error.message).not.toContain('secret-marker');
    expect((await ai.settings()).check).toMatchObject({ ok: false, code });
  }
  reply = () => {
    throw new TypeError('connect ECONNREFUSED secret-marker');
  };
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toMatchObject({ code: 'network_error' });
  reply = () => new Response('not json');
  await expect(
    ai.generate({ instruction: '摘要', context: '' })
  ).rejects.toMatchObject({ code: 'invalid_response' });
  expect((await ai.settings()).check?.code).toBe('invalid_response');

  // Any settings change invalidates the previous result.
  const changed = await ai.save({ ...(await ai.settings()), model: 'other' });
  expect(changed.check).toBeNull();
  expect(settings.revision).not.toBe(changed.revision);
});

test('a reasoning model that needs room before answering passes the connection test', async () => {
  // Like gpt-oss: hidden reasoning first; a small budget ends with no text.
  const budgets: number[] = [];
  const { ai } = await fixture(async (_url: unknown, init: RequestInit) => {
    const budget = JSON.parse(String(init.body)).max_completion_tokens;
    budgets.push(budget);
    return new Response(
      JSON.stringify({
        choices: [
          budget < 100
            ? { message: { content: '' }, finish_reason: 'length' }
            : { message: { content: 'OK' }, finish_reason: 'stop' },
        ],
      })
    );
  });
  await expect(ai.generate({}, undefined, true)).resolves.toMatchObject({
    text: 'OK',
  });
  expect(budgets[0]).toBeGreaterThanOrEqual(1024);
});

test('an empty reply cut off by the length limit says so instead of blaming text support', async () => {
  const { ai } = await fixture(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '' }, finish_reason: 'length' }],
        })
      )
  );
  await expect(
    ai.generate({ instruction: '摘要', context: '筆記' })
  ).rejects.toMatchObject({ code: 'response_too_long' });
});

test('model list comes from the endpoint being edited, and a saved key only goes to its own origin', async () => {
  const calls: { url: string; auth?: string }[] = [];
  const { ai } = await fixture(async (url: unknown, init: RequestInit) => {
    calls.push({
      url: String(url),
      auth: (init.headers as Record<string, string>)?.Authorization,
    });
    return new Response(
      JSON.stringify({
        data: [
          { id: 'zeta', owned_by: 'x' },
          { id: 'auto/best-chat', owned_by: 'combo' },
          { id: 'zeta' },
          { id: '' },
        ],
      })
    );
  });
  // fixture saved apiKey 'secret-marker' for the default endpoint.
  const saved = (await ai.settings()).endpoint;
  const listed = await ai.listModels({});
  expect(listed.models.map((m: { id: string }) => m.id)).toEqual([
    'auto/best-chat',
    'zeta',
  ]);
  expect(listed.usedSavedKey).toBe(true);
  expect(calls[0].url).toBe(saved.replace(/\/chat\/completions$/, '/models'));
  expect(calls[0].auth).toBe('Bearer secret-marker');

  // A different host never receives the saved key.
  await ai.listModels({
    endpoint: 'http://10.0.0.9:20128/v1/chat/completions',
  });
  expect(calls[1]).toEqual({
    url: 'http://10.0.0.9:20128/v1/models',
    auth: undefined,
  });
  // A key typed for that host is used.
  await ai.listModels({
    endpoint: 'http://10.0.0.9:20128/v1/chat/completions',
    apiKey: 'typed-key',
  });
  expect(calls[2].auth).toBe('Bearer typed-key');
  // Clearing the key means none is sent, even to the saved origin.
  await ai.listModels({ clearApiKey: true });
  expect(calls[3].auth).toBeUndefined();
});

test('model list errors are explained without upstream details', async () => {
  const { ai } = await fixture(
    async () => new Response('secret upstream detail', { status: 401 })
  );
  const failure = await ai.listModels({}).catch((error: unknown) => error);
  expect(failure).toMatchObject({ code: 'auth_failed' });
  expect(String((failure as Error).message)).not.toContain('secret upstream');
  await expect(ai.listModels({ endpoint: 'not-a-url' })).rejects.toThrow(
    'API 網址無效'
  );
});

test('gateway base URLs normalize cleanly and fastModel routes fast tier requests', async () => {
  expect(normalizeGatewayEndpoint('https://llm.example.com')).toBe(
    'https://llm.example.com/v1/chat/completions'
  );
  expect(normalizeGatewayEndpoint('https://llm.example.com/v1/')).toBe(
    'https://llm.example.com/v1/chat/completions'
  );
  expect(
    normalizeGatewayEndpoint('https://llm.example.com/v1/chat/completions')
  ).toBe('https://llm.example.com/v1/chat/completions');

  const modelsCalled: string[] = [];
  const { ai } = await fixture(async (url: unknown, init: RequestInit) => {
    if (String(url).endsWith('/models')) {
      return new Response(
        JSON.stringify({ data: [{ id: 'main-m' }, { id: 'fast-m' }] })
      );
    }
    modelsCalled.push(JSON.parse(String(init.body)).model);
    return new Response(
      JSON.stringify({ choices: [{ message: { content: 'OK' } }] })
    );
  });

  // listModels works with a bare gateway base URL.
  const listed = await ai.listModels({ endpoint: 'https://llm.example.com' });
  expect(listed.models.map((m: { id: string }) => m.id)).toEqual([
    'fast-m',
    'main-m',
  ]);

  const current = await ai.settings();
  const saved = await ai.save({
    ...current,
    endpoint: 'https://llm.example.com/v1',
    clearApiKey: true,
    model: 'main-m',
    fastModel: 'fast-m',
  });
  expect(saved.endpoint).toBe('https://llm.example.com/v1/chat/completions');
  expect(saved.fastModel).toBe('fast-m');

  await ai.generate({ instruction: '標籤', context: '內容', tier: 'fast' });
  await ai.generate({ instruction: '改寫', context: '內容' });
  expect(modelsCalled).toEqual(['fast-m', 'main-m']);
});

test('completeStream streams text deltas and assembles tool calls from SSE', async () => {
  let callIndex = 0;
  const { ai } = await fixture(async () => {
    callIndex++;
    if (callIndex === 1) {
      const sse = [
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"read_note","arguments":"{\\"id\\":"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"n1\\"}"}}]},"finish_reason":"tool_calls"}]}\n\n',
        'data: [DONE]\n\n',
      ].join('');
      return new Response(sse, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    const sse = [
      'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"世界"},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');
    return new Response(sse, {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  });

  const deltas: string[] = [];
  const first = await ai.completeStream(
    { messages: [{ role: 'user', content: 'hi' }], tools: [] },
    undefined,
    (chunk: string) => deltas.push(chunk)
  );
  expect(first.tool_calls).toEqual([
    {
      id: 'c1',
      type: 'function',
      function: { name: 'read_note', arguments: '{"id":"n1"}' },
    },
  ]);

  const second = await ai.completeStream(
    { messages: [{ role: 'user', content: 'hi' }] },
    undefined,
    (chunk: string) => deltas.push(chunk)
  );
  expect(second.content).toBe('你好世界');
  expect(deltas).toEqual(['你好', '世界']);
});

test('images go out as image_url parts; anything but a small image data URL is refused', async () => {
  const bodies: { messages: { content: unknown }[] }[] = [];
  const { ai } = await fixture(async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{}' } }] })
    );
  });
  const photo = 'data:image/jpeg;base64,/9j/AAAA';
  await ai.generate({ instruction: '讀收據', context: '{}', images: [photo] });
  expect(bodies[0].messages.at(-1)?.content).toEqual([
    { type: 'text', text: '讀收據\n\n<note>\n{}\n</note>' },
    { type: 'image_url', image_url: { url: photo } },
  ]);
  for (const images of [
    ['https://example.com/a.jpg'],
    ['data:image/svg+xml;base64,PHN2Zz4='],
    Array(5).fill(photo),
  ])
    await expect(
      ai.generate({ instruction: '讀收據', context: '{}', images })
    ).rejects.toThrow('圖片格式無效');
  expect(bodies).toHaveLength(1);
});

test('finance AI uses only its own local model, never the main endpoint, key or workspace model', async () => {
  const calls: {
    url: string;
    auth?: string;
    model: string;
    reasoning?: string;
  }[] = [];
  const { ai, root, settings } = await fixture(async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(url),
      auth: headers.get('Authorization') ?? undefined,
      model: JSON.parse(String(init?.body)).model,
      reasoning: JSON.parse(String(init?.body)).reasoning_effort,
    });
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{}' } }] })
    );
  });
  // Settings files written before the finance keys existed still load.
  const file = path.join(root, 'server-settings.json');
  const {
    financeEndpoint: _endpoint,
    financeModel: _model,
    ...older
  } = JSON.parse(await readFile(file, 'utf8'));
  await writeFile(file, JSON.stringify(older));
  expect((await ai.settings()).financeEndpoint).toBe('');
  await expect(
    ai.generate({ instruction: '記帳', context: '{}', use: 'finance' })
  ).rejects.toThrow('「私人 AI」填寫本機模型');
  await expect(
    ai.save({
      ...settings,
      financeEndpoint: 'https://api.openai.com/v1',
      financeModel: 'gpt',
    })
  ).rejects.toThrow('本機或內網');
  await ai.save({
    ...(await ai.settings()),
    financeEndpoint: 'http://127.0.0.1:11434/v1',
    financeModel: 'gemma4:e4b',
  });
  // 待確認 retries: defaults, saved values and their ranges.
  expect(await ai.settings()).toMatchObject({
    financeAttempts: 3,
    financeRetryMinutes: 1,
  });
  await expect(
    ai.save({ ...(await ai.settings()), financeAttempts: 0 })
  ).rejects.toThrow('1–10');
  await expect(
    ai.save({ ...(await ai.settings()), financeRetryMinutes: 1.5 })
  ).rejects.toThrow('1–1440');
  await ai.save({
    ...(await ai.settings()),
    financeAttempts: 5,
    financeRetryMinutes: 15,
  });
  expect(await ai.settings()).toMatchObject({
    financeAttempts: 5,
    financeRetryMinutes: 15,
  });
  await ai.generate({ instruction: '記帳', context: '{}', use: 'finance' });
  await ai.generate({
    instruction: '聊天',
    context: '{}',
    use: 'finance',
    model: 'qwen3:8b',
  });
  await ai.generate({ instruction: '摘要', context: '{}' });
  expect(calls).toEqual([
    {
      url: 'http://127.0.0.1:11434/v1/chat/completions',
      auth: undefined,
      model: 'gemma4:e4b',
      reasoning: 'none',
    },
    {
      // Another model, still only on the private server, still no key.
      url: 'http://127.0.0.1:11434/v1/chat/completions',
      auth: undefined,
      model: 'qwen3:8b',
      reasoning: 'none',
    },
    {
      url: 'https://api.openai.com/v1/chat/completions',
      auth: 'Bearer secret-marker',
      model: 'local-model',
      reasoning: undefined,
    },
  ]);
});

test('generate streams the reply piece by piece when asked', async () => {
  const bodies: Record<string, unknown>[] = [];
  const sse = [
    'data: {"choices":[{"delta":{"content":"[happy] 嗨"}}]}',
    'data: {"choices":[{"delta":{"content":"，你好"},"finish_reason":"stop"}]}',
    'data: [DONE]',
    '',
  ].join('\n');
  const { ai } = await fixture(async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(sse, {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  });
  const pieces: string[] = [];
  const { text } = await ai.generate(
    { instruction: '聊天', context: '' },
    undefined,
    false,
    (piece) => pieces.push(piece)
  );
  expect(pieces).toEqual(['[happy] 嗨', '，你好']);
  expect(text).toBe('[happy] 嗨，你好');
  expect(bodies[0].stream).toBe(true);
});
