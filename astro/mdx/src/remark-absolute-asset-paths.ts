import fs from 'node:fs';
import path from 'node:path';
import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';

function isExternalUrl(url: string) {
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('data:') ||
    url.startsWith('mailto:') ||
    url.startsWith('tel:') ||
    url.startsWith('#') ||
    url.startsWith('/')
  );
}

function normalizeAssetUrl(url: string, file: any) {
  if (!url || isExternalUrl(url)) {
    return url;
  }

  const filePath = file.history?.[0] || file.path;
  const contentMatch = filePath.match(/^(.*\/content)\/(.+)\.(mdx?|org)$/);
  if (!contentMatch) {
    return url;
  }

  const [, contentRoot] = contentMatch;
  const [urlWithoutHash, hash = ''] = url.split('#');
  const [pathname, search = ''] = urlWithoutHash.split('?');

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    decodedPathname = pathname;
  }

  const sourceDir = path.dirname(filePath);
  const targetPath = path.resolve(sourceDir, decodedPathname);
  const relativePath = path.relative(contentRoot, targetPath);

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return url;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    return url;
  }

  const normalizedPath = relativePath.split(path.sep).join('/');
  const query = search ? `?${search}` : '';
  const fragment = hash ? `#${hash}` : '';
  return `/${normalizedPath}${query}${fragment}`;
}

/**
 * Remark plugin to convert relative asset paths to absolute paths
 * This ensures assets work correctly in both dev and production builds
 * Handles images, videos, audio, documents, fonts, etc.
 */
export function remarkAbsoluteAssetPaths() {
  return (tree: Root, file: any) => {
    visit(tree, ['image', 'link'], (node: any) => {
      node.url = normalizeAssetUrl(node.url, file);
    });
  };
}
