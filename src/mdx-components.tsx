import {
  Tab,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from 'fumadocs-ui/components/tabs';
import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { AutoTypeTable } from './components/AutoTypeTable';
import { Callout } from './components/Callout';
import { Card, Cards } from './components/Card';
import { CodeBlock } from './components/CodeBlock';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './components/CodeBlockTabs';
import { Installation } from './components/Installation';
import { Wrapper } from './components/Wrapper';

// DocsCategory - displays sibling pages as cards
// This is a simplified stub for fumadocs sample docs
// In a real fumadocs setup, this would query the page tree to find siblings
function DocsCategory({
  title: _title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  // If no children provided, render nothing (stub behavior)
  if (!children) {
    return null;
  }

  return <Cards>{children}</Cards>;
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
  Installation,
  Callout,
  Wrapper,
  Tab,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  'auto-type-table': AutoTypeTable,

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
