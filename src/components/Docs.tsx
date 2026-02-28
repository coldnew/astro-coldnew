import { FrameworkProvider, usePathname } from 'fumadocs-core/framework';
import type { Folder, Item, Root } from 'fumadocs-core/page-tree';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { DocsPage, type DocsPageProps } from 'fumadocs-ui/layouts/docs/page';
import { RootProvider } from 'fumadocs-ui/provider/base';
import type { ReactNode } from 'react';
import { PagefindSearchDialog } from './PagefindSearch';

interface DocsProps {
  tree: Root;
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
  page?: DocsPageProps;
  disableBreadcrumb?: boolean;
  disableFooter?: boolean;
  sidebarTabs?: Array<{ title: string; url: string }>;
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
      if (
        folderName === sectionLower ||
        folder.url?.toLowerCase() === `/${section}`
      ) {
        // Extract children pages without the folder wrapper
        const children = folder.children ?? [];
        for (const child of children) {
          if (child.type === 'page') {
            // Strip folder icon to avoid prefix in sidebar
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const cleanChild = child as any;
            filteredFiles.push({
              ...cleanChild,
              icon: undefined,
            } as Item);
          }
        }
      }
      // Skip other folders (don't show tabs from other sections)
    } else if (file.type === 'page') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const page = file as any;
      // Include pages that belong to this section
      if (page.url?.toLowerCase().startsWith(`/${sectionLower}/`)) {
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
  page,
  disableBreadcrumb = false,
  disableFooter = false,
}: Omit<DocsProps, 'pathname' | 'params'>) {
  const pathname = usePathname();

  const isBlogSection = pathname.startsWith('/blog');
  const isOverviewSection = pathname.startsWith('/overview');
  const isHomePage = pathname === '/';

  const currentSection = isBlogSection
    ? 'blog'
    : isOverviewSection
      ? 'overview'
      : '';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const displayTree = isHomePage
    ? ({ ...tree, files: [], children: [] } as any)
    : currentSection
      ? filterTreeBySection(tree, currentSection)
      : tree;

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
    ? { enabled: true, tabs: [] }
    : {
        enabled: true,
        tabs:
          sidebarTabs.length > 0
            ? sidebarTabs
            : [{ title: 'Blog', url: '/blog' }],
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
        children={children}
        sidebarTabs={sidebarTabs}
        page={page}
        disableBreadcrumb={disableBreadcrumb}
        disableFooter={disableFooter}
      />
    </FrameworkProvider>
  );
}
