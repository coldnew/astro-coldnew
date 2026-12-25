// @ts-check
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Uploads that are re-encoded: iPhone .mov (often HEVC/HDR) and large mp4s. */
export const TRANSCODE_EXTENSIONS = new Set(['.mov', '.m4v', '.mp4']);

/** Videos already this small are kept as they are. */
const SMALL_MP4 = 10 * 1024 * 1024;

/**
 * ffmpeg arguments: H.264 + AAC mp4, longest side at most 1920 px, 8-bit
 * colour any browser plays, moov atom first so playback starts before the
 * whole file arrives.
 *
 * @param {string} input
 * @param {string} output
 * @param {string} encoder
 */
export function transcodeArgs(input, output, encoder) {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    input,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    "scale='if(gte(iw,ih),min(1920,iw),-2)':'if(gte(iw,ih),-2,min(1920,ih))',format=yuv420p",
    '-c:v',
    encoder,
    ...(encoder === 'libx264'
      ? ['-preset', 'veryfast', '-crf', '24']
      : ['-b:v', '5M']),
    '-tag:v',
    'avc1',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    output,
  ];
}

/**
 * A browser-friendly mp4 of the video at `input`, or null to keep the
 * original (already small, ffmpeg missing or failing, or no smaller result).
 *
 * @param {string} input
 * @param {string} extension lower-case, with the dot
 * @returns {Promise<Buffer | null>}
 */
export async function transcodeVideo(input, extension) {
  if (!TRANSCODE_EXTENSIONS.has(extension)) return null;
  const size = (await stat(input)).size;
  if (extension === '.mp4' && size <= SMALL_MP4) return null;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'notes-video-'));
  const output = path.join(dir, 'out.mp4');
  try {
    // Hardware encoder on macOS; libx264 elsewhere or if it fails.
    for (const encoder of process.platform === 'darwin'
      ? ['h264_videotoolbox', 'libx264']
      : ['libx264'])
      try {
        await run('ffmpeg', transcodeArgs(input, output, encoder), {
          timeout: 10 * 60 * 1000,
        });
        const bytes = await readFile(output);
        // A .mov is always converted (HEVC .mov does not play in Chrome).
        return extension === '.mov' || bytes.length < size ? bytes : null;
      } catch {}
    // shortcut: without a working ffmpeg the original is kept, install ffmpeg to convert.
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
