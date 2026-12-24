import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { expect, test } from 'vitest';
import { startApi } from './api/route-harness';

/** Runs the stdio MCP server against a notes API and calls one tool at a time. */
function mcp(base: string) {
  const child = spawn(process.execPath, ['scripts/mcp-server.mjs'], {
    env: { ...process.env, NOTES_BASE_URL: base },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = readline.createInterface({ input: child.stdout });
  const waiting = new Map<number, (value: any) => void>();
  lines.on('line', (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message.result);
  });
  let id = 0;
  return {
    call: (name: string, args: object) =>
      new Promise<{ isError: boolean; text: string }>((resolve) => {
        waiting.set(++id, (result) =>
          resolve({ isError: result.isError, text: result.content[0].text })
        );
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`
        );
      }),
    stop: () => child.kill(),
  };
}

test('save_page edits only from the revision the agent read', async () => {
  const f = await startApi({
    files: { 'draft.mdx': '---\nid: draft\ntitle: 草稿\n---\n原文。\n' },
  });
  const client = mcp(`http://${f.host}`);
  try {
    const read = JSON.parse(
      (await client.call('get_page', { path: 'draft.mdx' })).text
    );
    const revision = read.post.revision;
    expect(
      (
        await client.call('save_page', {
          path: 'draft.mdx',
          markdown: '無版本。\n',
        })
      ).isError
    ).toBe(true);
    const saved = await client.call('save_page', {
      path: 'draft.mdx',
      revision,
      markdown: '代理新文。\n',
    });
    expect(saved.isError).toBe(false);
    // Saving again from the same, now stale, read is refused.
    const stale = await client.call('save_page', {
      path: 'draft.mdx',
      revision,
      markdown: '覆蓋。\n',
    });
    expect(stale.isError).toBe(true);
    const after = JSON.parse(
      (await client.call('get_page', { path: 'draft.mdx' })).text
    );
    expect(after.post.markdown).toBe('代理新文。\n');
    expect(after.post.frontmatter.title).toBe('草稿');
  } finally {
    client.stop();
  }
});
