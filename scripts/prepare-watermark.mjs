import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = path.resolve('.generated/watermark');
const revision = '4c60b9fdb4125fca3001f0803e6890a6b55371ac';
const models = {
  'encoder_P.onnx':
    '053441c9c9f05fc158ccba71c610d9d58fcd2c82d1912bf0ffcee988cf2f74c8',
  'decoder_P.onnx':
    'be6d7c33f8a7b376f179e75f3f7c58ff816a9ac7bb6d37fd0a729a635f624c35',
};

export async function prepareWatermark() {
  const binary = path.join(root, 'bin/trustmark');
  const installed = await readFile(path.join(root, 'source'), 'utf8').catch(
    () => ''
  );
  if (
    installed !== revision ||
    !(await access(binary).then(
      () => true,
      () => false
    ))
  ) {
    await mkdir(root, { recursive: true });
    await run(
      'rtk',
      [
        'proxy',
        'cargo',
        'install',
        '--locked',
        '--git',
        'https://github.com/adobe/trustmark',
        '--rev',
        revision,
        '--root',
        root,
        'trustmark-cli',
        '--force',
      ],
      { maxBuffer: 10 * 1024 * 1024 }
    );
    await writeFile(path.join(root, 'source'), revision);
  }
  await mkdir(path.join(root, 'models'), { recursive: true });
  for (const [name, expected] of Object.entries(models)) {
    const target = path.join(root, 'models', name);
    const saved = await readFile(target).catch(() => null);
    if (saved && createHash('sha256').update(saved).digest('hex') === expected)
      continue;
    const response = await fetch(
      `https://cai-watermark.adobe.net/watermarking/trustmark-models/${name}`
    );
    if (!response.ok)
      throw new Error(
        `TrustMark model download failed: ${name} (${response.status})`
      );
    const bytes = Buffer.from(await response.arrayBuffer());
    if (
      bytes.length > 100 * 1024 * 1024 ||
      createHash('sha256').update(bytes).digest('hex') !== expected
    )
      throw new Error(`TrustMark model checksum mismatch: ${name}`);
    const temporary = `${target}.tmp`;
    await writeFile(temporary, bytes);
    await rename(temporary, target);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await prepareWatermark();
