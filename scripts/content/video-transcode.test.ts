import { execFileSync } from 'node:child_process';
import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { transcodeArgs, transcodeVideo } from './video-transcode.mjs';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test('arguments make a faststart H.264 mp4 no larger than 1920px', () => {
  const args = transcodeArgs('in.mov', 'out.mp4', 'libx264');
  expect(args).toContain('+faststart');
  expect(args.join(' ')).toContain('min(1920,iw)');
  expect(args.at(-1)).toBe('out.mp4');
});

test('a small mp4 is kept as it is', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'vt-'));
  const file = path.join(dir, 'a.mp4');
  writeFileSync(file, Buffer.alloc(1000));
  expect(await transcodeVideo(file, '.mp4')).toBeNull();
  expect(await transcodeVideo(file, '.webm')).toBeNull();
});

test.skipIf(!hasFfmpeg)(
  'a portrait .mov becomes a playable mp4',
  async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'vt-'));
    const input = path.join(dir, 'clip.mov');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=1080x2400:rate=30:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=1',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-shortest',
      input,
    ]);
    const bytes = await transcodeVideo(input, '.mov');
    expect(bytes).not.toBeNull();
    const out = path.join(dir, 'out.mp4');
    writeFileSync(out, bytes as Buffer);
    const probe = execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,pix_fmt',
      '-of',
      'csv=p=0',
      out,
    ])
      .toString()
      .trim();
    expect(probe).toMatch(/^h264,\d+,1920,yuv420p$/);
    expect(statSync(out).size).toBeGreaterThan(0);
  },
  120_000
);
