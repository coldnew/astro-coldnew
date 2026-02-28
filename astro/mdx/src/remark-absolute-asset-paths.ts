import path from 'node:path';
import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';

/**
 * Remark plugin to convert relative asset paths to absolute paths
 * This ensures assets work correctly in both dev and production builds
 * Handles images, videos, audio, documents, fonts, etc.
 */
export function remarkAbsoluteAssetPaths() {
  return (tree: Root, file: any) => {
    visit(tree, 'image', (node: any) => {
      const url = node.url;

      // Skip external URLs, data URIs, and already absolute paths
      if (
        url.startsWith('http://') ||
        url.startsWith('https://') ||
        url.startsWith('data:') ||
        url.startsWith('/')
      ) {
        return;
      }

      // Get the file path relative to content directory
      // file.history[0] contains the full file path
      const filePath = file.history?.[0] || file.path;

      // Extract the content collection path (e.g., "blog/post-name")
      // Assuming structure: /path/to/content/blog/post-name.mdx
      const contentMatch = filePath.match(/\/content\/(.+)\.(mdx?|org)$/);

      if (contentMatch) {
        const contentPath = contentMatch[1]; // e.g., "blog/post-name"
        const contentDir = path.dirname(contentPath); // e.g., "blog"

        // Convert relative path to absolute path
        // e.g., "post-name/image.png" -> "/blog/post-name/image.png"
        node.url = `/${contentDir}/${url}`;
      }
    });
  };
}
