import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Vite plugin to serve assets from content directories and copy them to dist during build
 * This allows relative asset paths in MDX files to work correctly without polluting public/
 * Handles images, videos, audio, documents, fonts, etc.
 */
export function vitePluginContentImages(): Plugin {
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

    const walkDir = (dir: string) => {
      const files = fs.readdirSync(dir);

      for (const file of files) {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);

        if (stat.isDirectory()) {
          if (isUnpublishedContentRoot(filePath)) {
            continue;
          }

          walkDir(filePath);
        } else if (isAssetFile(filePath)) {
          copyAssetToDist(filePath);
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
      contentDir = path.resolve(root, 'content');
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
