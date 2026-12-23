/** The editor's plugins, marks, snippets and slash-command catalogue (moved out of CmsApp, MNT04). */
import Blockquote from '@yoopta/blockquote';
import Divider from '@yoopta/divider';
import Headings from '@yoopta/headings';
import Image from '@yoopta/image';
import Link from '@yoopta/link';
import { BulletedList, NumberedList, TodoList } from '@yoopta/lists';
import { Bold, CodeMark, Italic, Strike, Underline } from '@yoopta/marks';
import Paragraph from '@yoopta/paragraph';
import Table from '@yoopta/table';
import { applyTheme } from '@yoopta/themes-shadcn';
import {
  Braces,
  CheckSquare,
  ChevronRight,
  Code,
  Code2,
  Columns2,
  Columns3,
  FileCode2,
  FilePlus,
  GalleryHorizontal,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  Link2,
  List,
  ListOrdered,
  MessageSquare,
  Minus,
  Play,
  Plus,
  Quote,
  Sigma,
  Sparkles,
  Superscript,
  Table2,
  Type,
  Workflow,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { TEMPLATE_VALUES, type TemplateValueName } from '../../lib/templates';
import { withBlockHistory } from './block-history';
import { COMPONENT_PLUGINS, componentIcon } from './ComponentBlocks';
import { BackgroundMark, ColorMark } from './color-marks';
import { COMPONENTS } from './component-registry';
import { DateMention } from './DateMentionPlugin';
import { EditableLink } from './EditableLink';
import { KnowledgeFinance } from './FinanceBlock';
import { FootnoteReference, KnowledgeFootnote } from './FootnotePlugins';
import { ImageBlock } from './ImageBlock';
import { ImageCarousel } from './ImageCarousel';
import { ImageGallery } from './ImageGallery';
import {
  KnowledgeCallout,
  KnowledgeCode,
  KnowledgeColumns,
  KnowledgeSource,
  KnowledgeToggle,
} from './KnowledgePlugins';
import { KnowledgeLinkPicker } from './LinkPickerBlock';
import { KnowledgeMail } from './MailBlock';
import type { MenuPlacement } from './menu-placement';
import {
  BulletedListItem,
  NumberedListItem,
  TodoListItem,
} from './NumberedListItem';
import { rankSlashItems, slashAliases } from './slash-complete';
import { TemplateValue } from './TemplateValuePlugin';
import { KnowledgeVideo } from './VideoBlock';
import { KnowledgeXPost, KnowledgeXPostGrid } from './XPostBlock';

export type SlashCommandItem = {
  id: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  keywords: string[];
};

/** Natural sizes of the caret menus; they scroll when given less room. */
export const SLASH_MENU_SIZE = { width: 320, height: 420 };
export const LINK_MENU_SIZE = { width: 320, height: 360 };

export type YooptaSlashState = {
  open: boolean;
  search: string;
  selected: number;
} & MenuPlacement;

export type Mode = 'visual' | 'markdown';
export type MarkdownView = 'write' | 'split' | 'preview';

export const CmsImage = Image.extend({
  elements: { image: { render: ImageBlock } },
  options: { display: { title: '圖片', description: '上傳或貼入圖片' } },
});

export const PLUGINS = [
  ...applyTheme([
    Paragraph,
    Headings.HeadingOne,
    Headings.HeadingTwo,
    Headings.HeadingThree,
    Blockquote,
    Divider,
    Table,
    KnowledgeCallout,
    KnowledgeToggle,
    KnowledgeColumns,
    KnowledgeSource,
  ]),
  Link.extend({ elements: { link: { render: EditableLink } } }),
  DateMention,
  TemplateValue,
  FootnoteReference,
  KnowledgeFootnote,
  CmsImage,
  KnowledgeXPost,
  KnowledgeXPostGrid,
  KnowledgeMail,
  KnowledgeLinkPicker,
  KnowledgeFinance,
  KnowledgeVideo,
  BulletedList.extend({
    elements: { 'bulleted-list': { render: BulletedListItem } },
  }),
  TodoList.extend({ elements: { 'todo-list': { render: TodoListItem } } }),
  NumberedList.extend({
    elements: { 'numbered-list': { render: NumberedListItem } },
  }),
  KnowledgeCode,
  ImageGallery,
  ImageCarousel,
  ...COMPONENT_PLUGINS,
].map(withBlockHistory);

export const MARKS = [
  Bold,
  Italic,
  Strike,
  CodeMark,
  Underline,
  ColorMark,
  BackgroundMark,
];

export const KNOWLEDGE_SNIPPETS: Record<string, string> = {
  ExcerptBoundary: '{/* more */}',
  KnowledgeCallout: '> [!NOTE]\n> Write here.\n',
  KnowledgeToggle:
    '<details>\n<summary>切換標題</summary>\n\n內容\n\n</details>',
  Columns2:
    '<Columns>\n<Column>\n\n左欄\n\n</Column>\n<Column>\n\n右欄\n\n</Column>\n</Columns>',
  Columns3:
    '<Columns>\n<Column>\n\n第一欄\n\n</Column>\n<Column>\n\n第二欄\n\n</Column>\n<Column>\n\n第三欄\n\n</Column>\n</Columns>',
  Mermaid: '```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```',
  MathBlock: '```math\nE = mc^2\n```',
  CodeBlockTabs: `<CodeBlockTabs defaultValue="optimal">
  <CodeBlockTabsList>
    <CodeBlockTabsTrigger value="optimal">最佳解 (Optimal)</CodeBlockTabsTrigger>
    <CodeBlockTabsTrigger value="alternative">其他解法 (Alternative)</CodeBlockTabsTrigger>
  </CodeBlockTabsList>
  <CodeBlockTab value="optimal">

\`\`\`cpp
// 最佳解法
\`\`\`

  </CodeBlockTab>
  <CodeBlockTab value="alternative">

\`\`\`python
# 其他解法或不同語言實作
\`\`\`

  </CodeBlockTab>
</CodeBlockTabs>`,
  KnowledgeSource: '{/* Write MDX here */}',
};

export const SNIPPET_ITEMS: Record<string, Omit<SlashCommandItem, 'id'>> = {
  ExcerptBoundary: {
    title: '摘要分界',
    description:
      '未設定對外摘要或手動摘要時，以第一個分界前的文字作摘要；文章保留全文。',
    icon: <Minus aria-hidden="true" size={18} />,
    keywords: ['more', 'excerpt', 'summary', '摘要', '分界'],
  },
  KnowledgeCallout: {
    title: 'Callout',
    description: '醒目的提示、重點或警告。',
    icon: <MessageSquare aria-hidden="true" size={18} />,
    keywords: ['callout', '提示', '警告'],
  },
  KnowledgeToggle: {
    title: '切換清單',
    description: '可展開／收合的內容（<details>）',
    icon: <ChevronRight aria-hidden="true" size={18} />,
    keywords: ['toggle', 'details', 'collapse', '收合', '展開'],
  },
  Columns2: {
    title: '兩欄',
    description: '並排的兩欄文字（手機上堆疊）',
    icon: <Columns2 aria-hidden="true" size={18} />,
    keywords: ['columns', 'column', '2', 'side', '欄', '分欄', '並排'],
  },
  Columns3: {
    title: '三欄',
    description: '並排的三欄文字（手機上堆疊）',
    icon: <Columns3 aria-hidden="true" size={18} />,
    keywords: ['columns', 'column', '3', 'side', '欄', '分欄', '並排'],
  },
  MathBlock: {
    title: '公式',
    description: 'LaTeX 數學公式（KaTeX）；行內公式用 $$…$$',
    icon: <Sigma aria-hidden="true" size={18} />,
    keywords: ['math', 'latex', 'katex', 'equation', 'formula', '公式', '數學'],
  },
  CodeBlockTabs: {
    title: '多語言程式碼分頁',
    description: '切換多種語言或不同解法（如最佳解 vs 暴力解）',
    icon: <FileCode2 aria-hidden="true" size={18} />,
    keywords: [
      'code',
      'tabs',
      'snippets',
      'language',
      'solution',
      '程式碼',
      '分頁',
      '語言',
      '解法',
    ],
  },
  Mermaid: {
    title: 'Mermaid',
    description: '以文字繪製流程圖與圖表。',
    icon: <Workflow aria-hidden="true" size={18} />,
    keywords: ['diagram', '圖表'],
  },
  KnowledgeSource: {
    title: 'MDX source',
    description: '保留自訂 MDX 語法與元件。',
    icon: <FileCode2 aria-hidden="true" size={18} />,
    keywords: ['mdx', 'source', '原始碼'],
  },
};

export const MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);

export const YOOPTA_SLASH_ITEMS: SlashCommandItem[] = [
  {
    id: 'InlineAi',
    title: 'AI',
    description: '請 AI 撰寫、改寫、翻譯或摘要（⌘J）',
    keywords: ['ai', 'ask', '問 AI', '助手', '寫作'],
    icon: <Sparkles aria-hidden="true" size={18} />,
  },
  {
    id: 'PageTags',
    title: '標籤',
    description: '新增或選擇頁面標籤，顯示在標題下方',
    keywords: ['tag', 'tags', '標籤'],
    icon: <Plus aria-hidden="true" size={18} />,
  },
  {
    id: 'FinanceView',
    title: '財務資料',
    description: '筆記內的私人收支與股票觀察清單',
    keywords: ['finance', 'money', '收支', '記帳', '股票'],
    icon: <Table2 aria-hidden="true" size={18} />,
  },
  ...Object.keys(KNOWLEDGE_SNIPPETS).map((id) => ({
    id,
    ...SNIPPET_ITEMS[id],
    keywords: [id.toLowerCase(), ...SNIPPET_ITEMS[id].keywords],
  })),
  ...(Object.entries(TEMPLATE_VALUES) as [TemplateValueName, string][]).map(
    ([name, label]) => ({
      id: `TemplateValue:${name}`,
      title: `範本欄位：${label}`,
      description: '套用範本時自動填入',
      keywords: ['template', '範本', name, label],
      icon: <Braces aria-hidden="true" size={18} />,
    })
  ),
  {
    id: 'Database',
    title: '資料庫',
    description: '在此頁下建立表格資料庫，並在這裡插入連結',
    keywords: ['database', 'table', 'db', '表格', '資料庫'],
    icon: <Table2 aria-hidden="true" size={18} />,
  },
  {
    id: 'Footnote',
    title: '註腳',
    description: '在游標處加入註腳，內容放在頁尾',
    keywords: ['footnote', 'note', '腳註', '註解', '參考'],
    icon: <Superscript aria-hidden="true" size={18} />,
  },
  {
    id: 'SubPage',
    title: '子頁面',
    description: '在此頁下建立新頁面，並在這裡插入連結',
    keywords: ['page', 'subpage', 'child', '頁面', '子頁'],
    icon: <FilePlus aria-hidden="true" size={18} />,
  },
  {
    id: 'LeetCode',
    title: 'LeetCode 題目',
    description: '從 LeetCode 網址/代稱擷取題目並匯入題庫',
    keywords: ['leetcode', 'algorithm', 'problem', '刷題', '題目', '演算法'],
    icon: <Code aria-hidden="true" size={18} />,
  },
  {
    id: 'Paragraph',
    title: '文字',
    description: '一般段落',
    keywords: ['text', 'paragraph', 'plain', '段落'],
    icon: <Type aria-hidden="true" size={18} />,
  },
  {
    id: 'HeadingOne',
    title: '標題 1',
    description: '大型章節標題',
    keywords: ['h1', 'heading', 'title', '標題'],
    icon: <Heading1 aria-hidden="true" size={18} />,
  },
  {
    id: 'HeadingTwo',
    title: '標題 2',
    description: '中型章節標題',
    keywords: ['h2', 'heading', 'section', '標題'],
    icon: <Heading2 aria-hidden="true" size={18} />,
  },
  {
    id: 'HeadingThree',
    title: '標題 3',
    description: '小型章節標題',
    keywords: ['h3', 'heading', 'subsection', '標題'],
    icon: <Heading3 aria-hidden="true" size={18} />,
  },
  {
    id: 'BulletedList',
    title: '項目清單',
    description: '以圓點列出項目',
    keywords: ['bulleted list', 'ul', 'bullet', '清單'],
    icon: <List aria-hidden="true" size={18} />,
  },
  {
    id: 'NumberedList',
    title: '編號清單',
    description: '依序編號的清單',
    keywords: ['numbered list', 'ol', 'number', '清單'],
    icon: <ListOrdered aria-hidden="true" size={18} />,
  },
  {
    id: 'TodoList',
    title: '待辦清單',
    description: '可勾選的工作項目',
    keywords: ['todo', 'task', 'checkbox', '待辦'],
    icon: <CheckSquare aria-hidden="true" size={18} />,
  },
  {
    id: 'Blockquote',
    title: '引言',
    description: '引用一段文字',
    keywords: ['blockquote', 'quote', '引用'],
    icon: <Quote aria-hidden="true" size={18} />,
  },
  {
    id: 'Code',
    title: '程式碼',
    description: '程式碼區塊',
    keywords: ['code', 'pre', 'snippet', '程式'],
    icon: <Code2 aria-hidden="true" size={18} />,
  },
  {
    id: 'Image',
    title: '圖片',
    description: '上傳或顯示圖片',
    keywords: ['image', 'photo', 'picture', 'media', '照片'],
    icon: <ImageIcon aria-hidden="true" size={18} />,
  },
  {
    id: 'ImageCarousel',
    title: '圖片輪播',
    description: '選擇多張圖片，一次顯示一張',
    keywords: [
      'image',
      'carousel',
      'slider',
      'slideshow',
      'gallery',
      'photos',
      '圖片',
      '輪播',
      '相簿',
      '幻燈片',
    ],
    icon: <GalleryHorizontal aria-hidden="true" size={18} />,
  },
  {
    // One entry for every pasted address: a link, or a card for an X post,
    // a GitHub repository or any page (bookmark).
    id: 'LinkPicker',
    title: '連結',
    description: '貼上網址，選擇顯示為連結或卡片（X 貼文、GitHub、書籤）',
    keywords: [
      'link',
      'url',
      'card',
      'twitter',
      'x',
      'tweet',
      'github',
      'repo',
      'repository',
      'bookmark',
      'web',
      '連結',
      '網址',
      '卡片',
      '推特',
      '推文',
      '貼文',
      '程式庫',
      '書籤',
    ],
    icon: <Link2 aria-hidden="true" size={18} />,
  },
  {
    id: 'VideoEmbed',
    title: '嵌入影片',
    description: 'YouTube 影片',
    keywords: ['video', 'youtube', 'iframe', 'embed', '影片'],
    icon: <Play aria-hidden="true" size={18} />,
  },
  // GitHub cards and bookmarks are made from 連結; archify diagrams by ✦ AI.
  ...COMPONENTS.filter(
    (spec) => !['GitHubCard', 'Bookmark', 'ArchifyDiagram'].includes(spec.name)
  ).map((spec) => ({
    id: spec.block,
    ...spec.slash,
    icon: componentIcon(spec),
  })),
  {
    id: 'Divider',
    title: '分隔線',
    description: '分隔段落',
    keywords: ['divider', 'hr', 'line'],
    icon: <Minus aria-hidden="true" size={18} />,
  },
  {
    id: 'Table',
    title: '表格',
    description: '簡單表格',
    keywords: ['table', 'grid'],
    icon: <Table2 aria-hidden="true" size={18} />,
  },
];

/** The name shown beside each item: typing it brings that item first. */
export const YOOPTA_SLASH_ALIASES = slashAliases(YOOPTA_SLASH_ITEMS);

/** Best matches first (see rankSlashItems). */
export function slashItemsFor(
  query: string,
  items: readonly SlashCommandItem[] = YOOPTA_SLASH_ITEMS
) {
  return rankSlashItems(query, items);
}

export const OK_SNIPPETS = [
  { label: '財務資料', value: '<FinanceView />\n' },
  ...COMPONENTS.map((spec) => ({
    label: spec.slash.title,
    value: `${spec.snippet}\n`,
  })),
  { label: '影片', value: '<VideoEmbed url="" title="YouTube 影片" />\n' },
  {
    label: 'Note',
    value: '> [!NOTE]\n> Write the note here.\n',
  },
  {
    label: 'Warning',
    value: '> [!WARNING]\n> Describe the risk here.\n',
  },
  {
    label: 'Details',
    value:
      '<details>\n<summary>Title</summary>\n\nHidden content.\n\n</details>\n',
  },
  {
    label: 'Mermaid',
    value: '```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n',
  },
  {
    label: 'HTML',
    value: '```html preview\n<div>Interactive preview</div>\n```\n',
  },
  {
    label: '多語言程式碼分頁',
    value: `<CodeBlockTabs defaultValue="optimal">
  <CodeBlockTabsList>
    <CodeBlockTabsTrigger value="optimal">最佳解 (Optimal)</CodeBlockTabsTrigger>
    <CodeBlockTabsTrigger value="alternative">其他解法 (Alternative)</CodeBlockTabsTrigger>
  </CodeBlockTabsList>
  <CodeBlockTab value="optimal">

\`\`\`cpp
// 最佳解法
\`\`\`

  </CodeBlockTab>
  <CodeBlockTab value="alternative">

\`\`\`python
# 其他解法或不同語言實作
\`\`\`

  </CodeBlockTab>
</CodeBlockTabs>
`,
  },
  {
    label: '測試案例驗證',
    value: '<TestCaseRunner />\n',
  },
  {
    label: 'LeetCode 統計看板',
    value: '<LeetCodeStats database="" />\n',
  },
  {
    label: '程式碼沙盒',
    value: '<CodeSandbox lang="javascript" code="" />\n',
  },
  {
    label: 'Tabs',
    value:
      '<Tabs>\n<Tab label="One">\n\nFirst tab.\n\n</Tab>\n<Tab label="Two">\n\nSecond tab.\n\n</Tab>\n</Tabs>\n',
  },
];
