import type { ReactNode } from 'react';
import { Docs } from './Docs';

interface HomeLayoutWrapperProps {
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
}

export function HomeLayoutWrapper({
  children,
  pathname,
}: HomeLayoutWrapperProps) {
  return (
    <Docs tree={{ children: [], files: [] }} pathname={pathname}>
      {children}
    </Docs>
  );
}
