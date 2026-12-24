import { mkdir, mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';

// Verification servers run on temporary workspaces. Even with deploy enabled
// they must never get a deployer: a publish there would put test content on
// the public site.
test('a server on temporary directories never deploys, even when asked to', async () => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'deploy-gate-'))
  );
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
    deploy: true,
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => res.writeHead(404).end());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    const origin = `http://127.0.0.1:${address.port}`;
    expect((await fetch(`${origin}/api/workspace/deploy`)).status).toBe(404);
    const post = await fetch(`${origin}/api/workspace/deploy`, {
      method: 'POST',
      headers: { Origin: origin },
    });
    expect(post.status).toBe(404);
    await expect(stat(path.join(root, '.generated'))).rejects.toThrow();
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await api.close();
    await rm(root, { recursive: true, force: true });
  }
});
