import type { ReactNode } from 'react';
import { Docs } from './Docs';

interface NotebookLayoutWrapperProps {
  tree: unknown;
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
  page?: {
    toc?: { id: string; title: string; depth: number; url: string }[];
  };
  sidebarTabs?: Array<{ title: string; url: string }>;
}

export function NotebookLayoutWrapper({
  tree,
  children,
  pathname,
  page,
  sidebarTabs = [],
}: NotebookLayoutWrapperProps) {
  return (
    <Docs
      tree={tree as never}
      pathname={pathname}
      page={page}
      sidebarTabs={sidebarTabs}
    >
      {children}
    </Docs>
  );
}
