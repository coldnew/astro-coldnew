// Bootstrap without a shell: subsequent CLI commands are all prefixed with rtk.
const { createHash } = require('node:crypto');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
module.exports = async ({ core }) => {
  const response = await fetch('https://github.com/rtk-ai/rtk/releases/download/v0.30.1/rtk-x86_64-unknown-linux-musl.tar.gz', { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`rtk download failed: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(archive).digest('hex') !== '76aba547faf3c7210f2cdf145078e69e46fb5e5d9e29c2e04067c15c372bf4d7') throw new Error('rtk archive checksum mismatch');
  const tar = gunzipSync(archive);
  let binary;
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const name = header.subarray(0, 100).toString().replace(/\0.*$/, '');
    const size = Number.parseInt(header.subarray(124, 136).toString().replace(/\0.*$/, '').trim(), 8);
    if (!Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length) throw new Error('Invalid pinned rtk archive');
    if (path.posix.basename(name) === 'rtk' && [0, 48].includes(header[156])) {
      if (binary) throw new Error('Duplicate rtk binary');
      binary = tar.subarray(offset + 512, offset + 512 + size);
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (!binary?.length) throw new Error('Missing rtk binary');
  const directory = path.join(process.env.RUNNER_TEMP, 'rtk-bin');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, 'rtk'), binary, { mode: 0o755 });
  core.addPath(directory);
};
