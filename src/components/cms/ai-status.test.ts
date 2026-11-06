import { describe, expect, it } from 'vitest';
import { type AiPublicSettings, describeAiStatus } from './ai-status';

const base: AiPublicSettings = {
  enabled: true,
  endpoint: 'https://api.openai.com/v1/chat/completions',
  model: 'gpt-test',
  hasApiKey: true,
  revision: 'r1',
  provider: 'official',
  configuration: 'configured',
  check: null,
};

describe('describeAiStatus', () => {
  it('never reports an unusable configuration as ready', () => {
    for (const configuration of [
      'disabled',
      'missing_model',
      'missing_credentials',
    ] as const) {
      const status = describeAiStatus({ ...base, configuration });
      expect(status).toMatchObject({ ready: false, needsSettings: true });
    }
    expect(
      describeAiStatus({
        ...base,
        hasApiKey: false,
        configuration: 'missing_credentials',
      }).label
    ).toBe('缺少 API 金鑰');
  });

  it('separates untested, working and failed configurations', () => {
    expect(describeAiStatus(base)).toMatchObject({
      ready: true,
      tone: 'pending',
      label: '尚未測試',
    });
    expect(
      describeAiStatus({ ...base, provider: 'local', hasApiKey: false }).detail
    ).toContain('不需要 API 金鑰');
    expect(
      describeAiStatus({
        ...base,
        check: { ok: true, code: null, at: '2026-11-06T03:00:00Z' },
      })
    ).toMatchObject({ ready: true, tone: 'ok', label: '可使用' });
    expect(
      describeAiStatus({
        ...base,
        check: { ok: false, code: 'auth_failed', at: '2026-11-06T03:00:00Z' },
      })
    ).toMatchObject({ ready: false, label: '認證失敗', needsSettings: true });
    expect(
      describeAiStatus({
        ...base,
        check: { ok: false, code: 'timeout', at: '2026-11-06T03:00:00Z' },
      })
    ).toMatchObject({ ready: true, tone: 'warning', needsSettings: false });
  });

  it('falls back for older servers without status fields', () => {
    const { configuration: _c, provider: _p, check: _k, ...legacy } = base;
    expect(describeAiStatus(legacy).ready).toBe(true);
    expect(describeAiStatus({ ...legacy, model: '' }).ready).toBe(false);
  });
});
