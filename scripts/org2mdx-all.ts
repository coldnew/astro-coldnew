#!/usr/bin/env npx tsx
/**
 * Convert .org files to .mdx files in batch.
 * Also copies original .org files to an archive directory.
 * Resource folders (same name as the .org file, without extension) are copied
 * alongside when writing to an output directory.
 *
 * Usage:
 *   npx tsx scripts/org2mdx-all.ts
 *   npx tsx scripts/org2mdx-all.ts --source src/content/drafts --in-place
 *   npx tsx scripts/org2mdx-all.ts --source src/content/blog --out cache/mdx
 *   # or via npm script:
 *   npm run org2mdx:all
 */

import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, extname, join, relative } from 'node:path';
import { convertOrgToMdx } from '../astro/org/src/core/index.js';

type Options = {
  sourceDir: string;
  outMdxDir: string;
  outOrgDir: string;
  inPlace: boolean;
};

function parseArgs(args: string[]): Options {
  const options: Options = {
    sourceDir: 'src/content/blog',
    outMdxDir: 'cache/mdx',
    outOrgDir: 'cache/org',
    inPlace: false,
  };

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    const next = args[index + 1];

    if (arg === '--source' && next) {
      options.sourceDir = next;
      index++;
    } else if (arg === '--out' && next) {
      options.outMdxDir = next;
      index++;
    } else if (arg === '--archive' && next) {
      options.outOrgDir = next;
      index++;
    } else if (arg === '--in-place') {
      options.inPlace = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage:
  npx tsx scripts/org2mdx-all.ts [--source DIR] [--out DIR] [--archive DIR] [--in-place]

Defaults:
  --source src/content/blog
  --out cache/mdx
  --archive cache/org

Use --in-place to write .mdx next to each .org file.`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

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

function cleanupGeneratedMdx(content: string): string {
  return content
    .replace(/\\`/g, '`')
    .replace(/\\\*/g, '*')
    .replace(/\n{3,}/g, '\n\n');
}

async function collectOrgFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectOrgFiles(entryPath)));
    } else if (entry.isFile() && extname(entry.name) === '.org') {
      files.push(entryPath);
    }
  }

  return files;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (!options.inPlace) {
    await mkdir(options.outMdxDir, { recursive: true });
  }
  await mkdir(options.outOrgDir, { recursive: true });

  const orgFiles = await collectOrgFiles(options.sourceDir);

  console.log(`Found ${orgFiles.length} .org files in ${options.sourceDir}`);

  let ok = 0;
  let fail = 0;

  for (const srcOrgPath of orgFiles) {
    const relativeOrgPath = relative(options.sourceDir, srcOrgPath);
    const relativeDir = dirname(relativeOrgPath);
    const orgFile = basename(srcOrgPath);
    const stem = basename(srcOrgPath, '.org');
    const outMdxPath = options.inPlace
      ? join(dirname(srcOrgPath), `${stem}.mdx`)
      : join(options.outMdxDir, relativeDir, `${stem}.mdx`);
    const outOrgPath = join(options.outOrgDir, relativeOrgPath);

    try {
      const orgContent = await readFile(srcOrgPath, 'utf-8');
      const { frontmatter, markdown } = await convertOrgToMdx(
        orgContent,
        orgFile
      );
      await mkdir(dirname(outMdxPath), { recursive: true });
      await mkdir(dirname(outOrgPath), { recursive: true });
      await writeFile(
        outMdxPath,
        cleanupGeneratedMdx(frontmatter + markdown),
        'utf-8'
      );
      await copyFile(srcOrgPath, outOrgPath);

      const resourceDir = join(dirname(srcOrgPath), stem);
      if (!options.inPlace && (await exists(resourceDir))) {
        const outResourceDir = join(options.outMdxDir, relativeDir, stem);
        await copyDirRecursive(resourceDir, outResourceDir);
        console.log(`  ✓ ${relativeOrgPath}  (+ resources)`);
      } else {
        console.log(`  ✓ ${relativeOrgPath}`);
      }

      ok++;
    } catch (err) {
      console.error(
        `  ✗ ${orgFile}: ${err instanceof Error ? err.message : String(err)}`
      );
      fail++;
    }
  }

  const target = options.inPlace ? options.sourceDir : options.outMdxDir;
  console.log(`\nDone: ${ok} converted, ${fail} failed → ${target}`);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
