import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { ArchifyDiagram } from './components/ArchifyDiagram';
import { AudioPlayer, FileCard, PdfEmbed } from './components/Attachments';
import { AutoTypeTable } from './components/AutoTypeTable';
import { Bookmark } from './components/Bookmark';
import { Callout } from './components/Callout';
import { Card, Cards } from './components/Card';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './components/CodeBlockTabs';
import { CodeSandbox } from './components/CodeSandbox';
import { Column, Columns } from './components/Columns';
import { DatabaseSnapshot } from './components/DatabaseSnapshot';
import { DateMention } from './components/DateMention';
import { Diagram } from './components/Diagram';
import { Embed } from './components/Embed';
import { FinanceBudget } from './components/FinanceBudget';
import { FinanceView } from './components/FinanceView';
import { GitHubCard } from './components/GitHubCard';
import { ImageCarousel } from './components/ImageCarousel';
import { ImageGrid, ImageGridItem } from './components/ImageGrid';
import { Installation } from './components/Installation';
import { LeetCodeStats } from './components/LeetCodeStats';
import { LinkButtons } from './components/LinkButtons';
import { MailCard } from './components/MailCard';
import { Mark } from './components/Mark';
import { NoteImage } from './components/NoteImage';
import { StockChart } from './components/StockChart';
import { TableOfContents } from './components/TableOfContents';
import {
  Tab,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from './components/Tabs';
import { TemplateValue } from './components/TemplateValue';
import { TestCaseRunner } from './components/TestCaseRunner';
import { ThreadsCard } from './components/ThreadsCard';
import { VideoEmbed } from './components/VideoEmbed';
import { Wrapper } from './components/Wrapper';
import { XPostCard } from './components/XPostCard';
import { XPostGrid } from './components/XPostGrid';

function DocsCategory({
  title: _title,
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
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
  LinkButtons,
  MailCard,
  XPostCard,
  XPostGrid,
  FinanceView,
  VideoEmbed,
  TableOfContents,
  Mark,
  Date: DateMention,
  Audio: AudioPlayer,
  Bookmark,
  ThreadsCard,
  GitHubCard,
  Embed,
  // Private: never rendered with data outside the notes app.
  FinanceBudget: () => <FinanceBudget />,
  FinanceAccounts: () => (
    <aside className="finance-view finance-private-placeholder">
      私人帳戶餘額：請在筆記工作區中開啟。此檢視不會公開到 Blog。
    </aside>
  ),
  FinanceUpcoming: () => (
    <aside className="finance-view finance-private-placeholder">
      私人帳單：請在筆記工作區中開啟。此檢視不會公開到 Blog。
    </aside>
  ),
  FinanceNetWorth: () => (
    <aside className="finance-view finance-private-placeholder">
      私人淨資產：請在筆記工作區中開啟。此檢視不會公開到 Blog。
    </aside>
  ),
  FinanceGoals: () => (
    <aside className="finance-view finance-private-placeholder">
      私人儲蓄目標：請在筆記工作區中開啟。此檢視不會公開到 Blog。
    </aside>
  ),
  Column,
  Columns,
  File: FileCard,
  Pdf: PdfEmbed,
  DatabaseView: DatabaseSnapshot,
  TemplateValue,
  TestCaseRunner,
  CodeSandbox,
  Card,
  Cards,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
  CodeBlockTab,
  DocsCategory,
  Installation,
  LeetCodeStats,
  NoteImage,
  Diagram,
  StockChart,
  ArchifyDiagram: (props: Record<string, unknown>) => (
    <ArchifyDiagram
      src={String(props.src ?? '')}
      title={String(props.title ?? '')}
      repo={String(props.repo ?? '')}
      commit={String(props.commit ?? '')}
      date={String(props.date ?? '')}
      height={String(props.height ?? '')}
    />
  ),
  ImageCarousel,
  ImageGrid,
  ImageGridItem,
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
};

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    ...components,
  };
}

const mdxComponents = getMDXComponents();
export default mdxComponents;
