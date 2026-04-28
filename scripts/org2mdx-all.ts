#!/usr/bin/env npx tsx
/**
 * Convert all .org files in src/content/blog to .mdx files in cache/mdx.
 * Also copies original .org files to cache/org.
 * Resource folders (same name as the .org file, without extension) are copied alongside.
 *
 * Usage:
 *   npx tsx scripts/org2mdx-all.ts
 *   # or via npm script:
 *   npm run org2mdx:all
 */

import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { convertOrgToMdx } from '../astro/org/src/core/index.js';

const SRC_DIR = 'src/content/blog';
const OUT_MDX_DIR = 'cache/mdx';
const OUT_ORG_DIR = 'cache/org';

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function copyDirRecursive(src: string, dest: string): Promise<void> {
  await mkdir(dest, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = join(src, entry.name);
    const destPath = join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else {
      await copyFile(srcPath, destPath);
    }
  }
}

async function main() {
  await mkdir(OUT_MDX_DIR, { recursive: true });
  await mkdir(OUT_ORG_DIR, { recursive: true });

  const entries = await readdir(SRC_DIR, { withFileTypes: true });
  const orgFiles = entries
    .filter((e) => e.isFile() && extname(e.name) === '.org')
    .map((e) => e.name);

  console.log(`Found ${orgFiles.length} .org files in ${SRC_DIR}`);

  let ok = 0;
  let fail = 0;

  for (const orgFile of orgFiles) {
    const stem = basename(orgFile, '.org');
    const srcOrgPath = join(SRC_DIR, orgFile);
    const outMdxPath = join(OUT_MDX_DIR, `${stem}.mdx`);
    const outOrgPath = join(OUT_ORG_DIR, orgFile);

    try {
      const orgContent = await readFile(srcOrgPath, 'utf-8');
      const { frontmatter, markdown } = await convertOrgToMdx(
        orgContent,
        orgFile
      );
      await writeFile(outMdxPath, frontmatter + markdown, 'utf-8');
      await copyFile(srcOrgPath, outOrgPath);

      const resourceDir = join(SRC_DIR, stem);
      if (await exists(resourceDir)) {
        const outResourceDir = join(OUT_MDX_DIR, stem);
        await copyDirRecursive(resourceDir, outResourceDir);
        console.log(`  ✓ ${orgFile}  (+ resources)`);
      } else {
        console.log(`  ✓ ${orgFile}`);
      }

      ok++;
    } catch (err) {
      console.error(
        `  ✗ ${orgFile}: ${err instanceof Error ? err.message : String(err)}`
      );
      fail++;
    }
  }

  console.log(`\nDone: ${ok} converted, ${fail} failed → ${OUT_MDX_DIR}`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
