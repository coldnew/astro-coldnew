import { FrameworkProvider, usePathname } from 'fumadocs-core/framework';
import type { Folder, Item, Root } from 'fumadocs-core/page-tree';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { DocsPage, type DocsPageProps } from 'fumadocs-ui/layouts/docs/page';
import { RootProvider } from 'fumadocs-ui/provider/base';
import type { ReactNode } from 'react';
import { resolveIcon } from '../lib/icons';
import { PagefindSearchDialog } from './PagefindSearch';

interface DocsProps {
  tree: Root;
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
  page?: DocsPageProps;
  disableBreadcrumb?: boolean;
  disableFooter?: boolean;
  sidebarTabs?: Array<{
    title: string;
    url: string;
    icon?: ReactNode | string;
    description?: string;
  }>;
  contentSections?: string[];
}

function filterTreeBySection(tree: Root, section: string): Root {
  if (!section) return tree;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const treeAny = tree as any;
  const files = treeAny.files ?? treeAny.children ?? [];
  if (!Array.isArray(files) || files.length === 0) {
    return tree;
  }

  const filteredFiles: (Folder | Item)[] = [];
  const sectionLower = section.toLowerCase();

  for (const file of files) {
    if (!file) continue;

    if (file.type === 'folder' || file.type === 'meta') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const folder = file as any;
      const folderName = folder.name?.toLowerCase() ?? '';

      // Only include the folder that matches the current section
      // Match by folder name, $id, or URL
      if (
        folderName === sectionLower ||
        folder.$id?.toLowerCase() === sectionLower ||
        folder.url?.toLowerCase() === `/${section}`
      ) {
        // Include all children, flattening nested folders
        const children = folder.children ?? [];
        for (const child of children) {
          if (child.type === 'folder') {
            // Recursively flatten nested folders - extract their children
            const nestedChildren = (child as any).children ?? [];
            for (const nestedChild of nestedChildren) {
              if (
                nestedChild.type === 'page' ||
                nestedChild.type === 'separator'
              ) {
                filteredFiles.push(nestedChild);
              }
            }
          } else if (child.type === 'page' || child.type === 'separator') {
            // Keep pages and separators at the root level
            filteredFiles.push(child);
          }
        }
      }
      // Skip other folders (don't show tabs from other sections)
    } else if (file.type === 'page' || file.type === 'separator') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const item = file as any;
      // Include pages/separators that belong to this section (root: true case)
      // Pages at root level have URLs like /blog/post-name
      if (item.url?.toLowerCase().startsWith(`/${sectionLower}/`)) {
        filteredFiles.push(file);
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ...tree, files: filteredFiles, children: filteredFiles } as Root;
}

function DocsInner({
  tree,
  children,
  sidebarTabs = [],
  contentSections = [],
  page,
  disableBreadcrumb = false,
  disableFooter = false,
}: Omit<DocsProps, 'pathname' | 'params'>) {
  const pathname = usePathname();

  const isHomePage = pathname === '/';

  // Extract section from pathname (e.g., '/blog/post' -> 'blog')
  const pathSection = pathname.split('/').filter(Boolean)[0] || '';

  // Dynamically get all content directories that have meta.json
  // All directories with meta.json will show only their own content in the sidebar
  const sectionsToFilter = contentSections;
  const currentSection = isHomePage
    ? ''
    : sectionsToFilter.includes(pathSection)
      ? pathSection
      : '';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const displayTree = isHomePage
    ? ({ ...tree, files: [], children: [] } as any)
    : currentSection
      ? filterTreeBySection(tree, currentSection)
      : tree;

  // Debug logging
  if (typeof window !== 'undefined' && currentSection) {
    console.log('[Docs] Current section:', currentSection);
    console.log(
      '[Docs] Original tree files:',
      (tree as any).children?.length || 0
    );
    console.log(
      '[Docs] Filtered tree files:',
      (displayTree as any).children?.length || 0
    );
    console.log('[Docs] Filtered tree:', displayTree);
    console.log(
      '[Docs] Filtered tree children types:',
      displayTree.children?.map((c: any) => ({
        type: c.type,
        name: c.name || c.title,
      }))
    );
  }

  const links = isHomePage
    ? [
        {
          text: 'Home',
          url: '/',
        },
        {
          text: 'Blog',
          url: '/blog',
        },
        {
          text: 'About',
          url: '/about',
        },
      ]
    : [];

  const sidebarOptions = isHomePage
    ? { enabled: false }
    : {
        enabled: true,
        // Show tabs when there are multiple sections
        tabs:
          sidebarTabs.length > 1
            ? sidebarTabs.map((tab) => ({
                ...tab,
                icon: tab.icon ? (
                  <div
                    className="[&_svg]:size-full rounded-lg size-full text-(--tab-color) max-md:bg-(--tab-color)/10 max-md:border max-md:p-1.5"
                    style={
                      {
                        '--tab-color':
                          'var(--ui-color, var(--color-fd-foreground))',
                      } as any
                    }
                  >
                    {resolveIcon(tab.icon)}
                  </div>
                ) : undefined,
              }))
            : [],
      };

  return (
    <RootProvider
      theme={{
        defaultTheme: 'light',
        enabled: true,
      }}
      search={{
        SearchDialog: PagefindSearchDialog,
      }}
    >
      <DocsLayout
        tree={displayTree}
        nav={{
          title: "coldnew's blog",
        }}
        sidebar={sidebarOptions}
        links={links}
        githubUrl="https://github.com/coldnew/blog"
      >
        <DocsPage
          {...page}
          tableOfContent={
            page?.toc && page.toc.length > 0 ? { enabled: true } : undefined
          }
          toc={page?.toc}
          breadcrumb={disableBreadcrumb ? { enabled: false } : page?.breadcrumb}
          footer={disableFooter ? { enabled: false } : page?.footer}
        >
          {children}
        </DocsPage>
      </DocsLayout>
    </RootProvider>
  );
}

export function Docs({
  tree,
  children,
  pathname,
  params = {},
  page,
  disableBreadcrumb = false,
  disableFooter = false,
  sidebarTabs = [],
  contentSections = [],
}: DocsProps) {
  return (
    <FrameworkProvider
      usePathname={() => pathname}
      useParams={() => params}
      useRouter={() => ({
        push(path) {
          window.location.href = path;
        },
        refresh() {
          window.location.reload();
        },
      })}
    >
      <DocsInner
        tree={tree}
        sidebarTabs={sidebarTabs}
        contentSections={contentSections}
        page={page}
        disableBreadcrumb={disableBreadcrumb}
        disableFooter={disableFooter}
      >
        {children}
      </DocsInner>
    </FrameworkProvider>
  );
}
