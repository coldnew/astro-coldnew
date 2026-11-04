import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatedContentDir } from './workspace-paths.mjs';

/** The generated directory contains only manifest-selected, immutable assets. */
export async function copyPublishedAssets(output) {
  const destination = output instanceof URL ? fileURLToPath(output) : output;
  await mkdir(path.join(destination, 'blog'), { recursive: true });
  try {
    await cp(
      path.join(generatedContentDir(), 'blog/_assets'),
      path.join(destination, 'blog/_assets'),
      { recursive: true }
    );
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
