import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, HTMLAttributes } from 'react';
import { Card, Cards } from './components/Card';
import { CodeBlock } from './components/CodeBlock';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './components/CodeBlockTabs';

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
