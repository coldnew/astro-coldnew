import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { Card, Cards } from './components/Card';
import { CodeBlock } from './components/CodeBlock';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './components/CodeBlockTabs';

// Stub for DocsCategory - used in fumadocs sample docs
function DocsCategory({
  title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="not-prose my-8 grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
      {children}
    </div>
  );
}

// Simple wrapper components for MDX
function Table(props: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="relative overflow-auto prose-no-margin my-6">
      <table {...props} />
    </div>
  );
}

function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { href, ...rest } = props;
  const isExternal = href?.startsWith('http');

  return (
    <a
      {...rest}
      href={href}
      target={isExternal ? '_blank' : undefined}
      rel={isExternal ? 'noopener noreferrer' : undefined}
    />
  );
}

const defaultMdxComponents: MDXComponents = {
  // Custom components
  Card,
  Cards,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  CodeBlockTab,
  DocsCategory,

  // HTML element overrides
  a: Link,
  table: Table,
  pre: CodeBlock,
};

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    ...components,
  };
}

const mdxComponents = getMDXComponents();
export default mdxComponents;
