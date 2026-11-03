import {
  ChevronDown,
  ChevronRight,
  Code2,
  Menu,
  PanelLeft,
  Search,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { resolveIcon } from '../lib/icons';
import { cn } from '../lib/utils';
import { PagefindSearchDialog } from './PagefindSearch';

type TreeNode = {
  type?: string;
  name?: ReactNode;
  title?: ReactNode;
  url?: string;
  children?: TreeNode[];
  files?: TreeNode[];
  $id?: string;
};

type PageTree = TreeNode & {
  children?: TreeNode[];
  files?: TreeNode[];
};

type TocItem = {
  id: string;
  title: string;
  depth: number;
  url: string;
};

interface DocsProps {
  tree: unknown;
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
  page?: {
    toc?: TocItem[];
    breadcrumb?: { enabled?: boolean };
    footer?: { enabled?: boolean };
  };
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

function getChildren(node: TreeNode): TreeNode[] {
  const children = node.children ?? node.files ?? [];
  return Array.isArray(children) ? children : [];
}

function getTitle(node: TreeNode) {
  return node.title ?? node.name ?? 'Untitled';
}

function getText(value: ReactNode) {
  return typeof value === 'string' ? value : '';
}

function filterTreeBySection(tree: PageTree, section: string): PageTree {
  if (!section) return tree;

  const files = getChildren(tree);
  if (files.length === 0) {
    return tree;
  }

  const filteredFiles: TreeNode[] = [];
  const sectionLower = section.toLowerCase();

  for (const file of files) {
    if (!file) continue;

    if (file.type === 'folder' || file.type === 'meta') {
      const folderName = getText(file.name).toLowerCase();

      if (
        folderName === sectionLower ||
        file.$id?.toLowerCase() === sectionLower ||
        file.url?.toLowerCase() === `/${section}`
      ) {
        for (const child of getChildren(file)) {
          if (child.type === 'folder') {
            filteredFiles.push(...getChildren(child));
          } else if (child.type === 'page' || child.type === 'separator') {
            filteredFiles.push(child);
          }
        }
      }
    } else if (file.type === 'page' || file.type === 'separator') {
      if (file.url?.toLowerCase().startsWith(`/${sectionLower}/`)) {
        filteredFiles.push(file);
      }
    }
  }

  return { ...tree, files: filteredFiles, children: filteredFiles };
}

function SidebarItems({
  nodes,
  pathname,
  depth = 0,
}: {
  nodes: TreeNode[];
  pathname: string;
  depth?: number;
}) {
  return (
    <ul className={cn('space-y-0.5', depth > 0 && 'ml-3 pl-2')}>
      {nodes.map((node, index) => {
        const key = `${node.url ?? node.name ?? node.title ?? node.type}-${index}`;

        if (node.type === 'separator') {
          return (
            <li
              key={key}
              className="px-2 pb-1 pt-5 text-sm font-medium text-fd-foreground"
            >
              {getTitle(node)}
            </li>
          );
        }

        const children = getChildren(node);
        const isFolder = node.type === 'folder' || children.length > 0;

        if (isFolder) {
          return (
            <li key={key} className="py-0.5">
              <details open className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground">
                  <ChevronRight className="ml-auto size-3.5 group-open:hidden" />
                  <ChevronDown className="ml-auto hidden size-3.5 group-open:block" />
                  <span className="truncate">{getTitle(node)}</span>
                </summary>
                <SidebarItems
                  nodes={children}
                  pathname={pathname}
                  depth={depth + 1}
                />
              </details>
            </li>
          );
        }

        const href = node.url ?? '#';
        const isActive =
          href !== '#' &&
          (pathname === href ||
            pathname === `${href}/` ||
            pathname.startsWith(`${href}/`));

        return (
          <li key={key} className="py-0.5">
            <a
              href={href}
              className={cn(
                'block truncate rounded-lg px-2 py-1.5 text-sm transition-colors',
                isActive
                  ? 'bg-blue-100 text-blue-600'
                  : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground'
              )}
            >
              {getTitle(node)}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function SidebarTabs({
  tabs,
  pathname,
}: {
  tabs: DocsProps['sidebarTabs'];
  pathname: string;
}) {
  if (!tabs || tabs.length <= 1) {
    return null;
  }

  return (
    <div className="border-b border-fd-border px-4 py-3">
      <div className="grid gap-1">
        {tabs.map((tab) => {
          const active =
            pathname === tab.url || pathname.startsWith(`${tab.url}/`);
          return (
            <a
              key={tab.url}
              href={tab.url}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-fd-border px-2 py-2 text-sm transition-colors',
                active
                  ? 'bg-fd-card text-fd-foreground'
                  : 'text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground'
              )}
            >
              {tab.icon && (
                <span className="grid size-7 shrink-0 place-items-center rounded-md border border-fd-border bg-fd-background text-fd-foreground [&_svg]:size-4">
                  {resolveIcon(tab.icon)}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-medium">{tab.title}</span>
                {tab.description && (
                  <span className="block truncate text-xs text-fd-muted-foreground">
                    {tab.description}
                  </span>
                )}
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

function TocLinks({ items }: { items: TocItem[] }) {
  return (
    <ul className="grid gap-2 border-l border-fd-border pl-3">
      {items.map((item) => (
        <li
          key={item.id}
          style={{ paddingLeft: Math.max(0, item.depth - 2) * 12 }}
        >
          <a
            href={item.url}
            className="block leading-5 text-fd-muted-foreground transition-colors [overflow-wrap:anywhere] hover:text-fd-foreground"
          >
            {item.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Toc({
  items,
  compact = false,
}: {
  items: TocItem[];
  compact?: boolean;
}) {
  if (items.length === 0) return null;
  if (compact)
    return (
      <details className="docs-toc-compact">
        <summary>本頁目錄</summary>
        <nav aria-label="文章目錄（展開）">
          <TocLinks items={items} />
        </nav>
      </details>
    );
  return (
    <nav
      aria-label="文章目錄"
      className="docs-toc sticky top-14 max-h-[calc(100vh-3.5rem)] shrink-0 overflow-y-auto text-sm"
    >
      <p className="mb-3 border-l border-fd-border pl-3 font-medium text-fd-muted-foreground">
        本頁目錄
      </p>
      <TocLinks items={items} />
    </nav>
  );
}

function ClassicSiteHeader({
  pathname,
  onSearch,
}: {
  pathname: string;
  onSearch: () => void;
}) {
  const navItems = [
    ['首頁', '/'],
    ['分類', '/categories'],
    ['歸檔', '/archives'],
    ['標籤', '/tags'],
  ];

  return (
    <header className="hidden bg-fd-background lg:block">
      <div className="mx-auto max-w-[800px] px-5 pb-8 pt-10">
        <div className="flex items-start justify-between gap-8">
          <h1 className="m-0 shrink-0 text-[20px] font-bold leading-[1.7]">
            <span className="mx-auto block w-4/5 overflow-hidden">
              <span className="relative block h-px bg-fd-foreground" />
            </span>
            <a
              href="/"
              className="inline-block px-2 py-1 text-fd-foreground hover:text-fd-muted-foreground"
            >
              coldnew&apos;s blog
            </a>
            <span className="mx-auto block w-4/5 overflow-hidden">
              <span className="relative block h-px bg-fd-foreground" />
            </span>
          </h1>
          <nav
            className="mt-2 flex flex-wrap justify-end gap-x-5 gap-y-2 text-[13px]"
            aria-label="Main navigation"
          >
            {navItems.map(([label, href]) => {
              const active =
                href === '/'
                  ? pathname === '/'
                  : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <a
                  key={href}
                  href={href}
                  className={cn(
                    'border-b border-transparent py-1 text-[#333] hover:border-fd-foreground hover:text-fd-foreground',
                    active && 'border-fd-foreground'
                  )}
                >
                  {label}
                </a>
              );
            })}
            <button
              type="button"
              className="border-b border-transparent py-1 text-[#333] hover:border-fd-foreground hover:text-fd-foreground"
              onClick={onSearch}
            >
              搜尋
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function Docs({
  tree,
  children,
  pathname,
  page,
  disableFooter = false,
  sidebarTabs = [],
  contentSections = [],
}: DocsProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const isHomePage = pathname === '/';
  const pathSection = pathname.split('/').filter(Boolean)[0] || '';
  const currentSection =
    !isHomePage && contentSections.includes(pathSection) ? pathSection : '';

  const displayTree = useMemo(
    () =>
      isHomePage
        ? ({ ...(tree as PageTree), files: [], children: [] } as PageTree)
        : currentSection
          ? filterTreeBySection(tree as PageTree, currentSection)
          : (tree as PageTree),
    [currentSection, isHomePage, tree]
  );

  const sidebarNodes = getChildren(displayTree);
  const toc = page?.toc ?? [];

  useEffect(() => {
    const stored = window.localStorage.getItem('docs-sidebar-collapsed');
    if (stored != null) {
      setSidebarCollapsed(stored === 'true');
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const setCollapsed = (value: boolean) => {
    setSidebarCollapsed(value);
    window.localStorage.setItem('docs-sidebar-collapsed', String(value));
  };

  return (
    <div
      className={cn(
        'min-h-screen bg-fd-background text-fd-foreground',
        !isHomePage &&
          !sidebarCollapsed &&
          'lg:grid lg:grid-cols-[268px_minmax(0,1fr)]',
        isHomePage && 'lg:block'
      )}
    >
      {!isHomePage && sidebarCollapsed && (
        <div className="fixed left-4 top-4 z-40 hidden rounded-xl border border-fd-border bg-fd-card p-1 shadow-lg lg:flex">
          <button
            type="button"
            className="grid size-8 place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
            aria-label="Open sidebar"
            title="Open sidebar"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeft className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-lg text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
            aria-label="Open search"
            title="Search"
            onClick={() => setSearchOpen(true)}
          >
            <Search className="size-4" aria-hidden />
          </button>
        </div>
      )}

      {!isHomePage && (
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-fd-border bg-fd-card transition-transform',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full',
            sidebarCollapsed
              ? 'lg:pointer-events-none lg:fixed lg:-translate-x-full'
              : 'lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0'
          )}
        >
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-fd-border px-4">
            <a href="/" className="font-semibold tracking-tight">
              coldnew&apos;s blog
            </a>
            <button
              type="button"
              className="ml-auto hidden rounded-md p-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground lg:grid"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              className="rounded-md p-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground lg:hidden"
              aria-label="Close sidebar"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div className="border-b border-fd-border p-4">
            <button
              type="button"
              className="inline-flex h-9 w-full min-w-0 items-center gap-2 rounded-lg border border-fd-border bg-fd-background px-3 text-sm text-fd-muted-foreground shadow-sm hover:bg-fd-accent hover:text-fd-accent-foreground"
              onClick={() => setSearchOpen(true)}
            >
              <Search className="size-4" aria-hidden />
              <span>Search</span>
              <kbd className="ml-auto rounded border border-fd-border px-1.5 py-0.5 text-[10px] text-fd-muted-foreground">
                Ctrl K
              </kbd>
            </button>
          </div>
          <SidebarTabs tabs={sidebarTabs} pathname={pathname} />
          <nav className="min-h-0 flex-1 overflow-y-auto p-4">
            <SidebarItems nodes={sidebarNodes} pathname={pathname} />
          </nav>
          <div className="flex h-12 shrink-0 items-center border-t border-fd-border px-4">
            <a
              href="https://github.com/coldnew/blog"
              className="rounded-md p-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
              aria-label="GitHub"
            >
              <Code2 className="size-5" aria-hidden />
            </a>
          </div>
        </aside>
      )}

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar overlay"
          className="fixed inset-0 z-40 bg-fd-overlay lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className={cn('min-w-0', isHomePage && 'lg:col-span-2')}>
        <header
          className={cn(
            'sticky top-0 z-40 border-b border-fd-border bg-fd-background/90 backdrop-blur',
            !isHomePage && 'lg:hidden'
          )}
        >
          <div className="flex h-14 items-center gap-3 px-4 md:px-6 xl:px-8">
            {!isHomePage && (
              <button
                type="button"
                className="rounded-md p-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground lg:hidden"
                aria-label="Open sidebar"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="size-5" aria-hidden />
              </button>
            )}
            <a href="/" className="font-semibold tracking-tight">
              coldnew&apos;s blog
            </a>
            <nav
              className={cn(
                'hidden items-center gap-4 text-sm text-fd-muted-foreground md:flex',
                isHomePage && 'ml-4'
              )}
            >
              <a href="/archives" className="hover:text-fd-foreground">
                歸檔
              </a>
              <a href="/categories" className="hover:text-fd-foreground">
                分類
              </a>
              <a href="/tags" className="hover:text-fd-foreground">
                標籤
              </a>
              <a href="/about" className="hover:text-fd-foreground">
                About
              </a>
            </nav>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                className="inline-flex h-9 min-w-0 items-center gap-2 rounded-lg border border-fd-border bg-fd-card px-3 text-sm text-fd-muted-foreground shadow-sm hover:bg-fd-accent hover:text-fd-accent-foreground"
                onClick={() => setSearchOpen(true)}
              >
                <Search className="size-4" aria-hidden />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden rounded border border-fd-border px-1.5 py-0.5 text-[10px] text-fd-muted-foreground lg:inline">
                  Ctrl K
                </kbd>
              </button>
              {isHomePage && (
                <a
                  href="https://github.com/coldnew/blog"
                  className="rounded-md p-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground"
                  aria-label="GitHub"
                >
                  <Code2 className="size-5" aria-hidden />
                </a>
              )}
            </div>
          </div>
        </header>

        {!isHomePage && (
          <ClassicSiteHeader
            pathname={pathname}
            onSearch={() => setSearchOpen(true)}
          />
        )}

        <main className="docs-main min-w-0">
          <div className="docs-reading-layout mx-auto">
            <div className="docs-article-column min-w-0 px-4 py-6 md:px-6 md:pt-8 xl:px-8 xl:pt-14">
              <Toc items={toc} compact />
              <article className="min-w-0 flex-1">{children}</article>
              {!disableFooter && (
                <footer className="mt-16 border-t border-fd-border py-6 text-sm text-fd-muted-foreground">
                  <a href="/" className="hover:text-fd-foreground">
                    coldnew&apos;s blog
                  </a>
                </footer>
              )}
            </div>
            <Toc items={toc} />
          </div>
        </main>
      </div>

      <PagefindSearchDialog
        open={searchOpen}
        onOpenChange={setSearchOpen}
        links={[
          ['Blog', '/blog'],
          ['Archives', '/archives'],
          ['Tags', '/tags'],
          ['About', '/about'],
        ]}
      />
    </div>
  );
}
