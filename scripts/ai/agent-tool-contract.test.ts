import { describe, expect, it } from 'vitest';
import { ContentError } from '../content/content-errors.mjs';
import {
  limitToolOutput,
  looksLikeTextToolCall,
  runContracted,
  TOOL_CONTRACTS,
  unverifiedClaims,
} from './agent-tool-contract.mjs';

const offered = new Set(['read_note', 'edit_note', 'inspect_site']);
const fast = {
  ...TOOL_CONTRACTS,
  read_note: { ...TOOL_CONTRACTS.read_note, timeoutMs: 20 },
  edit_note: { ...TOOL_CONTRACTS.edit_note, timeoutMs: 20 },
};

describe('tool contracts', () => {
  it('covers every agent tool with a scope, access, timeout and limit', () => {
    for (const [name, terms] of Object.entries(TOOL_CONTRACTS)) {
      expect(terms.timeoutMs, name).toBeGreaterThan(0);
      expect(terms.outputLimit, name).toBeGreaterThan(1000);
      expect(terms.source, name).toBeTruthy();
    }
  });

  it('refuses tools that were not offered or have no contract', async () => {
    let ran = false;
    for (const name of ['clone_repo', 'rm_rf']) {
      const { result, run } = await runContracted({
        name,
        offered,
        context: {},
        run: async () => {
          ran = true;
        },
      });
      expect(result.code).toBe('tool_not_available');
      expect(result.error).toContain('未執行');
      expect(run.outcome).toBe('rejected');
    }
    expect(ran).toBe(false);
  });

  it('records ok, error, proposed and ContentError results', async () => {
    const context = {};
    const ok = await runContracted({
      name: 'read_note',
      offered,
      context,
      run: async () => ({ id: 'a' }),
    });
    expect(ok.run).toMatchObject({
      tool: 'read_note',
      scope: 'notes',
      access: 'read',
      outcome: 'ok',
    });
    const failed = await runContracted({
      name: 'read_note',
      offered,
      context,
      run: async () => ({ error: '找不到' }),
    });
    expect(failed.run.outcome).toBe('error');
    const proposed = await runContracted({
      name: 'edit_note',
      offered,
      context,
      run: async () => ({ ok: true, proposed: true }),
    });
    expect(proposed.run).toMatchObject({ outcome: 'ok', proposed: true });
    const rejected = await runContracted({
      name: 'edit_note',
      offered,
      context,
      run: async () => {
        throw new ContentError('不合法的 MDX', 400);
      },
    });
    expect(rejected).toMatchObject({
      result: { error: '不合法的 MDX' },
      run: { outcome: 'error' },
    });
  });

  it('times out a tool, aborting its signal; a write is reported as unknown', async () => {
    const context: { signal?: AbortSignal } = {};
    let seen: AbortSignal | undefined;
    const read = await runContracted({
      name: 'read_note',
      offered,
      context,
      contracts: fast,
      run: () => {
        seen = context.signal;
        return new Promise(() => {});
      },
    });
    expect(read.run.outcome).toBe('timeout');
    expect(read.result.error).toBe('timeout');
    expect(seen?.aborted).toBe(true);
    expect(context.signal).toBeUndefined();
    const write = await runContracted({
      name: 'edit_note',
      offered,
      context,
      contracts: fast,
      run: () => new Promise(() => {}),
    });
    expect(write.result).toMatchObject({
      error: 'timeout',
      outcome: 'unknown',
    });
    expect(write.result.message).toContain('不要告訴使用者已完成');
  });

  it('cancelling the answer ends the turn and records the run', async () => {
    const parent = new AbortController();
    const context = { signal: parent.signal };
    const pending = runContracted({
      name: 'inspect_site',
      offered,
      context,
      run: () =>
        new Promise((_, reject) =>
          context.signal.addEventListener('abort', () =>
            reject(new Error('aborted'))
          )
        ),
    });
    parent.abort();
    const error = await pending.catch((reason) => reason);
    expect(error.message).toBe('aborted');
    expect(error.toolRun.outcome).toBe('cancelled');
    expect(context.signal).toBe(parent.signal);
    await expect(
      runContracted({ name: 'read_note', offered, context, run: async () => 1 })
    ).rejects.toThrow();
  });

  it('caps output as valid JSON with a truncation notice', () => {
    const small = limitToolOutput({ a: 1 }, 100);
    expect(small).toEqual({ text: '{"a":1}', bytes: 7, truncated: false });
    const big = limitToolOutput({ markdown: '"中文"\n'.repeat(5000) }, 2000);
    expect(big.truncated).toBe(true);
    expect(big.text.length).toBeLessThanOrEqual(2000);
    const parsed = JSON.parse(big.text);
    expect(parsed).toMatchObject({ truncated: true, limit: 2000 });
    expect(parsed.preview.length).toBeGreaterThan(100);
  });

  it('spots tool calls written as text', () => {
    expect(looksLikeTextToolCall('<tool_call>{"name":"x"}</tool_call>')).toBe(
      true
    );
    expect(
      looksLikeTextToolCall('{"name": "clone_repo", "arguments": {}}')
    ).toBe(true);
    expect(looksLikeTextToolCall('inspect_site({"path": "/app"})')).toBe(true);
    expect(looksLikeTextToolCall('我可以幫你用 inspect_site 看畫面。')).toBe(
      false
    );
  });

  it('flags claimed actions without a successful run', () => {
    expect(unverifiedClaims('我已經複製了這個 repo。', [])).toHaveLength(1);
    expect(
      unverifiedClaims('我已經複製了這個 repo。', [
        { tool: 'clone_repo', outcome: 'ok', ms: 1 },
      ])
    ).toEqual([]);
    expect(
      unverifiedClaims('已截圖，畫面如下', [
        { tool: 'inspect_site', outcome: 'timeout', ms: 1 },
      ])
    ).toHaveLength(1);
    // A proposal is not a modification.
    expect(
      unverifiedClaims('我已修改這篇筆記。', [
        { tool: 'edit_note', outcome: 'ok', ms: 1, proposed: true },
      ])
    ).toHaveLength(1);
    expect(unverifiedClaims('我已提出修改，請檢視後套用。', [])).toEqual([]);
  });
});
