import { getCollection } from 'astro:content';
import fs from 'node:fs';
import path from 'node:path';
import type { Source } from 'fumadocs-core/source';
import { loader } from 'fumadocs-core/source';
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons';

interface MetaConfig {
  title: string;
  description?: string;
  layoutType?: 'docs' | 'home' | 'notebook' | 'flux';
  icon?: string;
  published?: boolean;
  pages?: (
    | string
    | { label: string; icon?: string }
    | { link: string; label: string; icon?: string; external?: boolean }
  )[];
  defaultOpen?: boolean;
  collapsible?: boolean;
  root?: boolean;
}

/**
 * Load meta.json from a content directory
 */
function loadMeta(contentDir: string): MetaConfig | null {
  const metaPath = path.join(
    process.cwd(),
    'src/content',
    contentDir,
    'meta.json'
  );
  try {
    if (fs.existsSync(metaPath)) {
      const content = fs.readFileSync(metaPath, 'utf-8');
      return JSON.parse(content);
    }
  } catch (error) {
    console.warn(`Failed to load meta.json from ${contentDir}:`, error);
  }
  return null;
}

/**
 * Get all content directories that have meta.json
 */
export function getContentDirectories(): string[] {
  const contentPath = path.join(process.cwd(), 'src/content');
  try {
    return fs
      .readdirSync(contentPath, { withFileTypes: true })
      .filter((dirent) => dirent.isDirectory())
      .map((dirent) => dirent.name)
      .filter((dir) => {
        const metaPath = path.join(contentPath, dir, 'meta.json');
        return fs.existsSync(metaPath);
      });
  } catch (error) {
    console.warn('Failed to read content directories:', error);
    return [];
  }
}

/**
 * Recursively find all meta.json files in a directory
 */
function findAllMetaFiles(baseDir: string, relativePath = ''): string[] {
  const results: string[] = [];
  const fullPath = path.join(baseDir, relativePath);

  try {
    const entries = fs.readdirSync(fullPath, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subPath = relativePath
          ? `${relativePath}/${entry.name}`
          : entry.name;
        const metaPath = path.join(fullPath, entry.name, 'meta.json');

        if (fs.existsSync(metaPath)) {
          results.push(subPath);
        }

        // Recursively search subdirectories
        results.push(...findAllMetaFiles(baseDir, subPath));
      }
    }
  } catch (error) {
    // Ignore errors
  }

  return results;
}

/**
 * Create a unified source from all content directories with meta.json
 */
async function createUnifiedSource(): Promise<Source> {
  const out: Source = {
    files: [],
  };

  const directories = getContentDirectories();

  for (const dir of directories) {
    const meta = loadMeta(dir);
    if (!meta) continue;

    // Check if published is false (only affects production build)
    const isDev = process.env.NODE_ENV === 'development';
    // Default is false - must explicitly set published: true to build
    if (meta.published !== true && !isDev) {
      console.log(`[source] Skipping unpublished directory: ${dir}`);
      continue;
    }

    try {
      // Use getCollection dynamically for any collection
      const pages = await getCollection(dir as any);

      // Add a meta entry for this section
      out.files.push({
        type: 'meta',
        path: `${dir}/meta.json`,
        data: {
          title: meta.title,
          description: meta.description,
          icon: meta.icon,
          pages: meta.pages as string[] | undefined, // Include pages array for separator processing
        },
      });

      // Find and add meta entries for subdirectories
      const contentPath = path.join(process.cwd(), 'src/content', dir);
      const subfolders = findAllMetaFiles(contentPath);

      for (const subfolder of subfolders) {
        const subMeta = loadMeta(`${dir}/${subfolder}`);
        if (subMeta) {
          out.files.push({
            type: 'meta',
            path: `${dir}/${subfolder}/meta.json`,
            data: {
              title: subMeta.title,
              description: subMeta.description,
              icon: subMeta.icon,
              pages: subMeta.pages as string[] | undefined,
              defaultOpen: subMeta.defaultOpen,
              collapsible: subMeta.collapsible,
            },
          });
        }
      }

      // Filter pages based on meta.pages (supports Fumadocs-style patterns)
      const metaPages = meta.pages;
      let filteredPages: any[];

      if (!metaPages || metaPages.length === 0) {
        // No pages specified, include all
        filteredPages = pages;
      } else if (metaPages.includes('*') || metaPages.includes('...')) {
        // Wildcard: include all pages
        filteredPages = pages;
      } else {
        // Filter by explicit page IDs (only process string patterns)
        filteredPages = pages.filter((page: any) => {
          const filePath = page.filePath || '';
          return metaPages.some((pattern) => {
            if (typeof pattern !== 'string') return false;
            // Extension pattern: *.org, *.mdx, *.md
            if (pattern.startsWith('*.')) {
              const ext = pattern.slice(1);
              return filePath.endsWith(ext);
            }
            // Exact match
            if (page.id === pattern) return true;
            // Folder match: if pattern is "components", include "components/accordion", etc.
            if (page.id.startsWith(`${pattern}/`)) return true;
            return false;
          });
        });
      }

      // Sort pages by date (updatedDate if available, otherwise pubDate), newest first
      const sortedPages = [...filteredPages].sort((a: any, b: any) => {
        const aDate = a.data?.updatedDate ?? a.data?.pubDate ?? new Date(0);
        const bDate = b.data?.updatedDate ?? b.data?.pubDate ?? new Date(0);
        return new Date(bDate).getTime() - new Date(aDate).getTime();
      });

      // When root: true, skip index page (it becomes the root page)
      const isRoot = meta.root === true;

      for (const page of sortedPages) {
        // Skip index page if root: true
        if (isRoot && (page.id === 'index' || page.id.endsWith('/index'))) {
          continue;
        }

        out.files.push({
          type: 'page' as const,
          path: `${dir}/${page.id}`,
          data: {
            title: page.data?.title || page.id,
            description: page.data?.description,
            // Don't inherit icon from parent meta - pages should define their own icons
          },
        });
      }
    } catch (error) {
      console.warn(`Failed to load collection ${dir}:`, error);
    }
  }

  return out;
}

export const source = loader({
  source: await createUnifiedSource(),
  baseUrl: '/',
  // Don't use lucideIconsPlugin() - icons are resolved client-side in Docs.tsx via resolveIcon()
  // This prevents React component serialization issues when passing through Astro's client:load boundary
  plugins: [],
});

/**
 * Get meta config for a specific content directory
 */
export function getMetaConfig(contentDir: string): MetaConfig | null {
  return loadMeta(contentDir);
}

/**
 * Get all meta configs
 */
export function getAllMetaConfigs(): Record<string, MetaConfig> {
  const directories = getContentDirectories();
  const configs: Record<string, MetaConfig> = {};

  for (const dir of directories) {
    const meta = loadMeta(dir);
    if (meta) {
      configs[dir] = meta;
    }
  }

  return configs;
}

/**
 * Generate sidebar tabs from meta.json files
 */
export function getSidebarTabs() {
  const directories = getContentDirectories();
  const isDev = process.env.NODE_ENV === 'development';

  return directories
    .filter((dir) => {
      const meta = loadMeta(dir);
      // Filter out unpublished directories in production
      if (meta?.published !== true && !isDev) {
        return false;
      }
      return true;
    })
    .map((dir) => {
      const meta = loadMeta(dir);
      return {
        title: meta?.title || dir,
        description: meta?.description,
        icon: meta?.icon,
        url: `/${dir}`,
      };
    });
}

/**
 * Get the Fumadocs layout type for a content directory
 * Maps meta.json layoutType to actual Fumadocs layout
 */
export function getLayoutType(
  contentDir: string
): 'docs' | 'home' | 'notebook' | 'flux' {
  const meta = loadMeta(contentDir);
  return meta?.layoutType || 'docs';
}

/**
 * Get the Astro layout component name for a content directory
 * Derived from layoutType
 */
export function getAstroLayout(contentDir: string): string {
  const meta = loadMeta(contentDir);
  const layoutType = meta?.layoutType || 'docs';

  const layoutMap: Record<string, string> = {
    docs: 'DocsLayout',
    home: 'HomeLayout',
    notebook: 'NotebookLayout',
    flux: 'FluxLayout',
  };

  return layoutMap[layoutType] || 'DocsLayout';
}
