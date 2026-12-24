import { getCollection } from 'astro:content';
import fs from 'node:fs';
import path from 'node:path';
import {
  isPublicData,
  isPublicFile,
} from '../../scripts/content/content-policy.mjs';
import {
  generatedContentDir,
  pagesDir,
} from '../../scripts/workspace/workspace-paths.mjs';

type LayoutType = 'docs' | 'home' | 'notebook' | 'flux';

interface MetaConfig {
  title: string;
  description?: string;
  layoutType?: LayoutType;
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

export type PageTreeNode = {
  type: 'folder' | 'page' | 'separator';
  name?: string;
  title?: string;
  url?: string;
  description?: string;
  icon?: string;
  external?: boolean;
  children?: PageTreeNode[];
};

export type PageTree = {
  name: string;
  children: PageTreeNode[];
  files: PageTreeNode[];
};

type ContentEntry = {
  id: string;
  filePath?: string;
  data?: {
    title?: string;
    description?: string;
    date?: Date | string;
    updatedDate?: Date | string;
    published?: boolean;
    deletedAt?: string;
  };
};

type SectionContext = {
  dir: string;
  meta: MetaConfig;
  pagesById: Map<string, ContentEntry>;
  consumed: Set<string>;
  root: boolean;
};

function isPublished(meta: MetaConfig | null) {
  const isDev = process.env.NODE_ENV === 'development';
  return meta?.published === true || isDev;
}

function isPublishedEntry(entry: ContentEntry) {
  const isDev = process.env.NODE_ENV === 'development';
  return (
    !entry.data?.deletedAt &&
    (isDev ||
      (isPublicData(entry.data ?? {}) &&
        isPublicFile(
          path.resolve(
            entry.filePath ??
              path.join(generatedContentDir(), 'blog', `${entry.id}.mdx`)
          ),
          generatedContentDir()
        )))
  );
}

function isSeparator(value: string) {
  return value.startsWith('---') && value.endsWith('---') && value.length > 6;
}

function separatorTitle(value: string) {
  return value.replace(/^-+|-+$/g, '').trim();
}

function pageUrl(dir: string, id: string) {
  if (id === 'index') {
    return `/${dir}`;
  }
  if (id.endsWith('/index')) {
    return `/${dir}/${id.replace(/\/index$/, '')}`;
  }
  return `/${dir}/${id}`;
}

function pageSortKey(entry: ContentEntry) {
  const date = entry.data?.updatedDate ?? entry.data?.date;
  return date ? new Date(date).getTime() : 0;
}

function sortPages(entries: ContentEntry[], root: boolean) {
  return [...entries].sort((a, b) => {
    const dateDiff = pageSortKey(b) - pageSortKey(a);
    if (dateDiff !== 0) {
      return dateDiff;
    }
    if (root) {
      return a.id.localeCompare(b.id);
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Load meta.json from a content directory.
 */
function loadMeta(contentDir: string): MetaConfig | null {
  const metaPath =
    contentDir === 'blog'
      ? path.join(pagesDir(), 'meta.json')
      : path.join(process.cwd(), 'src/content', contentDir, 'meta.json');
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
 * Get all content directories that have meta.json.
 */
export function getContentDirectories(): string[] {
  const contentPath = path.join(process.cwd(), 'src/content');
  const blog = fs.existsSync(path.join(pagesDir(), 'meta.json'))
    ? ['blog']
    : [];
  try {
    const other = fs
      .readdirSync(contentPath, { withFileTypes: true })
      .filter((dirent) => dirent.isDirectory())
      .map((dirent) => dirent.name)
      .filter((dir) => {
        const metaPath = path.join(contentPath, dir, 'meta.json');
        return fs.existsSync(metaPath);
      });
    return [...new Set([...blog, ...other])];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      console.warn('Failed to read content directories:', error);
    return blog;
  }
}

function createPageNode(dir: string, page: ContentEntry): PageTreeNode {
  return {
    type: 'page',
    name: page.id,
    title: page.data?.title || page.id,
    description: page.data?.description,
    url: pageUrl(dir, page.id),
  };
}

function takePage(ctx: SectionContext, id: string): PageTreeNode | null {
  const page = ctx.pagesById.get(id);
  if (!page) {
    return null;
  }
  ctx.consumed.add(id);
  return createPageNode(ctx.dir, page);
}

function takeFolder(
  ctx: SectionContext,
  folderId: string
): PageTreeNode | null {
  const subMeta = loadMeta(`${ctx.dir}/${folderId}`);
  const childEntries = [...ctx.pagesById.values()].filter((page) =>
    page.id.startsWith(`${folderId}/`)
  );

  if (!subMeta && childEntries.length === 0) {
    return null;
  }

  const childCtx: SectionContext = {
    ...ctx,
    meta: subMeta ?? { title: folderId, pages: ['...'] },
    consumed: new Set<string>(),
    root: false,
  };
  const children = buildNodes(childCtx, `${folderId}/`);

  for (const childId of childCtx.consumed) {
    ctx.consumed.add(childId);
  }

  return {
    type: 'folder',
    name: folderId,
    title: subMeta?.title ?? folderId,
    description: subMeta?.description,
    icon: subMeta?.icon,
    url: pageUrl(ctx.dir, `${folderId}/index`),
    children,
  };
}

function takeWildcard(ctx: SectionContext, prefix = ''): PageTreeNode[] {
  const entries = sortPages(
    [...ctx.pagesById.values()].filter((page) => {
      if (ctx.consumed.has(page.id)) {
        return false;
      }
      if (ctx.root && (page.id === 'index' || page.id.endsWith('/index'))) {
        return false;
      }
      return prefix ? page.id.startsWith(prefix) : true;
    }),
    ctx.root
  );

  return entries.map((page) => {
    ctx.consumed.add(page.id);
    return createPageNode(ctx.dir, page);
  });
}

function buildNodes(ctx: SectionContext, prefix = ''): PageTreeNode[] {
  const nodes: PageTreeNode[] = [];
  const patterns = ctx.meta.pages?.length ? ctx.meta.pages : ['...'];

  for (const pattern of patterns) {
    if (typeof pattern !== 'string') {
      if ('link' in pattern) {
        nodes.push({
          type: 'page',
          name: pattern.label,
          title: pattern.label,
          icon: pattern.icon,
          url: pattern.link,
          external: pattern.external,
        });
      }
      continue;
    }

    if (isSeparator(pattern)) {
      nodes.push({
        type: 'separator',
        name: separatorTitle(pattern),
        title: separatorTitle(pattern),
      });
      continue;
    }

    if (pattern === '...' || pattern === '*') {
      nodes.push(...takeWildcard(ctx, prefix));
      continue;
    }

    if (pattern.startsWith('*.')) {
      const ext = pattern.slice(1);
      const matches = sortPages(
        [...ctx.pagesById.values()].filter(
          (page) =>
            !ctx.consumed.has(page.id) &&
            page.id.startsWith(prefix) &&
            page.filePath?.endsWith(ext)
        ),
        ctx.root
      );
      for (const page of matches) {
        ctx.consumed.add(page.id);
        nodes.push(createPageNode(ctx.dir, page));
      }
      continue;
    }

    const id = prefix ? `${prefix}${pattern}` : pattern;
    const pageNode = takePage(ctx, id);
    if (pageNode) {
      nodes.push(pageNode);
      continue;
    }

    const folderNode = takeFolder(ctx, id);
    if (folderNode) {
      nodes.push(folderNode);
    }
  }

  return nodes;
}

async function createPageTree(): Promise<PageTree> {
  const children: PageTreeNode[] = [];
  const directories = getContentDirectories();

  for (const dir of directories) {
    const meta = loadMeta(dir);
    if (!meta || !isPublished(meta)) {
      if (meta) {
        console.log(`[source] Skipping unpublished directory: ${dir}`);
      }
      continue;
    }

    try {
      const pages = (
        (await getCollection(dir as never)) as ContentEntry[]
      ).filter(isPublishedEntry);
      const pagesById = new Map(pages.map((page) => [page.id, page]));
      const ctx: SectionContext = {
        dir,
        meta,
        pagesById,
        consumed: new Set<string>(),
        root: meta.root === true,
      };

      children.push({
        type: 'folder',
        name: dir,
        title: meta.title,
        description: meta.description,
        icon: meta.icon,
        url: `/${dir}`,
        children: buildNodes(ctx),
      });
    } catch (error) {
      console.warn(`Failed to load collection ${dir}:`, error);
    }
  }

  return {
    name: 'root',
    children,
    files: children,
  };
}

const pageTree = await createPageTree();

export const source = {
  getPageTree(): PageTree {
    return pageTree;
  },
};

/**
 * Get meta config for a specific content directory.
 */
export function getMetaConfig(contentDir: string): MetaConfig | null {
  return loadMeta(contentDir);
}

/**
 * Get all meta configs.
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
 * Generate sidebar tabs from meta.json files.
 */
export function getSidebarTabs() {
  const directories = getContentDirectories();

  return directories
    .filter((dir) => isPublished(loadMeta(dir)))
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

export function getLayoutType(contentDir: string): LayoutType {
  const meta = loadMeta(contentDir);
  return meta?.layoutType || 'docs';
}

export function getAstroLayout(contentDir: string): string {
  const meta = loadMeta(contentDir);
  const layoutType = meta?.layoutType || 'docs';

  const layoutMap: Record<LayoutType, string> = {
    docs: 'DocsLayout',
    home: 'HomeLayout',
    notebook: 'NotebookLayout',
    flux: 'FluxLayout',
  };

  return layoutMap[layoutType] || 'DocsLayout';
}
