import type { ReactNode } from 'react';
import { Docs } from './Docs';

interface FluxLayoutWrapperProps {
  tree: unknown;
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
  page?: {
    toc?: { id: string; title: string; depth: number; url: string }[];
  };
  sidebarTabs?: Array<{ title: string; url: string }>;
}

export function FluxLayoutWrapper({
  tree,
  children,
  pathname,
  page,
  sidebarTabs = [],
}: FluxLayoutWrapperProps) {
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
