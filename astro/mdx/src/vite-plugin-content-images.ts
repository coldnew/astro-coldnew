import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { Plugin } from 'vite';
import {
  isPublicData,
  isPublicFile,
} from '../../../scripts/content/content-policy.mjs';

/**
 * Vite plugin to serve assets from content directories and copy them to dist during build
 * This allows relative asset paths in MDX files to work correctly without polluting public/
 * Handles images, videos, audio, documents, fonts, etc.
 */
export function vitePluginContentImages(
  options: { contentDir?: string } = {}
): Plugin {
  let root: string;
  let outDir: string;
  let contentDir: string;
  let isBuild = false;

  const ASSET_EXTENSIONS = [
    // Images
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.svg',
    '.webp',
    '.avif',
    '.ico',
    // Videos
    '.mp4',
    '.webm',
    '.ogv',
    '.mov',
    // Audio
    '.mp3',
    '.wav',
    '.oga',
    '.m4a',
    // Documents
    '.pdf',
    '.zip',
    '.tar',
    '.gz',
    '.fzz',
    // Fonts
    '.woff',
    '.woff2',
    '.ttf',
    '.otf',
    '.eot',
  ];

  const isAssetFile = (file: string): boolean => {
    const ext = path.extname(file).toLowerCase();
    return ASSET_EXTENSIONS.includes(ext);
  };

  const isUnpublishedContentRoot = (dir: string): boolean => {
    const metaPath = path.join(dir, 'meta.json');

    if (!fs.existsSync(metaPath)) {
      return false;
    }

    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as {
        published?: boolean;
      };

      return meta.published === false;
    } catch {
      return false;
    }
  };

  const copyAssetToDist = (sourcePath: string) => {
    const relativePath = path.relative(contentDir, sourcePath);
    const destPath = path.join(outDir, relativePath);

    // Create destination directory if it doesn't exist
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    // Copy the file
    fs.copyFileSync(sourcePath, destPath);
    console.log(`[content-assets] Copied to dist: ${relativePath}`);
  };

  const copyContentAssetsToDist = () => {
    if (!fs.existsSync(contentDir)) {
      return;
    }

    // Copy only assets explicitly referenced by public documents. Private attachments
    // must not leak merely because their parent collection is public.
    const walkDir = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const filePath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!isUnpublishedContentRoot(filePath)) walkDir(filePath);
        } else if (
          /\.mdx?$/.test(entry.name) &&
          isPublicFile(filePath, contentDir)
        ) {
          const raw = fs.readFileSync(filePath, 'utf8');
          if (!isPublicData(matter(raw).data)) continue;
          const candidates = raw.matchAll(
            /(?:\]\(|["']|:\s+)([^\s"'<>)]+)(?:["')]|$)/gm
          );
          for (const match of candidates) {
            let url: string;
            try {
              url = decodeURIComponent(match[1].split(/[?#]/)[0]);
            } catch {
              continue;
            }
            if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
            const asset = url.startsWith('/')
              ? path.resolve(contentDir, `.${url}`)
              : path.resolve(path.dirname(filePath), url);
            if (
              !asset.startsWith(`${contentDir}${path.sep}`) ||
              !isAssetFile(asset)
            )
              continue;
            if (
              fs.existsSync(asset) &&
              fs.statSync(asset).isFile() &&
              isPublicFile(asset, contentDir)
            ) {
              copyAssetToDist(asset);
            }
          }
        }
      }
    };

    walkDir(contentDir);
  };

  return {
    name: 'vite-plugin-content-assets',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      contentDir = options.contentDir
        ? path.resolve(options.contentDir)
        : path.resolve(root, 'content');
      isBuild = config.command === 'build';
    },
    closeBundle() {
      // Copy assets to dist after build completes
      if (isBuild) {
        copyContentAssetsToDist();
      }
    },
  };
}
