import Blockquote from '@yoopta/blockquote';
import Divider from '@yoopta/divider';
import YooptaEditor, {
  createYooptaEditor,
  type SlateElement,
  type YooptaContentValue,
} from '@yoopta/editor';
import { markdown as yooptaMarkdown } from '@yoopta/exports';
import Headings from '@yoopta/headings';
import Image from '@yoopta/image';
import Link from '@yoopta/link';
import { BulletedList, NumberedList, TodoList } from '@yoopta/lists';
import { Bold, CodeMark, Italic, Strike, Underline } from '@yoopta/marks';
import Paragraph from '@yoopta/paragraph';
import Table from '@yoopta/table';
import { applyTheme } from '@yoopta/themes-shadcn';
import { createPortal } from 'react-dom';
import { createAnnotation } from '../../lib/annotations.mjs';
import { declaresNotByAi } from '../../lib/authorship';
import { couldBeDate, dateOptions, dayString } from '../../lib/date-mention';
import { selectionAnchor } from '../../lib/editor-draft.mjs';
import {
  type EmojiEntry,
  loadEmojiIndex,
  searchEmoji,
} from '../../lib/emoji-search';
import { excerptBoundary } from '../../lib/excerpt-boundary';
import {
  IMAGE_PICKER_ACCEPT,
  imageFileMime,
  isImageFile,
} from '../../lib/image-files';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { localDay } from '../../lib/local-day.mjs';
import { getMarkdownStats, getTextStats } from '../../lib/markdown-stats';
import {
  applyNotePatch,
  createNotePatch,
  isNotePatch,
  type NotePatch,
} from '../../lib/note-patch';
import {
  effectivePageDefaults,
  effectiveSidebarHidden,
  SIDEBAR_SECTIONS,
  sidebarSections,
} from '../../lib/note-preferences';
import { summaryFreshness, summaryProvenance } from '../../lib/page-notes.mjs';
import { templateAvailable, templateFeature } from '../../lib/template-scope';
import {
  instantiateTemplate,
  TEMPLATE_VALUES,
  type TemplateValueName,
  templateTitle,
} from '../../lib/templates';
import { trashedWith as groupedTrashPages } from '../../lib/trash-pages.mjs';
import type {
  EmptyTrashResult,
  RestoreResult,
  TrashMoveItem,
  TrashMoveResult,
  TrashTarget,
} from '../../lib/trash-results';
import { mergeEmptyTrashResults } from '../../lib/trash-results';
import { reviewedTrashTarget } from '../../lib/trash-review';
import { featureLabel, workspaceFeatures } from '../../lib/workspace-features';
import {
  AI_EDITABLE_TYPES,
  captureBlockRange,
  replaceSelectedText,
  selectedPostUrl,
  splitSelectedParagraph,
} from './ai-scope';
import { BlockDeletionControls, TouchBlockMenu } from './BlockDeletionControls';
import { withBlockHistory } from './block-history';
import { copyText, uniqueId } from './browser-utils';
import type { ChatEditorDraft, ChatProposal } from './ChatView';
import { CompactNoteActions } from './CompactNoteActions';
import { COMPONENT_PLUGINS, componentIcon } from './ComponentBlocks';
import { CrossBlockSelection } from './CrossBlockSelection';
import { CrossSelectionColorTrigger } from './CrossSelectionColorTrigger';
import { caretElement, syncPathToCaret } from './caret-block';
import { mergeCatalogSnapshot } from './catalog-updates';
import {
  type EditorProposalRecord,
  type EditorState,
  planEditorProposal,
  planEditorRevert,
} from './chat-editor-proposal';
import { BackgroundMark, ColorMark } from './color-marks';
import { handleColumnKeys } from './column-keys';
import {
  COMPONENTS,
  componentByBlock,
  componentByName,
  writeComponent,
} from './component-registry';
import { handleContainerKeys } from './container-keys';
import { DatabaseHost, DatabaseView, RowProperties } from './DatabaseView';
import { DateMention } from './DateMentionPlugin';
import { DocumentOutline } from './DocumentOutline';
import { type DocumentTool, DocumentTools } from './DocumentTools';
import { DraftCompareDialog } from './DraftCompareDialog';
import { withDocumentTimestamps } from './document-timestamps';
import { sameDraftSnapshot } from './draft-inventory';
import {
  compareDraft,
  type DraftComparison,
  describeChanges,
} from './draft-offer';
import { EditableLink, PAGE_LINK_EVENT } from './EditableLink';
import { EDIT_LINK_EVENT, EditorContextMenu } from './EditorContextMenu';
import { ExportBlueprintDialog } from './ExportBlueprintDialog';
import {
  beginEditorTextDrag,
  clearEditorBlockSelection,
  handleEditorDelete,
} from './editor-deletion';
import { flushBlockReports, ignoreSupersededReports } from './editor-reports';
import {
  contentScroll,
  restoreScroll,
  revealInEditor,
  visualEditorRoot,
} from './editor-reveal';
import { followNewLine, leaveLinkEnd } from './enter-follow';
import { KnowledgeFinance } from './FinanceBlock';
import { FindBar } from './FindBar';
import {
  FootnoteReference,
  KnowledgeFootnote,
  nextFootnoteLabel,
} from './FootnotePlugins';
import { FINANCE_TABS, type FinanceTab } from './finance-tabs';
import { changedFrontmatter } from './frontmatter-changes';
import {
  buildFrontmatter,
  draftSignature,
  EMPTY_FORM,
  type FormState,
  getFormState,
  type PostDetail,
} from './frontmatter-form';
import { GitPanel } from './GitPanel';
import { HistoryPanel } from './HistoryPanel';
import { ImageBlock } from './ImageBlock';
import { ImageCarousel } from './ImageCarousel';
import { ImageGallery } from './ImageGallery';
import { InlineAi, type InlineAiResult } from './InlineAi';
import { imageProps } from './image-model';
import { ImeComposition, ImeHeld } from './ime-composition';
import { planIncrementalMdx } from './incremental-mdx';
import {
  INLINE_AI_SPACE_EVENT,
  type InlineAiTarget,
  type InlineAiTrigger,
  isEmptyParagraph,
  isInlineAiShortcut,
  readSpaceTrigger,
} from './inline-ai';
import { installIosGestures } from './ios-gestures';
import { KeyboardViewport } from './KeyboardViewport';
import {
  KnowledgeCallout,
  KnowledgeCode,
  KnowledgeColumns,
  KnowledgeSource,
  KnowledgeToggle,
} from './KnowledgePlugins';
import { Library } from './Library';
import { KnowledgeLinkPicker } from './LinkPickerBlock';
import { LinkRenameRecoveryPanel } from './LinkRenameRecoveryPanel';
import { LocalDraftsDialog } from './LocalDraftsDialog';
import { recordVisit } from './library-model';
import { KnowledgeMail } from './MailBlock';
import { MiniCalendar } from './MiniCalendar';
import { MobileEditHistory } from './MobileEditHistory';
import { FinanceTabBar, MobileTabBar } from './MobileTabBar';
import { MovePage } from './MovePage';
import { blockShortcut, inlineShortcut } from './markdown-shortcuts';
import {
  hasExcerptBoundaryBlock,
  loadMdx,
  type MdxSession,
  saveMdx,
} from './mdx-adapter';
import { type MenuPlacement, menuStyle, placeMenu } from './menu-placement';
import { NewWorkspaceDialog } from './NewWorkspaceDialog';
import { NoteConflictReview } from './NoteConflictReview';
import { NoteTags } from './NoteTags';
import { NotionImportDialog } from './NotionImportDialog';
import {
  BulletedListItem,
  NumberedListItem,
  TodoListItem,
} from './NumberedListItem';
import { autoMergeNote } from './note-auto-merge';
import {
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
  projectConflictFrontmatter,
} from './note-conflicts';
import { persistDraftResume, planDraftResume } from './note-draft-resume';
import {
  browserDraftStore,
  decideDraft,
  draftKey,
  draftRecoverySession,
  draftSession,
  draftWriterGone,
  type NoteDraft,
  obsoleteDrafts,
} from './note-drafts';
import {
  compileNoteMerge,
  isNoteMergeDraft,
  type NoteMergeDraft,
} from './note-merge';
import {
  hasUnconfirmedRecoveryCopy,
  isNoteRecoveryCopy,
  type NoteRecoveryCopy,
  privateRecoveryFrontmatter,
  recoveryMetadataMatches,
} from './note-recovery';
import {
  FINANCE_APP,
  LINKED_WORKSPACE,
  type NotesEntry,
  notesState,
  notesUrl,
  ownWorkspace,
  parseOpened,
  readNotesEntry,
  rememberOpened,
  sameNotesEntry,
} from './notes-history';
import { OfflinePageControl } from './OfflinePageControl';
import { isServingOffline, onOfflineChange } from './offline-api';
import { pendingOfflineAttachments } from './offline-attachments';
import { isOfflineEditDraft } from './offline-edit-draft';
import { queuePhoto } from './offline-photos';
import { DRAFTS_SYNCED } from './offline-sync';
import { PageBacklinks } from './PageBacklinks';
import { CoverPicker, IconPicker } from './PageDecor';
import { PagePresence } from './PagePresence';
import { type PageMove, PageTree } from './PageTree';
import { PublicationPanel } from './PublicationPanel';
import { PublicSummaryPanel } from './PublicSummaryPanel';
import {
  FileUploadContext,
  ImageBlockFilesContext,
  ImageUploadContext,
  noteImageUrl,
  PagePathContext,
  type UploadedFile,
} from './page-context';
import {
  findLinkTrigger,
  headingQuery,
  opensLinkTrigger,
} from './page-link-trigger';
import { planPageTrash } from './page-trash-plan';
import { keepLineBreaks, normalizePasted, pasteKind } from './paste-markdown';
import {
  isPendingNoteSave,
  matchesPendingSave,
  NoteSaveError,
  OFFLINE_SAVE_MESSAGE,
  type PendingNoteSave,
  retainDraftBeforeSave,
  sendPendingNoteSave,
} from './pending-note-save';
import {
  getImageAlt,
  getPostTimelineDates,
  joinList,
  listValues,
  type PostSummary,
  slugify,
  splitList,
} from './post-values';
import {
  PUBLICATION_LABELS,
  pagePublicationState,
  usePublicationStates,
} from './publication-status';
import { QuickCapture } from './QuickCapture';
import { type QuickCommand, QuickSwitcher } from './QuickSwitcher';
import { breadcrumb, searchPages } from './quick-search';
import { captureRefreshView } from './refresh-view';
import { errorText, fetchJson, fileToBase64 } from './request-utils';
import {
  SelectionColorPicker,
  type SelectionColorTarget,
} from './SelectionColorPicker';
import { aiRequest, ServerSettings, type SettingsPage } from './ServerSettings';
import { ShortcutHelp } from './ShortcutHelp';
import { SidePeek } from './SidePeek';
import { noteSaveState } from './save-state';
import { captureColorSelection } from './selection-colors';
import {
  groupSlashItems,
  rankSlashItems,
  readSlashHistory,
  recentSlashItems,
  recordSlashUse,
  type SlashHistory,
  slashAlias,
  slashAliases,
  slashCompletion,
  slashFeature,
  slashOpensAfter,
} from './slash-complete';
import type { SourceEditorHandle } from './source-editor';
import { HttpError, sourceReadFailure } from './source-read-failure';
import { retainSyncHistory } from './sync-editor-history';
import { traceSync } from './sync-timing';
import { TasksView } from './TasksView';
import { TemplateMenu } from './TemplateMenu';
import { TemplateScope } from './TemplateScope';
import { TemplateValue } from './TemplateValuePlugin';
import { useTrashConfirmation } from './TrashConfirmation';
import { MoveResults, PurgeResults } from './TrashOperationResults';
import { TrashRecoveryPanel } from './TrashRecoveryPanel';
import { type TrashActionResult, TrashView } from './TrashView';
import { handleTailClick } from './tail-click';
import {
  isMarkActive,
  linkInRange,
  type Mark,
  toggleMark,
} from './text-format';
import {
  applyTheme as applyAppearance,
  readThemePreference,
  THEME_KEY,
  type ThemePreference,
} from './theme';
import { pickAllBlocks } from './touch-block-selection';
import { extendTouchTextSelection } from './touch-text-selection';
import { requestTrash } from './trash-client';
import { NEW_CHAT, useAiChats, useAiDrawerChat } from './use-ai-chats';
import { useContextAnnotations } from './use-context-annotations';
import { useNetworkOnline } from './use-network-online';
import { useNotePreferences } from './use-note-preferences';
import {
  type FilterMode,
  type SortMode,
  usePageTreeFilter,
  useSidebarDrawer,
} from './use-page-tree';
import { useSaveReconnect } from './use-save-reconnect';
import { KnowledgeVideo } from './VideoBlock';
import { ViewportToolbar, ViewportToolbarRoot } from './ViewportToolbar';
import { WorkspaceContextMenu } from './WorkspaceContextMenu';
import {
  type WorkspaceRecord,
  WorkspaceSettings,
  type WorkspaceSettingsPage,
} from './WorkspaceSettings';
import { subscribeWorkspaceEvents } from './workspace-events';
import { KnowledgeXPost, KnowledgeXPostGrid } from './XPostBlock';
import { xPostCardSource } from './x-post-card-source';
import type { XPostSnapshot } from './x-post-model';
import '@yoopta/themes-shadcn/variables.css';
import { BlockDndContext, FloatingToolbar, SortableBlock } from '@yoopta/ui';
import {
  Bold as BoldIcon,
  Braces,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code,
  Code2,
  Columns2,
  Columns3,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FilePlus,
  FileText,
  FolderPlus,
  GalleryHorizontal,
  GitBranch,
  Globe,
  Heading1,
  Heading2,
  Heading3,
  History,
  Home,
  ImageIcon,
  Inbox as InboxIcon,
  Italic as ItalicIcon,
  Library as LibraryIcon,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  MoreHorizontal,
  PanelLeft,
  Play,
  Plus,
  Quote,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sigma,
  Smile,
  Sparkles,
  SquarePen,
  Star,
  Strikethrough,
  SunMoon,
  Superscript,
  Table2,
  Tag as TagIcon,
  Trash2,
  Type,
  Underline as UnderlineIcon,
  Upload,
  Wallet,
  Workflow,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  lazy,
  type MouseEvent,
  type ReactNode,
  Suspense,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type Descendant as SlateDescendant,
  Editor as SlateEditor,
  Node as SlateNode,
  Range as SlateRange,
  Text as SlateText,
  Transforms as SlateTransforms,
} from 'slate';
import { ReactEditor } from 'slate-react';

// Features opened on demand load after the editor shell.
const AnnotationPanel = lazy(() =>
  import('./AnnotationPanel').then((m) => ({ default: m.AnnotationPanel }))
);
const ChatView = lazy(() =>
  import('./ChatView').then((m) => ({ default: m.ChatView }))
);
const FinanceApp = lazy(() =>
  import('./FinanceApp').then((m) => ({ default: m.FinanceApp }))
);
const LeetCodeImportDialog = lazy(() =>
  import('./LeetCodeImportDialog').then((m) => ({
    default: m.LeetCodeImportDialog,
  }))
);
const NoteMergeEditor = lazy(() =>
  import('./NoteMergeEditor').then((m) => ({ default: m.NoteMergeEditor }))
);
const MdxSourceEditor = lazy(() =>
  import('./MdxSourceEditor').then((m) => ({ default: m.MdxSourceEditor }))
);

type Workspace = {
  id: string;
  name: string;
  publication: 'blog' | null;
  /** Feature packs this workspace offers (its own settings). */
  features?: string[];
  /** New-page layout and sidebar items, when they differ from preferences. */
  pageDefaults?: WorkspaceRecord['pageDefaults'];
  sidebarHidden?: WorkspaceRecord['sidebarHidden'];
};

type UploadedImage = {
  fileName: string;
  url: string;
  path: string;
};

type SlashCommandItem = {
  id: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  keywords: string[];
};

/** Natural sizes of the caret menus; they scroll when given less room. */
const SLASH_MENU_SIZE = { width: 320, height: 420 };
const LINK_MENU_SIZE = { width: 320, height: 360 };

type YooptaSlashState = {
  open: boolean;
  search: string;
  selected: number;
} & MenuPlacement;

type Mode = 'visual' | 'markdown';
type MarkdownView = 'write' | 'split' | 'preview';

const CmsImage = Image.extend({
  elements: { image: { render: ImageBlock } },
  options: { display: { title: '圖片', description: '上傳或貼入圖片' } },
});

const PLUGINS = [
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

const MARKS = [
  Bold,
  Italic,
  Strike,
  CodeMark,
  Underline,
  ColorMark,
  BackgroundMark,
];

const KNOWLEDGE_SNIPPETS: Record<string, string> = {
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

const SNIPPET_ITEMS: Record<string, Omit<SlashCommandItem, 'id'>> = {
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

const MAC_PLATFORM =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);

const YOOPTA_SLASH_ITEMS: SlashCommandItem[] = [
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
const YOOPTA_SLASH_ALIASES = slashAliases(YOOPTA_SLASH_ITEMS);

/** Best matches first (see rankSlashItems). */
function slashItemsFor(
  query: string,
  items: readonly SlashCommandItem[] = YOOPTA_SLASH_ITEMS
) {
  return rankSlashItems(query, items);
}

const OK_SNIPPETS = [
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

type WorkspaceChange = {
  type: 'page' | 'chat' | 'workspaces';
  path?: string;
  id?: string;
  /** File hash after the change; null when the file is gone. */
  revision?: string | null;
  delta?: { version: 1; patch: NotePatch; post: Omit<PostDetail, 'markdown'> };
};

type HeadingTarget = { text: string; slug: string; depth: number };
type LinkChoice =
  | { kind: 'page'; page: PostSummary; heading?: HeadingTarget }
  | { kind: 'date'; value: string; label: string }
  | { kind: 'emoji'; entry: EmojiEntry };

type SelectOptions = {
  /** Automatic refresh must follow a stable identity, never a filename. */
  expectedId?: string;
  refresh?: boolean;
  offerDraft?: boolean;
  /** push: new navigation, replace: same entry, none: already moved by popstate. */
  history?: 'push' | 'replace' | 'none';
  /** Scroll to and flash the first occurrence of this text after loading. */
  reveal?: string;
  /** `reveal` is a heading's text: match only that heading. */
  revealHeading?: boolean;
  confirmed?: boolean;
  mode?: Mode;
  scrollY?: number;
};

const OPENED_KEY = 'notes-recently-opened';
const VISITED_KEY = 'notes-last-visited';

/** A press outside an open menu closes it, as with other menus. */
function closeOnOutsidePress(event: SyntheticEvent<HTMLDetailsElement>) {
  const menu = event.currentTarget;
  if (!menu.open) return;
  const close = (press: PointerEvent) => {
    if (press.target instanceof Node && menu.contains(press.target)) return;
    menu.removeAttribute('open');
    document.removeEventListener('pointerdown', close, true);
  };
  document.addEventListener('pointerdown', close, true);
}

/** Esc closes a sidebar popover and returns focus to its button. */
function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || !event.currentTarget.open) return;
  event.stopPropagation();
  event.currentTarget.removeAttribute('open');
  event.currentTarget.querySelector('summary')?.focus();
}

const FILTER_LABELS: Record<FilterMode, string> = {
  all: '全部筆記',
  favorites: '收藏',
  published: 'Blog 已選用',
  drafts: '未匯出',
  trash: '垃圾桶',
};

export function CmsApp() {
  const editor = useMemo(
    () =>
      ignoreSupersededReports(
        createYooptaEditor({ plugins: PLUGINS, marks: MARKS })
      ),
    []
  );
  const textareaRef = useRef<SourceEditorHandle>(null);
  const editorPointerType = useRef('mouse');
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const syncingEditor = useRef(false);
  const mdxSession = useRef<MdxSession | null>(null);
  const visualInvalid = useRef(false);
  const [syntaxError, setSyntaxError] = useState('');
  const [allPosts, setPosts] = useState<PostSummary[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<
    'loading' | 'ready' | 'failed'
  >('loading');
  const [catalogHasSnapshot, setCatalogHasSnapshot] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(
    FINANCE_APP
      ? []
      : [
          { id: 'personal', name: '個人筆記', publication: null },
          { id: 'blog', name: 'Blog', publication: 'blog' },
        ]
  );
  const [workspaceId, setWorkspaceId] = useState(
    () =>
      new URLSearchParams(window.location.search).get('workspace') ||
      (FINANCE_APP && localStorage.getItem('finance-workspace')) ||
      localStorage.getItem('notes-workspace') ||
      'personal'
  );
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [exportBlueprintOpen, setExportBlueprintOpen] = useState(false);
  const [notionImportOpen, setNotionImportOpen] = useState(false);
  const [leetcodeImportOpen, setLeetCodeImportOpen] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [workspaceDirectories, setWorkspaceDirectories] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [markdown, setMarkdown] = useState('');
  const [excerptBoundaryPresent, setExcerptBoundaryPresent] = useState(false);
  const summaryState = useMemo(
    () =>
      summaryFreshness(markdown, form.aiSummary ?? '', form.aiSummarySource),
    [markdown, form.aiSummary, form.aiSummarySource]
  );
  // true opens settings at its first page; a page name opens that page.
  const [serverSettingsOpen, setServerSettingsOpen] = useState<
    boolean | SettingsPage
  >(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const aiTriggerRef = useRef<HTMLButtonElement>(null);
  const [aiDrawerChatId, setAiDrawerChatId] = useAiDrawerChat();
  const [selectionColors, setSelectionColors] =
    useState<SelectionColorTarget | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  // Inline AI below a block; its preview is never note content.
  const [inlineAi, setInlineAi] = useState<InlineAiTarget | null>(null);
  const openInlineAiRef = useRef<
    (
      trigger: InlineAiTrigger,
      scope?: { blockId: string; selectedText?: string; range?: SlateRange }
    ) => boolean
  >(() => false);
  // The empty line inline AI was dismissed on: the next Space there types.
  const inlineSpaceDismissed = useRef<string | null>(null);
  const [spaceTrigger, setSpaceTrigger] = useState(() =>
    typeof localStorage === 'undefined' ? true : readSpaceTrigger(localStorage)
  );
  useEffect(() => installIosGestures(), []);
  useEffect(() => {
    const update = () => setSpaceTrigger(readSpaceTrigger(localStorage));
    window.addEventListener(INLINE_AI_SPACE_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(INLINE_AI_SPACE_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  const [mode, setMode] = useState<Mode>('markdown');
  const [selectedText, setSelectedText] = useState('');
  const [aiSelection, setAiSelection] = useState('');
  // The page the AI panel was expanded from, for ⤡ and its context chip.
  const [aiReturn, setAiReturn] = useState<{
    path: string;
    id: string;
    title: string;
  } | null>(null);
  useEffect(() => {
    const updateSelection = () => {
      const selection = window.getSelection();
      const anchor =
        selection?.anchorNode instanceof Element
          ? selection.anchorNode
          : selection?.anchorNode?.parentElement;
      const insideEditor = Boolean(
        anchor?.closest(
          '.cms-editor .yoopta-editor, .cms-source-host .cm-content'
        )
      );
      const text =
        selection && !selection.isCollapsed && insideEditor
          ? selection.toString()
          : '';
      setSelectedText((current) => (current === text ? current : text));
      // The AI panel keeps the last editor selection while its own input
      // has focus; a click back in the note replaces or clears it.
      if (insideEditor)
        setAiSelection((current) => (current === text ? current : text));
    };

    document.addEventListener('selectionchange', updateSelection);
    return () =>
      document.removeEventListener('selectionchange', updateSelection);
  }, []);
  const [sourceJump, setSourceJump] = useState<{ offset: number } | null>(null);
  useEffect(() => {
    if (sourceJump === null || mode !== 'markdown') return;
    let selectionFrame = 0;
    const frame = requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      selectionFrame = requestAnimationFrame(() => {
        textarea.setSelectionRange(sourceJump.offset, sourceJump.offset);
        setSourceJump(null);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(selectionFrame);
    };
  }, [sourceJump, mode]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page or mode ends inline AI without changing the note.
  useEffect(() => {
    setAiSelection('');
    setInlineAi(null);
    inlineSpaceDismissed.current = null;
  }, [selectedPath, mode]);
  const [markdownView, setMarkdownView] = useState<MarkdownView>('split');
  const [status, setStatus] = useState('Loading posts...');
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [retryableSave, setRetryableSave] = useState(false);
  const pendingNoteSaveRef = useRef<unknown>(undefined);
  const mergeDraftRef = useRef<unknown>(undefined);
  const [mergeDraft, setMergeDraft] = useState<unknown>(undefined);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeError, setMergeError] = useState('');
  const [mergeStoredId, setMergeStoredId] = useState('');
  const updateMergeDraft = (value: unknown) => {
    mergeDraftRef.current = value;
    setMergeDraft(value);
    setMergeStoredId('');
    if (value === undefined) setMergeOpen(false);
  };
  const retainDraftOnWriteRef = useRef(false);
  const recoveryCopyRef = useRef<unknown>(undefined);
  const [recoveryCopy, setRecoveryCopy] = useState<unknown>(undefined);
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const updateRecoveryCopy = (value: unknown) => {
    recoveryCopyRef.current = value;
    setRecoveryCopy(value);
  };
  const restoredDraftsRef = useRef<{ key: string; version: string }[]>([]);
  const networkOnline = useNetworkOnline();
  const [refreshError, setRefreshError] = useState('');
  const [dirty, setDirty] = useState(false);
  const inputVersionRef = useRef(0);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [conflictReview, setConflictReview] = useState<{
    id: string;
    remote?: PostDetail;
    busy: boolean;
    error: string;
  } | null>(null);
  const conflictReviewRequestRef = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: A different document invalidates an in-flight comparison.
  useEffect(() => {
    conflictReviewRequestRef.current++;
    setConflictReview(null);
  }, [selectedPath, workspaceId]);
  const revisionRef = useRef<string | undefined>(undefined);
  const savingRef = useRef(false);
  const saveAttemptRef = useRef(0);
  const catalogRequestRef = useRef(0);
  const summarySequenceRef = useRef(0);
  const summaryRequestsRef = useRef(new Map<string, number>());
  const summaryMutationsRef = useRef(new Map<string, number>());
  const catalogMutationRef = useRef(0);
  const currentRef = useRef({ markdown, form, selectedPath });
  currentRef.current = { markdown, form, selectedPath };
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  /**
   * Yoopta can report typing late, so `dirty` and the recorded markdown lag
   * behind the editor. Bring them up to date before the editor is replaced.
   */
  const settleEditorInput = () => {
    if (modeRef.current === 'visual') flushBlockReports(editor);
  };
  const storedDraftRef = useRef('');
  const workspaceIdRef = useRef(workspaceId);
  workspaceIdRef.current = workspaceId;
  const activeRef = useRef(false);
  const selectionRequestRef = useRef(0);
  const selectionLoadingRef = useRef(0);
  const cancelRefreshViewRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelRefreshViewRef.current?.(), []);
  const editorDocumentRef = useRef(0);
  /** The form as last read from or written to the file; saves send only changes. */
  const savedFormRef = useRef<FormState | null>(null);
  const baseSnapshotRef = useRef<unknown>(undefined);
  const snapshotOf = (post: PostDetail): NoteConflictSnapshot => ({
    revision: post.revision,
    markdown: post.markdown,
    frontmatter: structuredClone(post.frontmatter),
  });
  const loadForm = (post: PostDetail) => {
    const loaded = getFormState(post);
    savedFormRef.current = loaded;
    baseSnapshotRef.current = snapshotOf(post);
    setForm(loaded);
  };
  const drafts = useMemo(() => browserDraftStore(), []);
  const draftSessionId = useMemo(() => draftSession(), []);
  const predecessorSession = useMemo(() => draftRecoverySession(), []);
  /** Draft identity of the open page: its ID, or `new:<id>` before the first save. */
  const draftPageRef = useRef('');
  const [draftOffer, setDraftOffer] = useState<{
    draft: NoteDraft;
    stale: boolean;
    others: number;
    /** What the draft and the server each changed; absent for special drafts. */
    comparison?: DraftComparison;
    /** The server page the comparison was made against. */
    post?: PostDetail;
  } | null>(null);
  const [draftCompareOpen, setDraftCompareOpen] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');
  const [localDraftsOpen, setLocalDraftsOpen] = useState(false);
  const [requestedDraftKey, setRequestedDraftKey] = useState(
    () => new URLSearchParams(window.location.search).get('draft') ?? undefined
  );
  const recoveryModeRef = useRef<
    | {
        id: string;
        path: string;
        baseRevision?: string;
        reason: 'missing' | 'unbased' | 'moved' | 'trash' | 'unverified';
      }
    | undefined
  >(undefined);
  const [recoveryMode, setRecoveryMode] =
    useState<typeof recoveryModeRef.current>();
  const updateRecoveryMode = (value: typeof recoveryModeRef.current) => {
    recoveryModeRef.current = value;
    setRecoveryMode(value);
  };
  useEffect(() => {
    if (requestedDraftKey) setLocalDraftsOpen(true);
  }, [requestedDraftKey]);
  const trashConfirmation = useTrashConfirmation(workspaces);
  const [trashNotice, setTrashNotice] = useState<{
    message: string;
    workspaces: string[];
    items: TrashMoveItem[];
  }>();
  const [purgeReport, setPurgeReport] = useState<{
    workspaceId: string;
    report: EmptyTrashResult;
  }>();
  const [trashBusy, setTrashBusy] = useState(false);
  const trashBusyRef = useRef(false);
  const restoreBusyRef = useRef(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [localDraft, setLocalDraft] = useState<'idle' | 'stored' | 'failed'>(
    'idle'
  );
  const [unsavedNew, setUnsavedNew] = useState<NoteDraft[]>([]);
  const displayedEntryRef = useRef<NotesEntry | null>(null);
  const initialWorkspace = useRef(workspaceId);
  const [openedIds, setOpenedIds] = useState<Record<string, string[]>>(() => {
    try {
      return parseOpened(localStorage.getItem(OPENED_KEY));
    } catch {
      return {};
    }
  });
  const [draggingImage, setDraggingImage] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(0);
  const uploadingRef = useRef(false);
  const imageInsertAtRef = useRef<number | undefined>(undefined);
  const [recentUploads, setRecentUploads] = useState<UploadedImage[]>([]);
  const [previewUrl, setPreviewUrl] = useState('');
  const pageSettingsRef = useRef<HTMLDivElement>(null);
  const insightsRef = useRef<HTMLDivElement>(null);
  const annotationTriggerRef = useRef<HTMLButtonElement>(null);
  const openInsights = (tab: 'annotations' | 'summary') => {
    if (tab === 'annotations') {
      annotationController.show();
      return;
    }
    annotationController.close();
    setAiOpen(false);
    insightsRef.current?.showPopover();
    requestAnimationFrame(() => {
      if (insightsRef.current) insightsRef.current.scrollTop = 0;
      insightsRef.current
        ?.querySelector<HTMLButtonElement>(`[data-insights-tab="${tab}"]`)
        ?.focus();
    });
  };
  const slashBlockRef = useRef<string | null>(null);
  const [pageLinkMenu, setPageLinkMenu] = useState<
    | ({
        blockId: string;
        path: number[];
        start: number;
        query: string;
        /** `[[` links to pages; `@` also offers dates; `:` picks an emoji. */
        opener: 'link' | 'mention' | 'emoji';
        selected: number;
      } & MenuPlacement)
    | null
  >(null);
  const [decorPicker, setDecorPicker] = useState<'icon' | 'cover' | null>(null);
  const [subPage, setSubPage] = useState<{
    blockId: string;
    path: number[];
    start: number;
    end: number;
    x: number;
    y: number;
    title: string;
    busy: boolean;
  } | null>(null);
  // Handlers registered with Yoopta may be older closures; read the live menu here.
  const pageLinkMenuRef = useRef(pageLinkMenu);
  pageLinkMenuRef.current = pageLinkMenu;
  // When a bracket was last typed, and the trigger the user dismissed with Esc.
  const bracketTypedAt = useRef(0);
  const dismissedLink = useRef('');
  // biome-ignore lint/correctness/useExhaustiveDependencies: Only page switches close the link picker.
  useEffect(() => setPageLinkMenu(null), [selectedPath, mode]);
  const [yooptaSlash, setYooptaSlash] = useState<YooptaSlashState>({
    open: false,
    search: '',
    selected: 0,
    x: 0,
    y: 0,
    above: false,
    maxHeight: 0,
  });

  const { sidebarOpen, setSidebarOpen, sidebarRef, sidebarToggleRef } =
    useSidebarDrawer();

  const currentWorkspace =
    workspaces.find((item) => item.id === workspaceId) ?? workspaces[0];
  // 帳本 lists only finance workspaces; with none yet it offers to create one.
  const appWorkspaces = workspaces.filter(
    (item) => ownWorkspace(item) || item.id === workspaceId
  );
  const noLedger =
    FINANCE_APP &&
    catalogStatus === 'ready' &&
    workspaceId !== LINKED_WORKSPACE &&
    !workspaces.some(ownWorkspace);
  const publishingEnabled = currentWorkspace?.publication === 'blog';
  /** Templates offered here: this workspace's, shared ones, by feature. */
  const availableTemplates = useMemo(
    () => allPosts.filter((page) => templateAvailable(page, currentWorkspace)),
    [allPosts, currentWorkspace]
  );
  const posts = useMemo(
    () => allPosts.filter((post) => post.workspaceId === workspaceId),
    [allPosts, workspaceId]
  );
  const selectedPost = allPosts.find(
    (post) =>
      post.path === selectedPath &&
      (!draftPageRef.current || post.id === draftPageRef.current)
  );
  const selectedPostDates = selectedPost
    ? getPostTimelineDates(selectedPost)
    : null;
  const { pages: publicationPages, refresh: refreshPublication } =
    usePublicationStates();
  const selectedPublication = selectedPost
    ? publicationPages[selectedPost.id]
    : undefined;
  const selectedPublicationState = pagePublicationState(
    selectedPost?.id,
    publicationPages,
    publishingEnabled
  );
  // A published page whose saved note differs from its public snapshot.
  const [publicationChanged, setPublicationChanged] = useState(false);
  const selectedPublicationSnapshot = selectedPublication?.publishedAt;
  const selectedPostRevision = selectedPost?.revision;
  useEffect(() => {
    setPublicationChanged(false);
    if (!selectedPath || !selectedPublicationSnapshot) return;
    const abort = new AbortController();
    fetch(
      // The revision re-checks after every save.
      `/api/workspace/publication?path=${encodeURIComponent(selectedPath)}&revision=${encodeURIComponent(selectedPostRevision ?? '')}`,
      { signal: abort.signal }
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (result) setPublicationChanged(result.changed === true);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [selectedPath, selectedPublicationSnapshot, selectedPostRevision]);
  const annotationController = useContextAnnotations({
    editor,
    session: mdxSession,
    markdown,
    values: form.annotations,
    mode,
    pageId: selectedPost?.id ?? draftPageRef.current ?? 'new',
    workspaceId: form.workspaceId,
    disabled: Boolean(
      form.locked ||
        selectedPost?.deletedAt ||
        conflict ||
        syntaxError ||
        mergeDraft !== undefined ||
        recoveryMode !== undefined
    ),
    fallback: (blocks) => yooptaMarkdown.serialize(editor, blocks),
    onActivate: () => {
      setAiOpen(false);
      setOutlineOpen(false);
      insightsRef.current?.hidePopover();
      pageSettingsRef.current?.hidePopover();
    },
  });
  const selectDocumentTool = (tool: DocumentTool) => {
    if (tool === 'annotations') annotationController.show();
    else {
      annotationController.close();
      setOutlineOpen(tool === 'outline');
    }
  };
  useEffect(() => {
    if (aiOpen) setOutlineOpen(false);
  }, [aiOpen]);

  const recentlyOpened = (openedIds[workspaceId] ?? []).flatMap((id) => {
    const page = posts.find((post) => post.id === id && !post.deletedAt);
    return page ? [page] : [];
  });
  const stats = useMemo(() => getMarkdownStats(markdown), [markdown]);
  const selectedStats = useMemo(
    () => (selectedText ? getTextStats(selectedText) : null),
    [selectedText]
  );
  const pageLinkQuery = pageLinkMenu?.query;
  // `[[Page#heading`: the page whose headings are offered, if any.
  const pageLinkOpenedBy = pageLinkMenu?.opener;
  const headingSearch = useMemo(
    () =>
      pageLinkOpenedBy === 'link' && pageLinkQuery !== undefined
        ? headingQuery(pageLinkQuery)
        : null,
    [pageLinkOpenedBy, pageLinkQuery]
  );
  const headingPage = useMemo(
    () =>
      headingSearch
        ? headingSearch.page
          ? searchPages(
              allPosts.filter((post) => !post.deletedAt),
              headingSearch.page,
              { preferWorkspace: workspaceId, limit: 1, titleOnly: true }
            )[0]?.page
          : selectedPost
        : undefined,
    [headingSearch, allPosts, workspaceId, selectedPost]
  );
  const [pageHeadings, setPageHeadings] = useState<
    Record<string, HeadingTarget[]>
  >({});
  const headingPageId = headingPage?.id;
  const headingPageRevision = headingPage?.revision;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch when the page changes on disk
  useEffect(() => {
    if (!headingPageId) return;
    let live = true;
    fetch(`/api/workspace/index/page?id=${encodeURIComponent(headingPageId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((facts) => {
        if (live && facts)
          setPageHeadings((current) => ({
            ...current,
            [headingPageId]: facts.headings ?? [],
          }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [headingPageId, headingPageRevision]);
  const pageLinkResults = useMemo(() => {
    if (pageLinkQuery === undefined) return [];
    const candidates = allPosts.filter(
      (post) => !post.deletedAt && post.path !== selectedPath
    );
    if (pageLinkQuery.trim())
      return searchPages(candidates, pageLinkQuery, {
        preferWorkspace: workspaceId,
        limit: 8,
        titleOnly: true,
      }).map((result) => result.page);
    const recent = (openedIds[workspaceId] ?? []).flatMap((id) =>
      candidates.filter((post) => post.id === id)
    );
    const rest = candidates
      .filter(
        (post) => post.workspaceId === workspaceId && !recent.includes(post)
      )
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    return [...recent, ...rest].slice(0, 8);
  }, [pageLinkQuery, allPosts, selectedPath, workspaceId, openedIds]);
  const pageLinkOpener = pageLinkMenu?.opener;
  const [emojiIndex, setEmojiIndex] = useState<EmojiEntry[] | null>(null);
  useEffect(() => {
    if (pageLinkOpener === 'emoji' && !emojiIndex)
      loadEmojiIndex()
        .then(setEmojiIndex)
        .catch(() => {});
  }, [pageLinkOpener, emojiIndex]);
  /** What the picker offers: dates first for `@`, then pages. */
  const linkChoices = useMemo((): LinkChoice[] => {
    if (pageLinkQuery === undefined) return [];
    if (pageLinkOpener === 'emoji')
      return searchEmoji(emojiIndex ?? [], pageLinkQuery).map((entry) => ({
        kind: 'emoji' as const,
        entry,
      }));
    if (headingSearch) {
      if (!headingPage) return [];
      const wanted = headingSearch.heading.toLowerCase();
      return (pageHeadings[headingPage.id] ?? [])
        .filter((heading) => heading.text.toLowerCase().includes(wanted))
        .slice(0, 8)
        .map((heading) => ({
          kind: 'page' as const,
          page: headingPage,
          heading,
        }));
    }
    const pages = pageLinkResults.map((page) => ({
      kind: 'page' as const,
      page,
    }));
    if (pageLinkOpener !== 'mention') return pages;
    const dates = dateOptions(pageLinkQuery).map((date) => ({
      kind: 'date' as const,
      ...date,
    }));
    return [...dates, ...(pageLinkQuery.trim() ? pages : pages.slice(0, 5))];
  }, [
    pageLinkQuery,
    pageLinkOpener,
    pageLinkResults,
    emojiIndex,
    headingSearch,
    headingPage,
    pageHeadings,
  ]);
  const sourcePageLinks = useMemo(
    () =>
      allPosts
        .filter((post) => !post.deletedAt && post.path !== selectedPath)
        .sort(
          (a, b) =>
            Number(b.workspaceId === workspaceId) -
              Number(a.workspaceId === workspaceId) ||
            b.modifiedAt.localeCompare(a.modifiedAt)
        )
        .map((post) => ({
          id: post.id,
          title: post.title,
          // Same-named pages elsewhere must not win the default choice.
          boost: post.workspaceId === workspaceId ? 1 : 0,
          detail:
            post.workspaceId === workspaceId
              ? breadcrumb(post, allPosts).join(' / ')
              : (workspaces.find((item) => item.id === post.workspaceId)
                  ?.name ?? post.workspaceId),
        })),
    [allPosts, selectedPath, workspaceId, workspaces]
  );
  const backlinkKey = useMemo(
    () => allPosts.map((post) => post.revision).join(),
    [allPosts]
  );
  const workspaceLabel = (id: string) =>
    workspaces.find((item) => item.id === id)?.name ?? id;
  const canSave =
    recoveryMode === undefined &&
    mergeDraft === undefined &&
    dirty &&
    !syntaxError;
  const allTags = useMemo(
    () =>
      [...new Set(posts.flatMap((post) => listValues(post.tags)))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [posts]
  );
  const allCategories = useMemo(
    () =>
      [...new Set(posts.flatMap((post) => listValues(post.category)))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [posts]
  );
  const { query, setQuery, filter, setFilter, sort, setSort, filteredPosts } =
    usePageTreeFilter(posts, workspaceId);
  // Items used most lately, at the top of the bare / menu (this browser).
  const [slashHistory, setSlashHistory] = useState<SlashHistory>(() => {
    try {
      return readSlashHistory(window.localStorage);
    } catch {
      return {};
    }
  });
  // Feature packs this workspace turned on; their commands appear here.
  const workspaceFeatureIds = useMemo(
    () =>
      workspaceFeatures(
        workspaces.find((item) => item.id === workspaceId)?.features
      ),
    [workspaces, workspaceId]
  );
  const [availableSlashItems, hiddenSlashItems] = useMemo(() => {
    const on = (item: SlashCommandItem) => {
      const feature = slashFeature(item.id);
      return (
        (!feature || workspaceFeatureIds.includes(feature)) &&
        (item.id !== 'ExcerptBoundary' || !excerptBoundaryPresent)
      );
    };
    return [
      YOOPTA_SLASH_ITEMS.filter(on),
      YOOPTA_SLASH_ITEMS.filter((item) => !on(item)),
    ];
  }, [excerptBoundaryPresent, workspaceFeatureIds]);
  // A search that only matches commands of packs that are off says so.
  const hiddenSlashFeatures = useMemo(
    () =>
      yooptaSlash.search.trim()
        ? [
            ...new Set(
              slashItemsFor(yooptaSlash.search, hiddenSlashItems)
                .map((item) => slashFeature(item.id))
                .filter(Boolean) as string[]
            ),
          ]
        : [],
    [hiddenSlashItems, yooptaSlash.search]
  );
  const [workspaceSettingsOpen, setWorkspaceSettingsOpen] = useState<
    boolean | WorkspaceSettingsPage
  >(false);
  /** A workspace as the server returned it: cleared overrides disappear. */
  const replaceWorkspace = (updated: WorkspaceRecord) =>
    setWorkspaces((current) =>
      current.map((item) =>
        item.id === updated.id ? (updated as Workspace) : item
      )
    );
  // A bare / lists 最近使用, then sections; a query lists best matches.
  const yooptaSlashEntries = useMemo(
    () =>
      yooptaSlash.search.trim()
        ? slashItemsFor(yooptaSlash.search, availableSlashItems).map(
            (item) => ({
              item,
              section: '區塊',
            })
          )
        : groupSlashItems(
            availableSlashItems,
            recentSlashItems(slashHistory, availableSlashItems)
          ),
    [slashHistory, yooptaSlash.search, availableSlashItems]
  );
  const filteredYooptaSlashItems = useMemo(
    () => yooptaSlashEntries.map((entry) => entry.item),
    [yooptaSlashEntries]
  );
  // What Tab would add, shown in gray after the caret (/lin + "k").
  const slashGhost = yooptaSlash.open
    ? slashCompletion(
        yooptaSlash.search,
        filteredYooptaSlashItems,
        yooptaSlash.selected
      )?.text.slice(yooptaSlash.search.trim().length) || ''
    : '';
  const [ghostPlace, setGhostPlace] = useState<{
    left: number;
    top: number;
    height: number;
    font: {
      fontFamily: string;
      fontSize: string;
      fontWeight: string;
      fontStyle: string;
      letterSpacing: string;
    };
    color: string;
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again whenever the query or highlight changes
  useLayoutEffect(() => {
    if (!slashGhost) {
      setGhostPlace(null);
      return;
    }
    const place = () => {
      const selection = window.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const node = range?.startContainer;
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      // Only right after the typed query, never while an IME composes.
      if (
        !range?.collapsed ||
        !(element instanceof Element) ||
        !element.closest('.yoopta-editor') ||
        !(range.startContainer.textContent ?? '')
          .slice(0, range.startOffset)
          .endsWith(yooptaSlash.search)
      ) {
        setGhostPlace(null);
        return;
      }
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      if (!rect || (!rect.height && !rect.top)) {
        setGhostPlace(null);
        return;
      }
      const style = getComputedStyle(element);
      setGhostPlace({
        left: rect.right,
        top: rect.top,
        height: rect.height,
        // Safari leaves the font shorthand empty; copy its parts.
        font: {
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          letterSpacing: style.letterSpacing,
        },
        color: style.color,
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [slashGhost, yooptaSlash.search, yooptaSlash.selected]);

  const loadPosts = useCallback(async () => {
    const request = ++catalogRequestRef.current;
    const mutation = catalogMutationRef.current;
    setCatalogStatus('loading');
    try {
      const [payload, definitions] = await Promise.all([
        // Metadata only: page text is searched on the server.
        fetchJson<{ posts: PostSummary[] }>('/api/workspace/pages?markdown=0'),
        fetchJson<{ workspaces: Workspace[]; noteLayout?: string }>(
          '/api/workspace/workspaces'
        ),
      ]);
      if (request !== catalogRequestRef.current) return;
      setPosts((current) =>
        mergeCatalogSnapshot(
          payload.posts,
          current,
          new Set(
            [...summaryMutationsRef.current]
              .filter(([, version]) => version > mutation)
              .map(([id]) => id)
          )
        )
      );
      setWorkspaces(definitions.workspaces);
      setWorkspaceDirectories(definitions.noteLayout === 'workspace');
      // 筆記 and 帳本 are separate apps: each starts in one of its own
      // workspaces; a link naming another (帳本 → a note) still opens it.
      const own = definitions.workspaces.filter(ownWorkspace);
      const current = workspaceIdRef.current;
      // The ref too: the view opened next in this same tick reads it.
      workspaceIdRef.current =
        own.some((item) => item.id === current) ||
        (current === LINKED_WORKSPACE &&
          definitions.workspaces.some((item) => item.id === current))
          ? current
          : (own[0]?.id ?? 'personal');
      setWorkspaceId(workspaceIdRef.current);
      setCatalogHasSnapshot(true);
      setCatalogError('');
      setCatalogStatus('ready');
    } catch (reason) {
      if (request === catalogRequestRef.current) {
        setCatalogError(
          reason instanceof Error ? reason.message : String(reason)
        );
        setCatalogStatus('failed');
      }
      throw reason;
    }
  }, []);
  const refreshPages = () => void loadPosts().catch(() => {});
  // Back from the on-device copy: replace the offline page list with the server's.
  useEffect(
    () =>
      onOfflineChange((offline) => {
        if (!offline) void loadPosts().catch(() => {});
      }),
    [loadPosts]
  );

  const movePage = async (move: PageMove): Promise<boolean> => {
    if (dirty || savingRef.current || conflict || uploadingRef.current)
      return false;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const payload = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/move',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(move),
        }
      );
      if (selectedPath === payload.post.path) {
        revisionRef.current = payload.post.revision;
        loadForm(payload.post);
      }
      await loadPosts();
      setSort('manual');
      setStatus('頁面已移動；網址維持不變');
      return true;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.startsWith('409:') &&
        selectedPath === move.path
      )
        setConflict(true);
      setError(err instanceof Error ? err.message : String(err));
      await loadPosts().catch(() => {});
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const selectPostRef = useRef<
    (path: string, options?: SelectOptions) => Promise<boolean>
  >(async () => false);
  const openStartPageRef = useRef(async () => {});
  openStartPageRef.current = async () => {
    const chosen = await preferencesReady;
    if (chosen.startPage !== 'last') return;
    const id = parseOpened(localStorage.getItem(OPENED_KEY))[workspaceId]?.[0];
    if (!id) return;
    try {
      const { posts: found } = await fetchJson<{ posts: PostSummary[] }>(
        `/api/workspace/pages?id=${encodeURIComponent(id)}&markdown=0`
      );
      const page = found.find((post) => !post.deletedAt);
      // Only if nothing else was opened meanwhile.
      if (
        page &&
        !activeRef.current &&
        !new URLSearchParams(window.location.search).get('path')
      )
        await selectPostRef.current(page.path, { history: 'replace' });
    } catch {
      /* The home page stays. */
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: an explicit retry reruns initial deep-link selection after loading succeeds
  useEffect(() => {
    loadPosts()
      .then(() => {
        setStatus('Ready');
        const params = new URLSearchParams(window.location.search);
        const path = params.get('path');
        if (params.get('draft')) {
          setRequestedDraftKey(params.get('draft') ?? undefined);
          setLocalDraftsOpen(true);
          return;
        }
        if (path && !sessionStorage.getItem('cms-recovery'))
          void selectPostRef.current(path, { history: 'replace' });
        else if (!path && params.get('view') === 'library')
          openLibraryRef.current('none');
        else if (!path && params.get('view') === 'tasks')
          openTasksRef.current('none');
        else if (!path && params.get('view') === 'trash')
          openTrashRef.current('none');
        else if (
          !path &&
          (params.get('view') === 'finance' ||
            (FINANCE_APP && !params.get('view')))
        )
          // replace: the address names the workspace actually shown.
          openFinanceRef.current(
            'replace',
            (params.get('tab') as FinanceTab | null) ?? undefined
          );
        else if (!path && params.get('view') === 'chat' && params.get('chat'))
          openChatRef.current(params.get('chat') ?? '', 'none');
        else if (!path && !params.get('view')) void openStartPageRef.current();
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
        setStatus('Failed');
      });
  }, [loadPosts, catalogAttempt]);

  const refreshPostSummary = async (post: PostDetail) => {
    const catalog = catalogRequestRef.current;
    const request = ++summarySequenceRef.current;
    summaryRequestsRef.current.set(post.id, request);
    const payload = await fetchJson<{ posts: PostSummary[] }>(
      `/api/workspace/pages?id=${encodeURIComponent(post.id)}&omitMarkdownAt=${encodeURIComponent(post.revision)}`
    );
    if (
      request !== summaryRequestsRef.current.get(post.id) ||
      catalog !== catalogRequestRef.current
    )
      return;
    const summaries = payload.posts.map((summary) => {
      if (
        summary.id !== post.id ||
        (summary.markdown === undefined && summary.revision !== post.revision)
      )
        throw new Error('頁面摘要版本不符，請重新整理清單。');
      // The list keeps no page text (see loadPosts).
      const { markdown: _markdown, ...metadata } = summary;
      return metadata;
    });
    summaryMutationsRef.current.set(post.id, ++catalogMutationRef.current);
    setPosts((current) => [
      ...current.filter((item) => item.id !== post.id),
      ...summaries,
    ]);
  };

  const loadIntoEditor = (
    body: string,
    sourcePath = selectedPath,
    focusEmpty = true,
    preserveHistory = false
  ) => {
    const started = performance.now();
    if (preserveHistory)
      traceSync('apply-start', { revision: revisionRef.current });
    const measured = (kind: 'incremental' | 'full', changed: number) => {
      if (preserveHistory)
        traceSync('apply-end', {
          revision: revisionRef.current,
          kind,
          duration: performance.now() - started,
        });
      if (preserveHistory)
        performance.measure('notes:sync-apply', {
          start: started,
          end: performance.now(),
          detail: {
            kind,
            changed,
            blocks: Object.keys(editor.getEditorValue()).length,
          },
        });
    };
    try {
      syncingEditor.current = true;
      if (preserveHistory && mdxSession.current) {
        const plan = planIncrementalMdx(
          editor.getEditorValue(),
          mdxSession.current,
          body,
          (blocks) => yooptaMarkdown.serialize(editor, blocks)
        );
        if (plan) {
          const changed = new Set(plan.changed);
          for (const name of ['undos', 'redos'] as const) {
            const stack = editor.historyStack[name];
            let start = stack.length;
            while (
              start > 0 &&
              stack[start - 1].operations.every((op) =>
                op.type === 'set_slate'
                  ? !changed.has(op.blockId)
                  : op.type === 'set_block_path' ||
                    op.type === 'validate_block_paths'
              )
            )
              start--;
            editor.historyStack[name] = stack.slice(start);
          }
          mdxSession.current = plan.session;
          editor.withoutSavingHistory(() => {
            if (plan.changed.length)
              editor.applyTransforms(
                plan.changed.map((id) => ({
                  type: 'set_block_value' as const,
                  id,
                  value: plan.value[id].value as SlateElement[],
                  forceSlate: true,
                }))
              );
          });
          visualInvalid.current = false;
          setSyntaxError('');
          measured('incremental', plan.changed.length);
          return true;
        }
      }
      if (preserveHistory)
        traceSync('fallback', {
          revision: revisionRef.current,
          reason: 'full-mdx',
        });
      const { value, session } = loadMdx(
        body,
        sourcePath.endsWith('.md') ? 'md' : 'mdx'
      );
      const history = preserveHistory
        ? retainSyncHistory(editor, value, session)
        : undefined;
      setExcerptBoundaryPresent(hasExcerptBoundaryBlock(value));
      mdxSession.current = session;
      visualInvalid.current = false;
      setSyntaxError('');
      editor.withoutSavingHistory(() => {
        editor.setEditorValue(value);
        // The mounted Slate views for retained IDs still use these editors.
        if (history) Object.assign(editor.blockEditorsMap, history.editors);
        if (!Object.keys(value).length)
          editor.insertBlock('Paragraph', { focus: focusEmpty });
      });
      editor.historyStack.undos = history?.undos ?? [];
      editor.historyStack.redos = history?.redos ?? [];

      setStatus('Loaded into Yoopta');
      measured('full', Object.keys(value).length);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('MDX kept in source mode');
      return false;
    } finally {
      syncingEditor.current = false;
    }
  };

  const revealMatch = (
    term: string,
    inMode: Mode,
    source: string,
    heading = false
  ) => {
    if (inMode === 'visual') {
      revealInEditor(term, heading);
      return;
    }
    const offset = source
      .normalize('NFKC')
      .toLowerCase()
      .indexOf(term.normalize('NFKC').toLowerCase());
    if (offset >= 0) setSourceJump({ offset });
  };
  const [quickOpen, setQuickOpen] = useState(false);
  // Fieldsets do not disable contenteditable; Yoopta also needs readOnly.
  const pageLocked = Boolean(form.locked || selectedPost?.deletedAt);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing pages closes transient tag editing.
  useEffect(() => setTagPickerOpen(false), [selectedPath]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Mode or write-permission changes invalidate the remembered selection.
  useEffect(() => setSelectionColors(null), [mode, pageLocked, conflict]);
  // Yoopta 6 exposes this on its editor, not as a React prop. Set it before
  // mounting its context; changing the key refreshes memoized Slate consumers.
  editor.readOnly = pageLocked;
  /** In-page find (⌘F) and replace (⌘⇧H) for the visual editor. */
  const [find, setFind] = useState<{ query: string; replace: boolean } | null>(
    null
  );
  /** Full-page view in the main area: a note/home, or the Library. */
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    () => {
      try {
        return readThemePreference(localStorage.getItem(THEME_KEY));
      } catch {
        return 'system';
      }
    }
  );
  const chooseTheme = (next: ThemePreference) => {
    setThemePreference(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* Appearance is a per-browser convenience. */
    }
  };
  useEffect(() => {
    applyAppearance(themePreference);
    if (themePreference !== 'system') return;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => applyAppearance('system');
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, [themePreference]);
  const [view, setView] = useState<
    'notes' | 'library' | 'chat' | 'tasks' | 'trash' | 'finance'
  >('notes');
  const [financeTab, setFinanceTab] = useState<FinanceTab>('overview');
  // Bumped by ⌘K「記一筆」to focus the finance quick entry.
  const [financeEntry, setFinanceEntry] = useState(0);
  // Bumped by 帳本's tab bar: a tapped tab goes back to its first screen.
  const [financeHome, setFinanceHome] = useState(0);
  const [chatId, setChatId] = useState('');
  const [chatVersion, setChatVersion] = useState(0);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  /** Page shown in the side peek, by ID. */
  const [peekId, setPeekId] = useState('');
  const [calendarMonth, setCalendarMonth] = useState(() =>
    dayString(new Date()).slice(0, 7)
  );
  const [dailyDays, setDailyDays] = useState<Set<string>>(new Set());
  const [libraryTab, setLibraryTab] = useState<'chats'>();
  const { chats, visibleChats, loadChats } = useAiChats();
  // biome-ignore lint/correctness/useExhaustiveDependencies: posts changing may add a day
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/workspace/daily/month?workspace=${encodeURIComponent(workspaceId)}&month=${calendarMonth}`,
      { signal: controller.signal, cache: 'no-store' }
    )
      .then((response) => (response.ok ? response.json() : { days: [] }))
      .then((data: { days: { day: string }[] }) =>
        setDailyDays(new Set(data.days.map((item) => item.day)))
      )
      .catch(() => {});
    return () => controller.abort();
  }, [workspaceId, calendarMonth, allPosts]);
  const [visited, setVisited] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(VISITED_KEY) ?? '{}');
    } catch {
      return {};
    }
  });
  const {
    preferences,
    ready: preferencesReady,
    save: savePreferences,
  } = useNotePreferences();
  const sidebarHidden: string[] = effectiveSidebarHidden(
    preferences,
    currentWorkspace
  );
  const showInSidebar = (key: string) => !sidebarHidden.includes(key);
  const favoritePages = useMemo(
    () => posts.filter((post) => post.favorite && !post.deletedAt).slice(0, 12),
    [posts]
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const openFromSearch = (page: { path: string }, term?: string) => {
    setQuickOpen(false);
    setSidebarOpen(false);
    if (page.path === selectedPath) {
      if (term) revealMatch(term, mode, markdown);
      return;
    }
    void selectPost(page.path, { reveal: term }).catch((err) =>
      setError(err instanceof Error ? err.message : String(err))
    );
  };
  const findShortcutRef = useRef<(event: globalThis.KeyboardEvent) => void>(
    () => {}
  );
  const ime = useRef(new ImeComposition());
  // The link picker a composition closed; it continues with the committed text.
  const imeLinkMenu = useRef(new ImeHeld<NonNullable<typeof pageLinkMenu>>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing page or mode invalidates unfinished composition callbacks.
  useEffect(() => {
    ime.current.cancel();
    imeLinkMenu.current.take();
    return () => ime.current.cancel();
  }, [selectedPath, mode]);
  findShortcutRef.current = (event) => {
    if (ime.current.blocks(event)) return;
    // ⌥⌘N (Ctrl+Alt+N): quick capture. ⌘⇧N belongs to the browser.
    if (
      (event.metaKey || event.ctrlKey) &&
      event.altKey &&
      !event.shiftKey &&
      event.code === 'KeyN'
    ) {
      event.preventDefault();
      event.stopPropagation();
      setCaptureOpen(true);
      return;
    }
    // ⌘J (Ctrl+J): inline AI at the caret, selection or last block.
    if (isInlineAiShortcut(event, MAC_PLATFORM)) {
      if (!selectedPath && !activeRef.current) return;
      const focused =
        document.activeElement instanceof Element
          ? document.activeElement
          : null;
      if (
        document.querySelector('dialog[open]') ||
        focused?.closest('.cms-chat, .cms-inline-ai, .cms-inline-ai-sheet')
      ) {
        if (focused?.closest('.cms-inline-ai, .cms-inline-ai-sheet')) {
          event.preventDefault();
          event.stopPropagation();
          closeInlineAi('discard');
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (inlineAi) closeInlineAi('discard');
      else openInlineAi('shortcut');
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    // ⌘? (⌘⇧/): the shortcut list.
    if (event.key === '?' || (event.shiftKey && event.code === 'Slash')) {
      event.preventDefault();
      event.stopPropagation();
      setShortcutsOpen(true);
      return;
    }
    // ⌘⇧D: today's daily note.
    if (key === 'd' && event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      void openDailyRef.current();
      return;
    }
    const replace = event.shiftKey
      ? key === 'h'
      : key === 'h' && event.ctrlKey && !event.metaKey;
    if (!(replace || (key === 'f' && !event.shiftKey))) return;
    // The source editor has its own search; dialogs keep the browser's.
    if (
      mode !== 'visual' ||
      !selectedPath ||
      document.querySelector('dialog[open]')
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    const selection = window.getSelection();
    const selected =
      selection &&
      !selection.isCollapsed &&
      selection.anchorNode?.parentElement?.closest('[data-yoopta-block-id]')
        ? selection.toString().slice(0, 200)
        : '';
    setFind((current) => ({
      query: selected || current?.query || '',
      replace: replace || Boolean(current?.replace),
    }));
  };
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) =>
      findShortcutRef.current(event);
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page or mode closes the find bar
  useEffect(() => setFind(null), [selectedPath, mode]);
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (ime.current.blocks(event)) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
        return;
      const key = event.key.toLowerCase();
      if (key !== 'k' && key !== 'p') return;
      if (
        key === 'k' &&
        event.target instanceof HTMLTextAreaElement &&
        event.target.closest('.cms-annotation-composer')
      )
        return;
      if (document.querySelector('dialog[open]:not(.cms-quick-switcher)'))
        return;
      // With text selected in the editor, ⌘K keeps its link meaning.
      const selection = window.getSelection();
      if (
        key === 'k' &&
        selection &&
        !selection.isCollapsed &&
        selection.anchorNode?.parentElement?.closest(
          '[data-yoopta-block-id], .cm-editor'
        )
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setQuickOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  /** Leaves the current entry with its scroll/mode so Back can return there. */
  const pushEntry = (next: NotesEntry) => {
    const current = displayedEntryRef.current;
    if (current && sameNotesEntry(current, next)) {
      window.history.replaceState(
        notesState(next, { mode }),
        '',
        notesUrl(next)
      );
      return;
    }
    if (current)
      window.history.replaceState(
        notesState(current, { mode, scrollY: contentScroll() }),
        '',
        window.location.href
      );
    window.history.pushState(notesState(next, { mode }), '', notesUrl(next));
  };
  const writeEntry = (
    next: NotesEntry,
    how: SelectOptions['history'] = 'push',
    view: Parameters<typeof notesState>[1] = {}
  ) => {
    if (how === 'push') pushEntry(next);
    else if (how === 'replace')
      window.history.replaceState(notesState(next, view), '', notesUrl(next));
    displayedEntryRef.current = next;
  };

  /**
   * The open note's source cannot be verified any more: stop writing back and
   * keep the text on this device as a recoverable draft.
   */
  const pauseForUnverifiedSource = (expectedId: string, request: number) => {
    const localMarkdown = latestMarkdownRef.current();
    const originalPath = currentRef.current.selectedPath;
    updateRecoveryMode({
      id: expectedId,
      path: originalPath,
      baseRevision: revisionRef.current,
      reason: 'unverified',
    });
    setSelectedPath('');
    currentRef.current = {
      ...currentRef.current,
      markdown: localMarkdown,
      selectedPath: '',
    };
    setMarkdown(localMarkdown);
    dirtyRef.current = true;
    setDirty(true);
    setPreviewUrl('');
    setMode('markdown');
    modeRef.current = 'markdown';
    writeEntry(
      { workspaceId: currentRef.current.form.workspaceId, path: '' },
      'replace'
    );
    void writeDraftRef.current(localMarkdown)?.then(() => {
      if (request !== selectionRequestRef.current || !recoveryModeRef.current)
        return;
      writeEntry(
        {
          workspaceId: currentRef.current.form.workspaceId,
          path: '',
          draft: draftKey(expectedId, draftSessionId),
        },
        'replace'
      );
    });
  };

  const selectPost = async (
    path: string,
    options: SelectOptions = {},
    providedPost?: PostDetail
  ) => {
    if (savingRef.current || uploadingRef.current) return false;
    if (
      !options.confirmed &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟另一頁？'
      )
    )
      return false;
    settleEditorInput();
    if (
      dirtyRef.current ||
      pendingNoteSaveRef.current !== undefined ||
      mergeDraftRef.current !== undefined
    )
      void writeDraftRef.current(latestMarkdownRef.current());
    sessionStorage.removeItem('cms-recovery');
    if (!options.refresh) setSelectionColors(null);
    cancelRefreshViewRef.current?.();
    const request = ++selectionRequestRef.current;
    const inputVersion = inputVersionRef.current;
    const beforeRefresh = draftSignature(
      latestMarkdownRef.current(),
      currentRef.current.form
    );
    activeRef.current = true;
    setError('');
    selectionLoadingRef.current = request;
    setStatus('正在開啟筆記…');
    try {
      const payload = providedPost
        ? { post: providedPost }
        : await fetchJson<{ post: PostDetail }>(
            `/api/workspace/page?${options.expectedId ? `id=${encodeURIComponent(options.expectedId)}` : `path=${encodeURIComponent(path)}`}`,
            { signal: AbortSignal.timeout(30000) }
          );

      if (request !== selectionRequestRef.current) return false;
      if (
        options.expectedId &&
        (payload.post?.id !== options.expectedId ||
          typeof payload.post.markdown !== 'string' ||
          typeof payload.post.path !== 'string' ||
          !/\.mdx?$/.test(payload.post.path) ||
          typeof payload.post.previewUrl !== 'string' ||
          !payload.post.frontmatter ||
          typeof payload.post.frontmatter !== 'object' ||
          Array.isArray(payload.post.frontmatter) ||
          typeof payload.post.revision !== 'string' ||
          !/^[a-f0-9]{64}$/.test(payload.post.revision) ||
          payload.post.workspaceId !== currentRef.current.form.workspaceId ||
          payload.post.frontmatter.deletedAt)
      )
        throw new Error('無法核對原筆記身分或所在工作區，不載入其他來源。');
      settleEditorInput();
      if (
        options.refresh &&
        (inputVersion !== inputVersionRef.current ||
          beforeRefresh !==
            draftSignature(
              latestMarkdownRef.current(),
              currentRef.current.form
            ) ||
          dirtyRef.current ||
          pendingNoteSaveRef.current !== undefined ||
          mergeDraftRef.current !== undefined)
      ) {
        setConflict(true);
        setError(
          '讀取磁碟版本期間已有本機修改，未取代目前內容；請比較版本後再繼續。'
        );
        void writeDraftRef.current(latestMarkdownRef.current());
        return false;
      }
      if (
        dirtyRef.current ||
        pendingNoteSaveRef.current !== undefined ||
        mergeDraftRef.current !== undefined
      )
        void writeDraftRef.current(latestMarkdownRef.current());
      const restoreView =
        options.refresh && !options.reveal
          ? captureRefreshView(
              editor,
              () => textareaRef.current,
              modeRef.current === 'markdown'
            )
          : undefined;
      pendingNoteSaveRef.current = undefined;
      updateRecoveryMode(undefined);
      updateMergeDraft(undefined);
      restoredDraftsRef.current = [];
      retainDraftOnWriteRef.current = false;
      updateRecoveryCopy(undefined);
      setRecoveryNotice('');
      if (!options.refresh) editorDocumentRef.current++;
      setSelectionColors(null);
      setSaveError('');
      setRefreshError('');
      const post = payload.post;
      setWorkspaceId(post.workspaceId);
      localStorage.setItem('notes-workspace', post.workspaceId);
      revisionRef.current = post.revision;
      setConflict(false);
      setSelectedPath(post.path);
      loadForm(post);
      visualInvalid.current = false;
      setSyntaxError('');
      setMarkdown(post.markdown);

      setPreviewUrl(post.previewUrl);
      setRecentUploads([]);
      setDirty(false);
      dirtyRef.current = false;
      currentRef.current = {
        markdown: post.markdown,
        form: getFormState(post),
        selectedPath: post.path,
      };

      const loaded = loadIntoEditor(
        post.markdown,
        post.path,
        true,
        options.refresh === true
      );
      const nextMode =
        loaded && options.mode !== 'markdown' ? 'visual' : 'markdown';
      setMode(nextMode);
      modeRef.current = nextMode;
      writeEntry(
        { workspaceId: post.workspaceId, path: post.path },
        options.history,
        { mode: nextMode, scrollY: options.scrollY }
      );
      try {
        const opened = rememberOpened(
          parseOpened(localStorage.getItem(OPENED_KEY)),
          post.workspaceId,
          post.id
        );
        localStorage.setItem(OPENED_KEY, JSON.stringify(opened));
        setVisited((current) => {
          const next = recordVisit(current, post.id, new Date().toISOString());
          localStorage.setItem(VISITED_KEY, JSON.stringify(next));
          return next;
        });
        setOpenedIds(opened);
      } catch {
        /* Recent pages are a convenience only. */
      }
      draftPageRef.current = post.id;
      setView('notes');
      setDraftOffer(null);
      setDraftNotice('');
      if (options.offerDraft !== false) void offerDraft(post, request);
      if (options.reveal)
        revealMatch(
          options.reveal,
          nextMode,
          post.markdown,
          options.revealHeading
        );
      else if (restoreView) {
        cancelRefreshViewRef.current = restoreView(
          () =>
            request === selectionRequestRef.current &&
            inputVersion === inputVersionRef.current &&
            !dirtyRef.current &&
            pendingNoteSaveRef.current === undefined
        );
      } else restoreScroll(options.scrollY ?? 0);
      setStatus('所有變更已儲存');
      return true;
    } catch (error) {
      if (request === selectionRequestRef.current) {
        const expectedId = options.expectedId;
        if (
          options.refresh &&
          expectedId &&
          expectedId === draftPageRef.current
        ) {
          pauseForUnverifiedSource(expectedId, request);
        }
        setError(
          `無法開啟筆記，原內容與草稿仍保留：${error instanceof Error ? error.message : String(error)}`
        );
        setStatus('無法開啟筆記');
        const shown = displayedEntryRef.current;
        if (shown)
          window.history.replaceState(
            notesState(shown, { mode }),
            '',
            notesUrl(shown)
          );
      }
      return false;
    } finally {
      if (selectionLoadingRef.current === request)
        selectionLoadingRef.current = 0;
    }
  };

  selectPostRef.current = selectPost;

  const refreshChatPages = async (pageIds: string[] = []) => {
    await loadPosts().catch(() => {});
    if (
      view !== 'notes' ||
      !selectedPost?.id ||
      !pageIds.includes(selectedPost.id) ||
      dirtyRef.current ||
      savingRef.current ||
      uploadingRef.current ||
      conflict
    )
      return;
    await selectPost(selectedPost.path, {
      confirmed: true,
      refresh: true,
      expectedId: selectedPost.id,
    });
  };

  // Editor-based AI proposals applied in this session, for 復原.
  const editorProposalsRef = useRef(new Map<string, EditorProposalRecord>());
  const editorState = (): EditorState => {
    const current = currentRef.current.form;
    return {
      pageId: selectedPost?.id,
      revision: revisionRef.current,
      markdown: latestMarkdownRef.current(),
      locked: pageLocked,
      conflict,
      form: {
        title: current.title,
        description: current.description,
        tags: current.tags,
      },
    };
  };
  /** The open note's editor text, so AI proposals start from it. */
  const chatEditorDraft = (): ChatEditorDraft | null => {
    if (!selectedPost?.id || !revisionRef.current) return null;
    const body = latestMarkdownRef.current();
    const textarea = mode === 'markdown' ? textareaRef.current : null;
    const selection =
      textarea && textarea.selectionStart < textarea.selectionEnd
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : selectionAnchor(body, aiSelection);
    return {
      revision: revisionRef.current,
      markdown: body,
      ...(selection ? { selection } : {}),
    };
  };
  const showEditorText = (next: EditorProposalRecord['before']) => {
    if (Object.keys(next.form).length) {
      setForm((current) => ({ ...current, ...next.form }));
      setDirty(true);
      dirtyRef.current = true;
    }
    if (next.markdown === latestMarkdownRef.current()) return;
    updateMarkdown(next.markdown);
    if (modeRef.current === 'visual')
      loadIntoEditor(next.markdown, selectedPath, false, true);
  };
  /** Applies or undoes an editor-based AI proposal; returns an error or ''. */
  const editorProposal = (
    proposal: ChatProposal,
    action: 'apply' | 'revert'
  ): string => {
    if (action === 'apply') {
      const plan = planEditorProposal(proposal, editorState());
      if ('error' in plan) return plan.error;
      showEditorText(plan.after);
      editorProposalsRef.current.set(proposal.id, plan);
      return '';
    }
    const record = editorProposalsRef.current.get(proposal.id);
    const plan = planEditorRevert(record, editorState());
    if ('error' in plan) return plan.error;
    showEditorText(plan);
    editorProposalsRef.current.delete(proposal.id);
    return '';
  };

  const localConflictSnapshot = (): NoteConflictSnapshot => {
    const base =
      isNoteConflictSnapshot(baseSnapshotRef.current) &&
      baseSnapshotRef.current.revision === revisionRef.current
        ? baseSnapshotRef.current
        : undefined;
    const pending = pendingNoteSaveRef.current;
    const sourceMetadata = isPendingNoteSave(pending)
      ? projectConflictFrontmatter(
          base?.frontmatter ?? selectedPost?.frontmatter ?? {},
          pending.input.frontmatter,
          pending.input.preserveEmptyFields
        )
      : (base?.frontmatter ?? selectedPost?.frontmatter ?? {});
    return {
      revision: revisionRef.current ?? '',
      markdown: latestMarkdownRef.current(),
      frontmatter: projectConflictFrontmatter(
        sourceMetadata,
        changedFrontmatter(
          buildFrontmatter(currentRef.current.form),
          savedFormRef.current ? buildFrontmatter(savedFormRef.current) : null
        ),
        isPendingNoteSave(pending)
          ? pending.input.preserveEmptyFields
          : undefined
      ),
    };
  };

  const recoverLocalCopy = async () => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      return;
    savingRef.current = true;
    setSaving(true);
    setRecoveryNotice('正在另存私人復原筆記…');
    try {
      const existing = recoveryCopyRef.current;
      if (existing !== undefined && !isNoteRecoveryCopy(existing))
        throw new Error(
          '復原紀錄格式不相容；原內容仍保留，請先複製備份，不猜測重送。'
        );
      if (isNoteRecoveryCopy(existing) && existing.confirmed) {
        setRecoveryNotice('這份私人復原筆記已確認，原筆記的衝突仍待處理。');
        return;
      }
      const current = currentRef.current;
      const local = localConflictSnapshot();
      const requestId = uniqueId();
      const title = `${current.form.title || '未命名筆記'}（本地復原${workspaceDirectories ? '' : ` ${requestId.slice(0, 8)}`}）`;
      const parent = (recoveryModeRef.current?.path ?? current.selectedPath)
        .split('/')
        .slice(0, -1)
        .join('/');
      const next: NoteRecoveryCopy = existing ?? {
        version: 1,
        pending: {
          version: 2,
          requestId,
          page: `new:${requestId}`,
          form: {
            ...structuredClone(current.form),
            title,
            published: false,
            parentId: '',
          },
          input: {
            ...(workspaceDirectories
              ? {}
              : { path: `${parent ? `${parent}/` : ''}${slugify(title)}.mdx` }),
            frontmatter: privateRecoveryFrontmatter(
              local.frontmatter,
              title,
              current.form.workspaceId
            ),
            preserveEmptyFields: Object.keys(local.frontmatter).filter(
              (key) =>
                local.frontmatter[key] === null || local.frontmatter[key] === ''
            ),
            markdown: local.markdown,
          },
        },
      };
      updateRecoveryCopy(next);
      await retainDraftBeforeSave(writeDraftRef.current(local.markdown));
      const { post } = await sendPendingNoteSave<PostDetail>(next.pending);
      if (
        post.frontmatter.published !== false ||
        post.id === draftPageRef.current ||
        !recoveryMetadataMatches(
          next.pending.input.frontmatter,
          post.frontmatter
        )
      )
        throw new Error(
          '副本的屬性、私人狀態或識別碼不符，未確認另存；原內容仍保留，請檢查檔案。'
        );
      updateRecoveryCopy({
        ...next,
        confirmed: {
          id: post.id,
          path: post.path,
          revision: post.revision,
          title: String(post.frontmatter.title),
        },
      });
      await writeDraftRef.current(latestMarkdownRef.current());
      setRecoveryNotice(
        '已確認另存送出時的內容為私人筆記。原筆記與目前編輯器的後續修改仍保留。'
      );
      setSaveError((message) =>
        message.startsWith('私人另存尚未確認')
          ? '私人復原筆記已確認；原筆記仍待比較與處理。'
          : message
      );
      void loadPosts().catch(() => {});
    } catch (error) {
      if (error instanceof NoteSaveError && error.status === -1)
        setLocalDraft('failed');
      setRecoveryNotice(
        `另存尚未完成確認：${errorText(error)} 原請求與目前內容仍保留，可重試同一筆另存。`
      );
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const openRecoveredCopy = async () => {
    const record = recoveryCopyRef.current;
    if (!isNoteRecoveryCopy(record) || !record.confirmed) return;
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(record.confirmed.id)}`
      );
      await selectPost(post.path);
    } catch (error) {
      setRecoveryNotice(`無法開啟復原筆記：${errorText(error)}`);
    }
  };

  const readConflictVersion = async () => {
    if (savingRef.current || uploadingRef.current) return;
    setMergeOpen(false);
    const id = draftPageRef.current;
    const request = ++conflictReviewRequestRef.current;
    const selection = selectionRequestRef.current;
    setConflictReview({ id, busy: true, error: '' });
    try {
      if (!id || id.startsWith('new:'))
        throw new Error(
          '這篇新筆記尚未取得檔案識別碼，請先重試確認儲存，或複製內容備份。'
        );
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (post.id !== id) throw new Error('筆記身分不符，未載入比較。');
      if (
        request !== conflictReviewRequestRef.current ||
        selection !== selectionRequestRef.current
      )
        return;
      setConflictReview({ id, remote: post, busy: false, error: '' });
    } catch (error) {
      if (
        request !== conflictReviewRequestRef.current ||
        selection !== selectionRequestRef.current
      )
        return;
      setConflictReview({
        id,
        busy: false,
        error: `無法讀取比較版本：${errorText(error)}`,
      });
    }
  };

  const persistMergeProposal = (value: NoteMergeDraft) => {
    if (savingRef.current) return;
    const next = { ...value, editId: uniqueId() };
    updateMergeDraft(next);
    setMergeError('');
    void writeDraftRef.current(latestMarkdownRef.current());
  };
  const prepareMerge = () => {
    if (savingRef.current || uploadingRef.current) return;
    if (mergeDraftRef.current !== undefined) {
      setMergeOpen(true);
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      return;
    }
    const remote = conflictReview?.remote;
    if (
      !remote ||
      remote.id !== draftPageRef.current ||
      remote.frontmatter.deletedAt ||
      !revisionRef.current
    )
      return;
    const local = localConflictSnapshot();
    persistMergeProposal({
      version: 1,
      editId: uniqueId(),
      pageId: remote.id,
      sourceRevision: revisionRef.current,
      sourceMarkdown: local.markdown,
      sourceForm: structuredClone(currentRef.current.form) as unknown as Record<
        string,
        unknown
      >,
      reviewed: snapshotOf(remote),
      markdown: local.markdown,
      metadataText: JSON.stringify(remote.frontmatter, null, 2),
    });
    setMergeOpen(true);
    conflictReviewRequestRef.current++;
    setConflictReview(null);
    setOutlineOpen(false);
  };
  const refreshMerge = async () => {
    const proposal = mergeDraftRef.current;
    if (
      !isNoteMergeDraft(proposal) ||
      savingRef.current ||
      uploadingRef.current
    )
      return;
    if (
      !window.confirm(
        '更新比較基準並保留提案？請重新核對磁碟原文與屬性，再決定是否合併。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(proposal.pageId)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (
        selection !== selectionRequestRef.current ||
        mergeDraftRef.current !== proposal
      )
        return;
      if (
        post.id !== proposal.pageId ||
        post.workspaceId !== currentRef.current.form.workspaceId ||
        post.frontmatter.deletedAt
      )
        throw new Error('筆記已移動或回收，請重新開啟比較或另存本地內容。');
      persistMergeProposal({
        ...proposal,
        reviewed: snapshotOf(post),
        sourceMarkdown: latestMarkdownRef.current(),
        sourceForm: structuredClone(
          currentRef.current.form
        ) as unknown as Record<string, unknown>,
        sourceRevision: revisionRef.current ?? proposal.sourceRevision,
      });
    } catch (error) {
      if (selection === selectionRequestRef.current)
        setMergeError(errorText(error));
    }
  };
  const discardMerge = () => {
    if (
      savingRef.current ||
      !window.confirm('放棄這份合併提案？原筆記與保留的本地內容不會刪除。')
    )
      return;
    updateMergeDraft(undefined);
    setMergeError('');
    void writeDraftRef.current(latestMarkdownRef.current());
  };

  const applyMerge = async () => {
    const proposal = mergeDraftRef.current;
    if (
      savingRef.current ||
      uploadingRef.current ||
      !isNoteMergeDraft(proposal) ||
      proposal.pageId !== draftPageRef.current
    )
      return;
    const signature = draftSignature(
      proposal.sourceMarkdown,
      proposal.sourceForm
    );
    const sourceMatches = () =>
      revisionRef.current === proposal.sourceRevision &&
      draftSignature(latestMarkdownRef.current(), currentRef.current.form) ===
        signature;
    try {
      compileNoteMerge(
        proposal.reviewed,
        proposal.markdown,
        proposal.metadataText,
        proposal.reviewed.revision
      );
      if (!sourceMatches())
        throw new Error('原編輯器內容已變更；請更新比較基準，提案仍保留。');
    } catch (error) {
      setMergeError(errorText(error));
      return;
    }
    if (
      !window.confirm(
        '確認儲存合併內容？原本地內容與舊請求會獨立保留為草稿，這不會發布文章。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    savingRef.current = true;
    setSaving(true);
    let staged = false;
    let ready = false;
    try {
      retainDraftOnWriteRef.current = true;
      await retainDraftBeforeSave(
        writeDraftRef.current(latestMarkdownRef.current())
      );
      if (drafts.isPersistent?.() !== true)
        throw new Error('無法持久保留原內容，請先另存私人副本或複製備份。');
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(proposal.pageId)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (
        selection !== selectionRequestRef.current ||
        mergeDraftRef.current !== proposal ||
        !sourceMatches()
      )
        throw new Error('原內容或提案已變更，未套用合併；請重新檢查。');
      if (
        post.id !== proposal.pageId ||
        post.workspaceId !== String(proposal.sourceForm.workspaceId) ||
        post.frontmatter.deletedAt
      )
        throw new Error('筆記已移動或回收，請重新開啟比較或另存本地內容。');
      const compiled = compileNoteMerge(
        proposal.reviewed,
        proposal.markdown,
        proposal.metadataText,
        post.revision
      );
      parseKnowledge(
        compiled.markdown,
        post.path.endsWith('.md') ? 'md' : 'mdx'
      );
      await archiveLocalVersion(signature, selection);
      const offlineSources = await drafts.list();
      const offlineLineage = restoredDraftsRef.current.filter((ancestor) =>
        offlineSources.some(
          (draft) =>
            draft.key === ancestor.key &&
            draft.version === ancestor.version &&
            isOfflineEditDraft(draft)
        )
      );
      if (!sourceMatches() || mergeDraftRef.current !== proposal)
        throw new Error('原內容或提案已變更，未套用合併；請重新檢查。');
      const target = JSON.parse(proposal.metadataText) as Record<
        string,
        unknown
      >;
      const mergedForm = getFormState({ ...post, frontmatter: target });
      const pending: PendingNoteSave = {
        version: 2,
        requestId: uniqueId(),
        page: post.id,
        documentId: post.id,
        form: structuredClone(mergedForm) as unknown as Record<string, unknown>,
        input: {
          path: post.path,
          revision: compiled.revision,
          markdown: compiled.markdown,
          frontmatter: compiled.frontmatter,
          preserveEmptyFields: compiled.preserveEmptyFields,
        },
      };
      retainDraftOnWriteRef.current = false;
      updateMergeDraft(undefined);
      updateRecoveryMode(undefined);
      updateRecoveryCopy(undefined);
      // The original body has an independent retained archive. Retire only
      // these exact offline ancestors after the merged request is acknowledged.
      restoredDraftsRef.current = offlineLineage;
      baseSnapshotRef.current = snapshotOf(post);
      savedFormRef.current = getFormState(post);
      revisionRef.current = post.revision;
      pendingNoteSaveRef.current = pending;
      currentRef.current = {
        markdown: compiled.markdown,
        form: mergedForm,
        selectedPath: post.path,
      };
      draftPageRef.current = post.id;
      dirtyRef.current = true;
      modeRef.current = 'markdown';
      editorDocumentRef.current++;
      setForm(mergedForm);
      setMarkdown(compiled.markdown);
      setSelectedPath(post.path);
      setMode('markdown');
      setDirty(true);
      setDraftNotice('已套用合併提案');
      setConflict(false);
      setSaveError('');
      setError('');
      setSyntaxError('');
      visualInvalid.current = false;
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      writeEntry(
        { workspaceId: post.workspaceId, path: post.path },
        'replace',
        { mode: 'markdown' }
      );
      staged = true;
      await retainDraftBeforeSave(writeDraftRef.current(compiled.markdown));
      ready = true;
    } catch (error) {
      const message = `合併尚未送出：${errorText(error)}`;
      setMergeError(message);
      if (staged) setSaveError(message);
      retainDraftOnWriteRef.current = false;
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      retainDraftOnWriteRef.current = false;
      savingRef.current = false;
      setSaving(false);
    }
    if (ready) requestAnimationFrame(() => void saveRef.current());
  };

  const archiveLocalVersion = async (signature: string, selection: number) => {
    const matches = (await drafts.list()).filter(
      (draft) => draft.key === draftKey(draftPageRef.current, draftSessionId)
    );
    const source = matches[0];
    if (
      !source ||
      matches.length !== 1 ||
      draftSignature(source.markdown, source.form) !== signature
    )
      throw new Error('草稿已變更，請重新檢查後再繼續。');
    const stillCurrent = () =>
      selection === selectionRequestRef.current &&
      !uploadingRef.current &&
      draftSignature(latestMarkdownRef.current(), currentRef.current.form) ===
        signature;
    if (!stillCurrent())
      throw new Error('讀取期間又有修改，已保留最新內容；請再確認一次。');
    const archiveSession = `retained:${uniqueId()}`;
    const retained = {
      ...source,
      key: draftKey(source.page, archiveSession),
      session: archiveSession,
      retained: true,
      version: uniqueId(),
      updatedAt: new Date().toISOString(),
    };
    if (!(await drafts.archiveIf(source, retained)))
      throw new Error('草稿保留未完成，未切換版本；請重試。');
    if (!stillCurrent())
      throw new Error('保留期間又有修改，已保留最新內容；請再確認一次。');
  };

  const acceptDiskVersion = async () => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      return;
    if (
      !window.confirm(
        '採用磁碟版本？目前內容與待確認請求會保留為需手動還原的本機草稿，不會自動套回。'
      )
    )
      return;
    const selection = selectionRequestRef.current;
    const id = draftPageRef.current;
    settleEditorInput();
    const latest = latestMarkdownRef.current();
    const signature = draftSignature(latest, currentRef.current.form);
    savingRef.current = true;
    setSaving(true);
    try {
      if (!id || id.startsWith('new:'))
        throw new Error('新筆記尚未確認身分，請先確認儲存或另存私人副本。');
      retainDraftOnWriteRef.current = true;
      await retainDraftBeforeSave(writeDraftRef.current(latest));
      if (drafts.isPersistent?.() !== true)
        throw new Error(
          '無法將原內容持久保存至本機，請先另存私人副本或複製備份。'
        );
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?id=${encodeURIComponent(id)}`,
        { signal: AbortSignal.timeout(30000) }
      );
      if (post.id !== id) throw new Error('筆記身分不符，原內容仍保留。');
      if (post.frontmatter.deletedAt)
        throw new Error('筆記已在垃圾桶，請先還原，或另存目前的本地內容。');
      await archiveLocalVersion(signature, selection);
      // Use the version we just read; a second GET could silently choose a different one.
      savingRef.current = false;
      dirtyRef.current = false;
      setDirty(false);
      pendingNoteSaveRef.current = undefined;
      const loaded = await selectPost(
        post.path,
        { confirmed: true, history: 'replace', mode: modeRef.current },
        post
      );
      if (!loaded)
        throw new Error('磁碟版本尚未載入，本機保留草稿仍可手動還原。');
      conflictReviewRequestRef.current++;
      setConflictReview(null);
      setStatus('已採用磁碟版本；本地內容保留為需手動還原的草稿');
    } catch (error) {
      retainDraftOnWriteRef.current = false;
      setError(`無法採用磁碟版本：${errorText(error)}`);
      void writeDraftRef.current(latestMarkdownRef.current());
    } finally {
      retainDraftOnWriteRef.current = false;
      savingRef.current = false;
      setSaving(false);
    }
  };

  const remoteSyncAgainRef = useRef(false);
  const syncRemotePage = async (providedPost?: PostDetail) => {
    if (selectionLoadingRef.current || savingRef.current) {
      remoteSyncAgainRef.current = true;
      return;
    }
    const id = draftPageRef.current;
    const request = ++selectionRequestRef.current;
    selectionLoadingRef.current = request;
    let sourceRead = false;
    try {
      const { post } = providedPost
        ? { post: providedPost }
        : await fetchJson<{ post: PostDetail }>(
            `/api/workspace/page?id=${encodeURIComponent(id)}`,
            { signal: AbortSignal.timeout(30000) }
          );
      sourceRead = true;
      if (
        request !== selectionRequestRef.current ||
        id !== draftPageRef.current
      )
        return;
      if (
        post.revision === revisionRef.current &&
        post.path === currentRef.current.selectedPath
      )
        return;
      if (
        savingRef.current ||
        pendingNoteSaveRef.current !== undefined ||
        mergeDraftRef.current !== undefined ||
        recoveryModeRef.current !== undefined ||
        uploadingRef.current
      )
        throw new Error('尚有待確認的操作，未自動合併。');
      if (
        post.id !== id ||
        post.workspaceId !== currentRef.current.form.workspaceId ||
        post.frontmatter.deletedAt
      )
        throw new Error('筆記已移動或回收，未自動合併。');
      void refreshPostSummary(post).catch(() => {});
      // Typing the editor has not reported yet is a local change as well: it
      // must be merged or shown as a conflict, never replaced by this revision.
      settleEditorInput();
      if (!dirtyRef.current) {
        selectionLoadingRef.current = 0;
        await selectPost(
          post.path,
          {
            history: 'replace',
            expectedId: id,
            refresh: true,
            confirmed: true,
            mode: modeRef.current,
            scrollY: contentScroll(),
            offerDraft: false,
          },
          post
        );
        return;
      }
      const merged = autoMergeNote(
        baseSnapshotRef.current,
        localConflictSnapshot(),
        snapshotOf(post)
      );
      if (!merged) {
        traceSync('conflict', { revision: post.revision });
        throw new Error('兩端修改了相同內容，請比較版本。');
      }
      traceSync('merge', { revision: post.revision });
      // Validate the combined syntax, without serializing or normalizing unknown MDX.
      parseKnowledge(merged.markdown, post.path.endsWith('.md') ? 'md' : 'mdx');
      const restoreView = captureRefreshView(
        editor,
        () => textareaRef.current,
        modeRef.current === 'markdown'
      );
      cancelRefreshViewRef.current?.();
      const inputVersion = inputVersionRef.current;
      const mergedForm = getFormState({
        ...post,
        frontmatter: merged.frontmatter,
      });
      baseSnapshotRef.current = snapshotOf(post);
      revisionRef.current = post.revision;
      savedFormRef.current = getFormState(post);
      currentRef.current = {
        markdown: merged.markdown,
        form: mergedForm,
        selectedPath: post.path,
      };
      dirtyRef.current = true;
      setForm(mergedForm);
      setMarkdown(merged.markdown);
      setSelectedPath(post.path);
      setDirty(true);
      setConflict(false);
      setError('');
      setSaveError('');
      setDraftOffer(null);
      setDraftNotice('已同步其他連線的修改');
      setPreviewUrl(post.previewUrl);
      if (!loadIntoEditor(merged.markdown, post.path, false, true)) {
        modeRef.current = 'markdown';
        setMode('markdown');
      }
      writeEntry(
        { workspaceId: post.workspaceId, path: post.path },
        'replace',
        { mode: modeRef.current }
      );
      cancelRefreshViewRef.current = restoreView(
        () =>
          request === selectionRequestRef.current &&
          inputVersion === inputVersionRef.current
      );
      // Keep the rebased text durable before the normal save pipeline sends it.
      await retainDraftBeforeSave(writeDraftRef.current(merged.markdown));
      setStatus('已合併其他連線的修改，等待儲存');
    } catch (error) {
      if (!sourceRead) {
        if (request !== selectionRequestRef.current) return;
        const failure = sourceReadFailure(error);
        if (failure === 'missing' && id === draftPageRef.current) {
          // The file is gone or now holds another note; this is not a lost connection.
          settleEditorInput();
          pauseForUnverifiedSource(id, request);
          setError(`無法開啟筆記，原內容與草稿仍保留：${errorText(error)}`);
          setStatus('無法開啟筆記');
        } else if (failure === 'offline')
          setStatus('連線中斷，修改保留於此裝置；重連後繼續同步');
        else
          setStatus(`無法讀取最新版本，修改保留於此裝置：${errorText(error)}`);
        return;
      }
      if (request === selectionRequestRef.current) {
        setConflict(true);
        setError(
          `此頁已在其他地方修改。${errorText(error)} 本機與伺服器內容皆保留。`
        );
        void writeDraftRef.current(latestMarkdownRef.current());
      }
    } finally {
      if (selectionLoadingRef.current === request) {
        selectionLoadingRef.current = 0;
        if (remoteSyncAgainRef.current) {
          remoteSyncAgainRef.current = false;
          setDeferredPageChanges([
            { type: 'page', path: currentRef.current.selectedPath },
          ]);
        }
      }
    }
  };

  /**
   * Files changed on disk (git pull, another editor, another tab). Lists
   * refresh; the open page reloads when it has no unsaved edits, otherwise
   * the edits stay and the page is marked as a conflict.
   */
  const externalChangeRef = useRef<(changes: WorkspaceChange[]) => void>(
    () => {}
  );
  const [deferredPageChanges, setDeferredPageChanges] = useState<
    WorkspaceChange[]
  >([]);
  externalChangeRef.current = (changes) => {
    if (
      changes.some(
        (change) =>
          change.type !== 'chat' &&
          (change.type !== 'page' ||
            (change.path !== currentRef.current.selectedPath &&
              change.delta?.post.id !== draftPageRef.current))
      )
    )
      void loadPosts().catch(() => {});
    if (changes.some((change) => change.type === 'chat')) {
      void loadChats();
      if (changes.some((change) => change.id === chatId))
        setChatVersion((current) => current + 1);
    }
    if (savingRef.current) {
      const pages = changes.filter((change) => change.type === 'page');
      if (pages.length)
        setDeferredPageChanges((previous) => [
          ...new Map(
            [...previous, ...pages].map((change) => [change.path, change])
          ).values(),
        ]);
      return;
    }
    const open =
      changes.find(
        (change) =>
          change.type === 'page' &&
          change.delta?.post.id === draftPageRef.current
      ) ??
      changes.find(
        (change) => change.type === 'page' && change.path === selectedPath
      );
    if (!open || !selectedPath || !draftPageRef.current) return;
    if (open.revision === revisionRef.current) return; // Our own save.
    if (pendingNoteSaveRef.current !== undefined) {
      setSaveError(
        (current) =>
          current || '磁碟版本已變更，請先確認上一筆儲存結果；本機修改仍保留。'
      );
      return;
    }
    if (
      !uploadingRef.current &&
      mergeDraftRef.current === undefined &&
      recoveryModeRef.current === undefined
    ) {
      let provided: PostDetail | undefined;
      const delta = open.delta;
      const base = baseSnapshotRef.current;
      if (
        delta?.version === 1 &&
        isNotePatch(delta.patch) &&
        isNoteConflictSnapshot(base) &&
        delta.patch.baseRevision === base.revision &&
        delta.patch.pageId === draftPageRef.current &&
        delta.post.id === draftPageRef.current &&
        delta.post.workspaceId === currentRef.current.form.workspaceId &&
        delta.post.revision === open.revision &&
        /^[a-f0-9]{64}$/.test(delta.post.revision) &&
        typeof delta.post.path === 'string' &&
        /\.mdx?$/.test(delta.post.path) &&
        typeof delta.post.previewUrl === 'string' &&
        delta.post.frontmatter &&
        typeof delta.post.frontmatter === 'object' &&
        !Array.isArray(delta.post.frontmatter)
      ) {
        try {
          provided = {
            ...delta.post,
            markdown: applyNotePatch(base.markdown, delta.patch),
          };
        } catch {
          /* Missing/invalid transitions recover by reading the authoritative page. */
        }
      }
      if (!provided)
        traceSync('fallback', {
          revision: open.revision ?? undefined,
          reason: !open.revision
            ? 'reconcile'
            : !delta
              ? 'missing-delta'
              : delta.patch?.baseRevision !== revisionRef.current
                ? 'stale-base'
                : 'invalid-delta',
        });
      void syncRemotePage(provided);
      return;
    }
    if (
      dirtyRef.current ||
      uploadingRef.current ||
      mergeDraftRef.current !== undefined
    ) {
      setConflict(true);
      setError(
        '此頁已在其他地方修改（例如 git pull 或其他編輯器）。你的修改尚未儲存，可以重新載入磁碟版本，或先複製目前內容。'
      );
      return;
    }
    const scrollY = contentScroll();
    void selectPost(selectedPath, {
      history: 'replace',
      expectedId: draftPageRef.current,
      refresh: true,
      confirmed: true,
      mode,
      scrollY,
    })
      .then((loaded) => {
        if (loaded) setStatus('已載入磁碟上的新版本');
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : String(err))
      );
  };
  useEffect(() => {
    if (saving || savingRef.current || !deferredPageChanges.length) return;
    setDeferredPageChanges([]);
    externalChangeRef.current(deferredPageChanges);
  }, [saving, deferredPageChanges]);
  useEffect(
    () =>
      subscribeWorkspaceEvents('change', (changes) =>
        externalChangeRef.current(changes as never)
      ),
    []
  );
  useEffect(() => {
    // A reconnect gets a fresh stream, not a replay of missed filesystem events.
    const reconcile = () => {
      const path = currentRef.current.selectedPath;
      if (path) externalChangeRef.current([{ type: 'page', path }]);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') reconcile();
    };
    const unsubscribe = subscribeWorkspaceEvents('hello', reconcile);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', reconcile);
    window.addEventListener('pageshow', reconcile);
    window.addEventListener('focus', reconcile);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', reconcile);
      window.removeEventListener('pageshow', reconcile);
      window.removeEventListener('focus', reconcile);
    };
  }, []);

  const popRef = useRef<(event: PopStateEvent) => void>(() => {});
  popRef.current = (event) => {
    const target = readNotesEntry(
      window.location.search,
      event.state,
      workspaceId
    );
    const shown = displayedEntryRef.current;
    if (shown && sameNotesEntry(shown, target)) {
      restoreScroll(target.scrollY ?? 0);
      return;
    }
    // Navigation was refused: put the page that is still on screen back on top.
    const stay = () => {
      if (shown)
        window.history.pushState(
          notesState(shown, { mode }),
          '',
          notesUrl(shown)
        );
    };
    if (savingRef.current || uploadingRef.current) {
      stay();
      setStatus('儲存或上傳完成後再返回');
      return;
    }
    if (
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定返回？'
      )
    ) {
      stay();
      return;
    }
    setLocalDraftsOpen(false);
    setRequestedDraftKey(undefined);
    const options: SelectOptions = {
      history: 'none',
      confirmed: true,
      mode: target.mode,
      scrollY: target.scrollY,
    };
    if (target.draft) {
      // As on reload, review the latest local record before resuming. Never
      // open the old source path (it may now belong to another page ID).
      switchWorkspace(target.workspaceId, options);
      writeEntry(target, 'none');
      setRequestedDraftKey(target.draft);
      setLocalDraftsOpen(true);
      return;
    }
    if (target.view === 'library') {
      openLibraryRef.current('none');
      return;
    }
    if (target.view === 'tasks') {
      openTasksRef.current('none');
      return;
    }
    if (target.view === 'trash') {
      openTrashRef.current('none');
      return;
    }
    if (target.view === 'finance') {
      openFinanceRef.current('none', target.tab as FinanceTab | undefined);
      return;
    }
    if (target.view === 'chat' && target.chat) {
      openChatRef.current(target.chat, 'none');
      return;
    }
    if (!target.path) {
      switchWorkspace(target.workspaceId, options);
      return;
    }
    const request = selectionRequestRef.current + 1;
    selectPost(target.path, options).catch((err) => {
      if (selectionRequestRef.current !== request) return;
      setError(err instanceof Error ? err.message : String(err));
      setStatus('無法開啟上一頁');
      if (shown)
        window.history.replaceState(
          notesState(shown, { mode }),
          '',
          notesUrl(shown)
        );
    });
  };
  useEffect(() => {
    const entry = readNotesEntry(
      window.location.search,
      window.history.state,
      initialWorkspace.current
    );
    displayedEntryRef.current = entry;
    if (!entry.path)
      window.history.replaceState(notesState(entry), '', notesUrl(entry));
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const listener = (event: PopStateEvent) => popRef.current(event);
    window.addEventListener('popstate', listener);
    return () => {
      window.removeEventListener('popstate', listener);
      window.history.scrollRestoration = previous;
    };
  }, []);

  const switchWorkspace = (next: string, options: SelectOptions = {}) => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      !options.confirmed &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定切換工作區？'
      )
    )
      return;
    if (
      dirtyRef.current ||
      pendingNoteSaveRef.current !== undefined ||
      mergeDraftRef.current !== undefined
    )
      void writeDraftRef.current(latestMarkdownRef.current());
    pendingNoteSaveRef.current = undefined;
    updateRecoveryMode(undefined);
    updateMergeDraft(undefined);
    restoredDraftsRef.current = [];
    sessionStorage.removeItem('cms-recovery');
    updateRecoveryCopy(undefined);
    setRecoveryNotice('');
    baseSnapshotRef.current = undefined;
    setSelectionColors(null);
    selectionRequestRef.current++;
    activeRef.current = false;
    revisionRef.current = undefined;
    // 帳本 stays in finance: switching workspace shows that workspace's ledger.
    setView(FINANCE_APP ? 'finance' : 'notes');
    setSaveError('');
    setRefreshError('');
    setWorkspaceId(next);
    localStorage.setItem(
      FINANCE_APP ? 'finance-workspace' : 'notes-workspace',
      next
    );
    setSelectedPath('');
    setForm({ ...EMPTY_FORM, workspaceId: next });
    setMarkdown('');
    setPreviewUrl('');
    setDirty(false);
    setConflict(false);
    setError('');
    setSyntaxError('');
    visualInvalid.current = false;
    setQuery('');
    setFilter('all');
    setSidebarOpen(false);
    writeEntry(
      FINANCE_APP
        ? { workspaceId: next, path: '', view: 'finance', tab: financeTab }
        : { workspaceId: next, path: '' },
      options.history
    );
    restoreScroll(options.history === 'none' ? (options.scrollY ?? 0) : 0);
  };
  /**
   * Moves the open page and the pages under it to another workspace,
   * saving first; the page opens in its new workspace, still private.
   */
  const [moveNotice, setMoveNotice] = useState<{
    paths: string[];
    text: string;
  }>();
  // The notice belongs to the moved page; another page clears it.
  useEffect(() => {
    if (moveNotice && !moveNotice.paths.includes(selectedPath))
      setMoveNotice(undefined);
  }, [moveNotice, selectedPath]);
  const moveToWorkspace = async (target: string) => {
    if (
      !target ||
      !selectedPath ||
      savingRef.current ||
      uploadingRef.current ||
      conflict
    )
      return;
    const root = selectedPost;
    const below = (id: string): number =>
      allPosts
        .filter((page) => page.parentId === id && !page.deletedAt)
        .reduce((sum, page) => sum + 1 + below(page.id), 0);
    const children = root ? below(root.id) : 0;
    const name = workspaces.find((item) => item.id === target)?.name ?? target;
    const title = form.title.trim() || '未命名筆記';
    if (
      children > 0 &&
      !window.confirm(
        `將「${title}」和底下 ${children} 個子頁面移到「${name}」？`
      )
    )
      return;
    if (dirtyRef.current) {
      await saveRef.current();
      if (dirtyRef.current) return;
    }
    if (!root) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      // Saving can rename the file (the title names it); find it by id.
      const { posts: found } = await fetchJson<{ posts: PostSummary[] }>(
        `/api/workspace/pages?id=${encodeURIComponent(root.id)}&markdown=0`
      );
      const current = found.find((page) => page.id === root.id);
      if (!current) throw new Error('找不到這一頁，可能已被移動或刪除');
      const result = await fetchJson<{ post: PostDetail; moved?: number }>(
        '/api/workspace/transfer',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: current.path,
            revision: current.revision,
            workspaceId: target,
            withChildren: true,
          }),
        }
      );
      document.getElementById('note-page-settings')?.hidePopover?.();
      revisionRef.current = result.post.revision;
      loadForm(result.post);
      setWorkspaceId(result.post.workspaceId);
      localStorage.setItem('notes-workspace', result.post.workspaceId);
      writeEntry(
        { workspaceId: result.post.workspaceId, path: result.post.path },
        'replace',
        { mode }
      );
      setQuery('');
      setFilter('all');
      await loadPosts();
      const publishing =
        workspaces.find((item) => item.id === target)?.publication === 'blog';
      setMoveNotice({
        // The old path until the page reopens at the new one.
        paths: [current.path, result.post.path],
        text: `已移到「${name}」${children ? `，含 ${children} 個子頁面` : ''}${publishing ? '；仍是私人頁面，要公開請按「發布」' : ''}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const newPost = (under?: { parentId: string; workspaceId: string }) => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定建立新頁面？'
      )
    )
      return;
    selectionRequestRef.current++;
    activeRef.current = true;
    if (
      dirtyRef.current ||
      pendingNoteSaveRef.current !== undefined ||
      mergeDraftRef.current !== undefined
    )
      void writeDraftRef.current(latestMarkdownRef.current());
    pendingNoteSaveRef.current = undefined;
    updateRecoveryMode(undefined);
    updateMergeDraft(undefined);
    restoredDraftsRef.current = [];
    editorDocumentRef.current++;
    revisionRef.current = undefined;
    draftPageRef.current = `new:${uniqueId()}`;
    updateRecoveryCopy(undefined);
    setRecoveryNotice('');
    savedFormRef.current = null;
    baseSnapshotRef.current = undefined;
    setDraftOffer(null);
    setDraftNotice('');
    sessionStorage.removeItem('cms-recovery');
    setError('');
    setConflict(false);
    const title = '未命名筆記';
    const targetWorkspace = under?.workspaceId ?? workspaceId;
    const layout = effectivePageDefaults(
      preferences,
      workspaces.find((item) => item.id === targetWorkspace)
    );
    const nextForm = {
      ...EMPTY_FORM,
      ...(layout.fullWidth ? { fullWidth: true } : {}),
      ...(layout.smallText ? { smallText: true } : {}),
      ...(layout.font ? { font: layout.font } : {}),
      workspaceId: targetWorkspace,
      parentId: under?.parentId ?? '',
      title,
      slug: workspaceDirectories ? title : `note-${uniqueId()}`,
    };
    setSelectedPath('');
    setForm(nextForm);
    visualInvalid.current = false;
    setSyntaxError('');
    setMarkdown('');

    setPreviewUrl('');
    setRecentUploads([]);
    setDirty(true);

    setMode(loadIntoEditor('', '', false) ? 'visual' : 'markdown');
    // Like Notion, a new page starts in its title with the placeholder selected.
    requestAnimationFrame(() => {
      titleRef.current?.focus();
      titleRef.current?.select();
    });
    writeEntry({ workspaceId, path: '' });
    restoreScroll(0);
    setSaveError('');
    setRefreshError('');
    setStatus('New note');
  };

  const savePost = async () => {
    const existing = pendingNoteSaveRef.current;
    if (
      recoveryModeRef.current !== undefined ||
      (!existing && (!canSave || visualInvalid.current)) ||
      mergeDraftRef.current !== undefined ||
      savingRef.current ||
      selectionLoadingRef.current !== 0 ||
      conflict ||
      !activeRef.current ||
      selectedPost?.deletedAt
    )
      return;
    const snapshot = currentRef.current;
    const pageId =
      draftPageRef.current || selectedPost?.id || `new:${uniqueId()}`;
    draftPageRef.current = pageId;
    const attempt = ++saveAttemptRef.current;
    const selection = selectionRequestRef.current;
    let confirmed = false;
    let confirmedPost: PostDetail | undefined;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setSaveError('');
    setRefreshError('');
    setStatus('儲存中…');
    try {
      if (
        existing !== undefined &&
        (!isPendingNoteSave(existing) || existing.page !== pageId)
      )
        throw new Error(
          '待確認儲存紀錄格式不相容，未送出內容。草稿仍保留，可先複製目前內容備份。'
        );
      const pending: PendingNoteSave = existing ?? {
        version: 2,
        requestId: uniqueId(),
        page: pageId,
        documentId: snapshot.selectedPath ? pageId : undefined,
        form: structuredClone(snapshot.form) as unknown as Record<
          string,
          unknown
        >,
        input: {
          path:
            snapshot.selectedPath ||
            (workspaceDirectories
              ? undefined
              : slugify(snapshot.form.slug || snapshot.form.title)
                ? `${slugify(snapshot.form.slug || snapshot.form.title)}.mdx`
                : undefined),
          revision: revisionRef.current,
          frontmatter: structuredClone(
            withDocumentTimestamps(
              changedFrontmatter(
                buildFrontmatter(snapshot.form),
                savedFormRef.current && snapshot.selectedPath
                  ? buildFrontmatter(savedFormRef.current)
                  : null
              ),
              selectedPost,
              new Date().toISOString(),
              {
                bodyChanged: !(
                  snapshot.selectedPath &&
                  isNoteConflictSnapshot(baseSnapshotRef.current) &&
                  baseSnapshotRef.current.revision === revisionRef.current &&
                  baseSnapshotRef.current.markdown === snapshot.markdown
                ),
              }
            )
          ),
          markdown: snapshot.markdown,
        },
      };
      if (
        !existing &&
        isNoteConflictSnapshot(baseSnapshotRef.current) &&
        baseSnapshotRef.current.revision === pending.input.revision &&
        pending.documentId
      ) {
        pending.input.patch = createNotePatch(
          pending.documentId,
          pending.input.revision,
          baseSnapshotRef.current.markdown,
          pending.input.markdown
        );
      }
      pendingNoteSaveRef.current = pending;
      // Persist the UUID and original request before the server can commit it.
      await retainDraftBeforeSave(writeDraft());
      const payload = await sendPendingNoteSave<PostDetail>(pending);
      const oldKey = draftKey(pageId, draftSessionId);
      revisionRef.current = payload.post.revision;
      savedFormRef.current = {
        ...getFormState(payload.post),
        ...pending.form,
      } as FormState;
      baseSnapshotRef.current = snapshotOf(payload.post);
      pendingNoteSaveRef.current = undefined;
      setRetryableSave(false);
      draftPageRef.current = payload.post.id;
      setSelectedPath(payload.post.path);
      // Account for editor text not yet reported through Yoopta onChange.
      const latest = latestMarkdownRef.current();
      if (latest !== currentRef.current.markdown) setMarkdown(latest);
      currentRef.current = {
        ...currentRef.current,
        markdown: latest,
        selectedPath: payload.post.path,
      };
      writeEntry(
        { workspaceId: payload.post.workspaceId, path: payload.post.path },
        'replace',
        { mode }
      );
      const exact = matchesPendingSave(
        latest,
        currentRef.current.form,
        pending
      );
      if (exact) {
        setDirty(false);
        sessionStorage.removeItem('cms-recovery');
        setLocalDraft('idle');
      } else {
        setDirty(true);
        await writeDraft(latest, {
          page: payload.post.id,
          path: payload.post.path,
          revision: payload.post.revision,
        });
        // Move an unsaved new note's newer draft only after its new copy is durable.
        if (
          oldKey !== draftKey(payload.post.id, draftSessionId) &&
          drafts.isPersistent?.() !== false
        ) {
          const oldDraft = (await drafts.list()).find(
            (draft) => draft.key === oldKey
          );
          if (
            oldDraft &&
            isPendingNoteSave(oldDraft.pendingSave) &&
            oldDraft.pendingSave.requestId === pending.requestId
          )
            await drafts.deleteIf(oldDraft);
        }
      }
      // Retire only unchanged snapshots covered by this exact acknowledgement.
      for (const draft of await drafts.list()) {
        const receipt = draft.pendingSave;
        if (
          draft.session === draftSessionId &&
          !draft.retained &&
          draft.mergeDraft === undefined &&
          !hasUnconfirmedRecoveryCopy(draft.recoveryCopy) &&
          (draft.page === pending.page ||
            (isPendingNoteSave(receipt) &&
              receipt.requestId === pending.requestId)) &&
          (receipt === undefined ||
            (isPendingNoteSave(receipt) &&
              receipt.requestId === pending.requestId)) &&
          matchesPendingSave(draft.markdown, draft.form, pending)
        )
          await drafts.deleteIf(draft);
      }
      if (exact || drafts.isPersistent?.() !== false) {
        const records = await drafts.list();
        for (const ancestor of restoredDraftsRef.current) {
          const source = records.find(
            (draft) =>
              draft.key === ancestor.key && draft.version === ancestor.version
          );
          if (source && !source.retained && source.mergeDraft === undefined)
            await drafts.deleteIf(source);
        }
        restoredDraftsRef.current = [];
      }
      setPreviewUrl(
        `${payload.post.previewUrl}${payload.post.previewUrl.includes('?') ? '&' : '?'}revision=${payload.post.revision}`
      );
      confirmed = true;
      confirmedPost = payload.post;
      setStatus('筆記已儲存');
    } catch (error) {
      setRetryableSave(error instanceof NoteSaveError && error.retryable);
      if (
        error instanceof NoteSaveError &&
        error.status === 409 &&
        error.code === 'NOTE_SAVE_REVISION_CONFLICT'
      ) {
        // A definite revision rejection committed nothing. Rebase the latest text,
        // never replace an uncertain network request or replay its stale payload.
        pendingNoteSaveRef.current = undefined;
        setDeferredPageChanges((previous) => [
          ...previous,
          {
            type: 'page',
            path: currentRef.current.selectedPath,
            revision: '',
          },
        ]);
      }
      if (
        error instanceof NoteSaveError &&
        error.status === 409 &&
        error.code !== 'NOTE_SAVE_REVISION_CONFLICT'
      )
        setConflict(true);
      if (error instanceof NoteSaveError && error.status === -1)
        setLocalDraft('failed');
      const message = error instanceof Error ? error.message : String(error);
      const offline =
        error instanceof NoteSaveError && error.code === 'OFFLINE';
      setSaveError(message);
      // Offline is a normal state here, not an error: the draft is on the device.
      if (!offline) setError(message);
      setStatus(offline ? '已暫存在此裝置' : '儲存結果尚未確認，草稿仍保留');
      void writeDraft();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (confirmed) {
      try {
        if (existing && confirmedPost)
          setDeferredPageChanges((previous) => [
            ...previous,
            {
              type: 'page',
              path: confirmedPost.path,
            },
          ]);
        if (confirmedPost) await refreshPostSummary(confirmedPost);
        else await loadPosts();
      } catch {
        if (
          attempt === saveAttemptRef.current &&
          selection === selectionRequestRef.current
        )
          setRefreshError(
            '上一筆儲存已確認，但頁面清單更新失敗。可以只重新整理清單。'
          );
      }
    }
  };

  const pendingSave = JSON.stringify([markdown, form]);
  const saveRef = useRef(savePost);
  saveRef.current = savePost;
  // Offline is expected, not a failure: no warning panel, the draft is on the device.
  const offlineSave = saveError === OFFLINE_SAVE_MESSAGE;
  useSaveReconnect(
    retryableSave &&
      activeRef.current &&
      selectionLoadingRef.current === 0 &&
      !selectedPost?.deletedAt &&
      !conflict &&
      mergeDraft === undefined &&
      recoveryMode === undefined &&
      !hasUnconfirmedRecoveryCopy(recoveryCopy) &&
      isPendingNoteSave(pendingNoteSaveRef.current) &&
      pendingNoteSaveRef.current.page === draftPageRef.current,
    saving,
    () => {
      void saveRef.current();
    }
  );
  useEffect(() => {
    if (
      !dirty ||
      !pendingSave ||
      saving ||
      conflict ||
      mergeDraft !== undefined ||
      recoveryMode !== undefined ||
      saveError ||
      !activeRef.current
    )
      return;
    traceSync('scheduled');
    const timer = window.setTimeout(() => {
      void saveRef.current();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    pendingSave,
    saving,
    conflict,
    saveError,
    mergeDraft,
    recoveryMode,
  ]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || saving || mergeDraft !== undefined) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving, mergeDraft]);

  const writeDraft = (
    latestMarkdown?: string,
    identity?: { page: string; path: string; revision: string }
  ) => {
    const page = identity?.page ?? draftPageRef.current;
    if (!page || !activeRef.current) return;
    const current = {
      ...currentRef.current,
      markdown: latestMarkdown ?? currentRef.current.markdown,
    };
    const draft: NoteDraft = {
      key: draftKey(page, draftSessionId),
      page,
      session: draftSessionId,
      workspaceId: current.form.workspaceId || workspaceIdRef.current,
      path:
        identity?.path ?? recoveryModeRef.current?.path ?? current.selectedPath,
      baseRevision: recoveryModeRef.current
        ? recoveryModeRef.current.baseRevision
        : (identity?.revision ?? revisionRef.current),
      ...(retainDraftOnWriteRef.current ? { retained: true } : {}),
      ...(baseSnapshotRef.current !== undefined
        ? { base: structuredClone(baseSnapshotRef.current) }
        : {}),
      ...(pendingNoteSaveRef.current !== undefined
        ? { pendingSave: structuredClone(pendingNoteSaveRef.current) }
        : {}),
      ...(recoveryCopyRef.current !== undefined
        ? { recoveryCopy: structuredClone(recoveryCopyRef.current) }
        : {}),
      ...(mergeDraftRef.current !== undefined
        ? { mergeDraft: structuredClone(mergeDraftRef.current) }
        : {}),
      markdown: current.markdown,
      form: current.form as unknown as Record<string, unknown>,
      updatedAt: new Date().toISOString(),
      version: uniqueId(),
      ...(restoredDraftsRef.current.length
        ? { restoredFrom: structuredClone(restoredDraftsRef.current) }
        : {}),
    };
    return drafts
      .put(draft)
      .then(() => {
        if (!activeRef.current || draftPageRef.current !== page) return;
        storedDraftRef.current = draftSignature(draft.markdown, current.form);
        setLocalDraft(drafts.isPersistent?.() === false ? 'failed' : 'stored');
        if (
          isNoteMergeDraft(draft.mergeDraft) &&
          isNoteMergeDraft(mergeDraftRef.current) &&
          draft.mergeDraft.editId === mergeDraftRef.current.editId
        )
          setMergeStoredId(
            drafts.isPersistent?.() === true ? draft.mergeDraft.editId : ''
          );
      })
      .catch(() => setLocalDraft('failed'));
  };
  /** Editor text including edits Yoopta has not reported through onChange yet. */
  const latestMarkdown = () => {
    if (
      modeRef.current !== 'visual' ||
      !mdxSession.current ||
      visualInvalid.current
    )
      return currentRef.current.markdown;
    try {
      return saveMdx(
        editor.getEditorValue(),
        mdxSession.current,
        (blocks) => yooptaMarkdown.serialize(editor, blocks),
        false
      );
    } catch {
      return currentRef.current.markdown;
    }
  };
  const writeDraftRef = useRef(writeDraft);
  writeDraftRef.current = writeDraft;
  const latestMarkdownRef = useRef(latestMarkdown);
  latestMarkdownRef.current = latestMarkdown;
  const settleEditorInputRef = useRef(settleEditorInput);
  settleEditorInputRef.current = settleEditorInput;
  // biome-ignore lint/correctness/useExhaustiveDependencies: markdown and form are what the draft stores.
  useEffect(() => {
    if (!dirty || !activeRef.current) return;
    setLocalDraft((value) => (value === 'stored' ? 'idle' : value));
    const timer = window.setTimeout(() => void writeDraftRef.current(), 250);
    return () => window.clearTimeout(timer);
  }, [dirty, markdown, form]);
  useEffect(() => {
    // Leaving or hiding the tab flushes the latest text immediately.
    const flush = () => {
      settleEditorInputRef.current();
      const latest = latestMarkdownRef.current();
      if (
        dirtyRef.current ||
        latest !== currentRef.current.markdown ||
        mergeDraftRef.current !== undefined
      )
        void writeDraftRef.current(latest);
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
  const offerDraft = async (post: PostDetail, request: number) => {
    const inputVersion = inputVersionRef.current;
    const [all, gone] = await Promise.all([
      drafts.list().catch(() => []),
      draftWriterGone(),
    ]);
    const saved = {
      id: post.id,
      revision: post.revision,
      markdown: post.markdown,
      form: getFormState(post) as unknown as Record<string, unknown>,
    };
    for (const old of obsoleteDrafts(all, saved))
      if (old.session === draftSessionId) void drafts.deleteIf(old);
    if (request !== selectionRequestRef.current) return;
    const decision = decideDraft(
      all,
      saved,
      draftSessionId,
      predecessorSession,
      gone && drafts.isPersistent?.() !== false
        ? (session) => !session.startsWith('retained:') && gone(session)
        : undefined
    );
    if (decision.action === 'restore') {
      const source = decision.draft;
      if (request !== selectionRequestRef.current) return;
      if (
        !dirtyRef.current &&
        !savingRef.current &&
        inputVersion === inputVersionRef.current
      ) {
        applyDraft(source, false);
      } else
        setDraftOffer({
          draft: source,
          stale: source.baseRevision !== post.revision,
          others: 0,
        });
    } else if (decision.action === 'offer') {
      const source = decision.draft;
      const unchanged = () =>
        request === selectionRequestRef.current &&
        inputVersion === inputVersionRef.current &&
        !dirtyRef.current &&
        !savingRef.current &&
        draftPageRef.current === source.page &&
        pendingNoteSaveRef.current === undefined &&
        mergeDraftRef.current === undefined &&
        recoveryModeRef.current === undefined;
      try {
        if (
          source.session === draftSessionId &&
          decision.stale &&
          isNoteConflictSnapshot(source.base) &&
          unchanged()
        ) {
          // Read by stable identity, not the draft's possibly renamed path.
          const { post: latest } = await fetchJson<{ post: PostDetail }>(
            `/api/workspace/page?id=${encodeURIComponent(source.page)}`,
            { signal: AbortSignal.timeout(30000) }
          );
          if (!unchanged() || !isNoteConflictSnapshot(source.base)) return;
          const baseForm = getFormState({
            frontmatter: source.base.frontmatter,
            workspaceId: source.workspaceId,
            path: source.path,
          });
          const localForm = { ...baseForm, ...source.form } as FormState;
          const merged = planDraftResume(
            source,
            draftSessionId,
            {
              id: latest.id,
              workspaceId: latest.workspaceId,
              snapshot: snapshotOf(latest),
            },
            {
              revision: source.baseRevision ?? '',
              markdown: source.markdown,
              frontmatter: projectConflictFrontmatter(
                source.base.frontmatter,
                changedFrontmatter(
                  buildFrontmatter(localForm),
                  buildFrontmatter(baseForm)
                )
              ),
            }
          );
          if (merged) {
            parseKnowledge(
              merged.markdown,
              latest.path.endsWith('.md') ? 'md' : 'mdx'
            );
            const next: NoteDraft = {
              ...source,
              base: snapshotOf(latest),
              baseRevision: latest.revision,
              path: latest.path,
              markdown: merged.markdown,
              form: getFormState({
                ...latest,
                frontmatter: merged.frontmatter,
              }) as unknown as Record<string, unknown>,
              updatedAt: new Date().toISOString(),
              version: uniqueId(),
            };
            const backupSession = `retained:resume:${uniqueId()}`;
            const backup: NoteDraft = {
              ...structuredClone(source),
              key: draftKey(source.page, backupSession),
              session: backupSession,
              retained: true,
              version: uniqueId(),
            };
            if (await persistDraftResume(drafts, source, next, backup)) {
              if (!unchanged()) return; // Backup survives navigation or concurrent input.
              applyDraft(next, false);
              setSelectedPath(latest.path);
              currentRef.current.selectedPath = latest.path;
              setPreviewUrl(latest.previewUrl);
              writeEntry(
                { workspaceId: latest.workspaceId, path: latest.path },
                'replace'
              );
              setDraftNotice('已安全接續此分頁草稿，並合併其他連線的修改');
              // The merged draft is now durable and contains the original edits.
              await drafts.deleteIf(backup);
              return;
            }
            if (unchanged())
              setDraftNotice('續作草稿未能可靠保存，原內容仍保留，未自動儲存');
          }
        }
      } catch {
        if (unchanged())
          setDraftNotice('無法安全接續草稿，請比較版本或另存；雙方內容皆保留');
      }
      // Plain drafts get a summary of both sides; one that holds no edits of
      // its own (e.g. the editor only normalized the source) is dropped.
      const plain =
        source.retained !== true &&
        source.offlineEdit === undefined &&
        source.pendingSave === undefined &&
        source.mergeDraft === undefined &&
        source.recoveryCopy === undefined;
      let comparison: DraftComparison | undefined;
      if (plain)
        try {
          comparison = compareDraft(
            source.base,
            draftLocalSnapshot(source, post),
            snapshotOf(post)
          );
        } catch {
          comparison = undefined;
        }
      if (
        comparison?.noEdits &&
        unchanged() &&
        (await drafts.deleteIf(source))
      ) {
        if (decision.others > 0)
          setDraftNotice(
            `另有 ${decision.others} 份其他分頁的草稿，可在「本機草稿」檢查`
          );
        return;
      }
      if (request === selectionRequestRef.current)
        setDraftOffer({ ...decision, comparison, post });
    }
  };
  /** The draft's edits as a source snapshot, projected like a save would. */
  const draftLocalSnapshot = (
    source: NoteDraft,
    post: PostDetail
  ): NoteConflictSnapshot => {
    const start = isNoteConflictSnapshot(source.base)
      ? source.base
      : snapshotOf(post);
    const baseForm = getFormState({
      frontmatter: start.frontmatter,
      workspaceId: source.workspaceId,
      path: source.path,
    });
    const localForm = { ...baseForm, ...source.form } as FormState;
    return {
      revision: source.baseRevision ?? '',
      markdown: source.markdown,
      frontmatter: projectConflictFrontmatter(
        start.frontmatter,
        changedFrontmatter(
          buildFrontmatter(localForm),
          buildFrontmatter(baseForm)
        )
      ),
    };
  };
  /** Load the merged result as unsaved edits on the latest server version. */
  const mergeOfferedDraft = () => {
    const offer = draftOffer;
    const merged = offer?.comparison?.merged;
    const latest = offer?.post;
    if (!offer || !merged || !latest || latest.revision !== merged.revision)
      return;
    try {
      parseKnowledge(
        merged.markdown,
        latest.path.endsWith('.md') ? 'md' : 'mdx'
      );
    } catch (err) {
      setError(
        `合併結果無法解析，草稿未變更：${err instanceof Error ? err.message : String(err)}`
      );
      return;
    }
    setDraftCompareOpen(false);
    applyDraft(
      {
        ...offer.draft,
        // If the server moves again before saving, the usual conflict
        // review takes over from this new base.
        base: snapshotOf(latest),
        baseRevision: latest.revision,
        path: latest.path,
        markdown: merged.markdown,
        form: getFormState({
          ...latest,
          frontmatter: merged.frontmatter,
        }) as unknown as Record<string, unknown>,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    setDraftNotice('已把本機草稿合併到最新版本');
  };
  const applyDraft = (draft: NoteDraft, asked: boolean) => {
    updateRecoveryMode(
      !draft.page.startsWith('new:') && !draft.baseRevision
        ? {
            id: draft.page,
            path: draft.path,
            baseRevision: undefined,
            reason: 'unbased',
          }
        : undefined
    );
    retainDraftOnWriteRef.current = false;
    setDraftOffer(null);
    updateMergeDraft(draft.mergeDraft);
    setMergeOpen(draft.mergeDraft !== undefined);
    setMergeError('');
    updateRecoveryCopy(draft.recoveryCopy);
    setRecoveryNotice(
      hasUnconfirmedRecoveryCopy(draft.recoveryCopy)
        ? isNoteRecoveryCopy(draft.recoveryCopy)
          ? '有一筆私人另存尚未確認，可在版本比較中重試同一筆另存。'
          : '復原紀錄格式不相容，不能猜測重送；目前內容仍保留，請先複製備份。'
        : ''
    );
    if (hasUnconfirmedRecoveryCopy(draft.recoveryCopy))
      setSaveError('私人另存尚未確認；請開啟版本比較重試，原內容仍保留。');
    baseSnapshotRef.current = draft.base;
    if (
      isNoteConflictSnapshot(draft.base) &&
      draft.base.revision === draft.baseRevision
    )
      savedFormRef.current = getFormState({
        frontmatter: draft.base.frontmatter,
        workspaceId: draft.workspaceId,
        path: draft.path,
      });
    const ancestors = Array.isArray(draft.restoredFrom)
      ? draft.restoredFrom.filter(
          (item) =>
            item &&
            typeof item.key === 'string' &&
            typeof item.version === 'string'
        )
      : [];
    restoredDraftsRef.current = [
      ...new Map(
        [
          ...ancestors,
          ...(draft.session !== draftSessionId &&
          typeof draft.version === 'string'
            ? [{ key: draft.key, version: draft.version }]
            : []),
        ].map((item) => [item.key, item])
      ).values(),
    ];
    pendingNoteSaveRef.current = draft.pendingSave;
    setRetryableSave(
      isPendingNoteSave(draft.pendingSave) &&
        draft.pendingSave.page === draft.page
    );
    if (draft.pendingSave !== undefined) {
      const valid =
        isPendingNoteSave(draft.pendingSave) &&
        draft.pendingSave.page === draft.page;
      setSaveError(
        valid
          ? '有一筆儲存尚未確認；請先重試核對原請求，後續修改仍保留。'
          : '待確認儲存紀錄格式不相容，草稿仍保留；請先複製目前內容備份。'
      );
    }
    // Keep the draft's base so a changed server version surfaces as a conflict.
    if (draft.baseRevision) revisionRef.current = draft.baseRevision;
    const restoredForm = {
      ...EMPTY_FORM,
      ...(savedFormRef.current ?? {}),
      ...draft.form,
      workspaceId: draft.workspaceId,
    } as FormState;
    currentRef.current = {
      markdown: draft.markdown,
      form: restoredForm,
      selectedPath: currentRef.current.selectedPath,
    };
    dirtyRef.current = true;
    setForm(restoredForm);
    setMarkdown(draft.markdown);
    // Invalid MDX comes back in source mode with its error, never saved as is.
    let loaded = false;
    try {
      parseKnowledge(draft.markdown, draft.path.endsWith('.md') ? 'md' : 'mdx');
      loaded = loadIntoEditor(draft.markdown, draft.path);
    } catch (err) {
      visualInvalid.current = true;
      setSyntaxError(err instanceof Error ? err.message : String(err));
    }
    setMode(loaded ? 'visual' : 'markdown');
    modeRef.current = loaded ? 'visual' : 'markdown';
    activeRef.current = true;
    setDirty(true);
    const notice = asked ? '已還原本機草稿' : '已還原此分頁未儲存的內容';
    setStatus(notice);
    setDraftNotice(notice);
  };
  const refreshUnsavedNew = useCallback(async () => {
    const all = await drafts.list().catch(() => []);
    setUnsavedNew(
      all
        .filter((draft) => draft.page.startsWith('new:') && !draft.offlineNew)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }, [drafts]);
  const restoreNewDraft = (draft: NoteDraft, confirmed = false) => {
    if (
      !confirmed &&
      dirty &&
      !window.confirm('尚有未儲存內容。確定開啟另一份草稿？')
    )
      return;
    selectionRequestRef.current++;
    editorDocumentRef.current++;
    revisionRef.current = undefined;
    draftPageRef.current = draft.page;
    savedFormRef.current = null;
    setSelectedPath('');
    setPreviewUrl('');
    setRecentUploads([]);
    setConflict(false);
    setError('');
    setSaveError('');
    setRefreshError('');
    applyDraft({ ...draft, baseRevision: undefined }, true);
  };
  const resumeLocalDraft = async (draft: NoteDraft, signal: AbortSignal) => {
    if (
      savingRef.current ||
      uploadingRef.current ||
      selectionLoadingRef.current
    )
      throw new Error('正在儲存、上傳或開啟文件，請完成後再載入草稿。');
    if (
      typeof draft.markdown !== 'string' ||
      !draft.form ||
      typeof draft.form.title !== 'string'
    )
      throw new Error('草稿內容格式不相容，請先下載完整備份，不猜測載入。');
    if (draft.offlineEdit !== undefined && !isOfflineEditDraft(draft))
      throw new Error('離線草稿格式不相容，請先下載完整備份，不猜測載入。');
    if (pendingOfflineAttachments(draft))
      throw new Error(
        '離線附件尚未全部確認，請先回離線草稿完成上傳，或下載備份。'
      );
    if (!workspaces.some((workspace) => workspace.id === draft.workspaceId))
      throw new Error('草稿所屬工作區不存在，請先備份並檢查工作區設定。');
    if (
      dirtyRef.current &&
      !window.confirm(
        '載入另一份本機草稿？目前編輯內容會先保留在此裝置，不會自動發布。'
      )
    )
      return false;
    // Resuming an entry reached with Back/Forward replaces that entry so the
    // forward stack survives the explicit review.
    const resumeHistory = displayedEntryRef.current?.draft ? 'replace' : 'push';
    const selection = selectionRequestRef.current;
    const signature = draftSignature(
      latestMarkdownRef.current(),
      currentRef.current.form
    );
    const checkContext = () => {
      signal.throwIfAborted();
      if (
        selection !== selectionRequestRef.current ||
        savingRef.current ||
        uploadingRef.current ||
        signature !==
          draftSignature(latestMarkdownRef.current(), currentRef.current.form)
      )
        throw new Error('目前文件或儲存狀態已變更，未載入草稿，請重新確認。');
    };
    const checkRecord = async () => {
      const current = (await drafts.list()).filter(
        (item) => item.key === draft.key
      );
      checkContext();
      if (
        !current.length ||
        current.some((item) => !sameDraftSnapshot(item, draft))
      )
        throw new Error(
          '選定草稿已變更或移除，未載入舊快照；請重新讀取後再選取。'
        );
    };
    await checkRecord();
    if (
      dirtyRef.current ||
      pendingNoteSaveRef.current !== undefined ||
      mergeDraftRef.current !== undefined
    )
      await retainDraftBeforeSave(
        writeDraftRef.current(latestMarkdownRef.current())
      );
    await checkRecord();
    let post: PostDetail | undefined;
    if (!draft.page.startsWith('new:')) {
      const response = await fetch(
        `/api/workspace/page?id=${encodeURIComponent(draft.page)}`,
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        }
      );
      const payload = await response.json();
      if (response.ok) {
        const candidate = payload.post as Partial<PostDetail> | undefined;
        if (
          !candidate ||
          typeof candidate.id !== 'string' ||
          typeof candidate.path !== 'string' ||
          !/\.mdx?$/.test(candidate.path) ||
          typeof candidate.markdown !== 'string' ||
          typeof candidate.workspaceId !== 'string' ||
          typeof candidate.previewUrl !== 'string' ||
          typeof candidate.revision !== 'string' ||
          !/^[a-f0-9]{64}$/.test(candidate.revision) ||
          !candidate.frontmatter ||
          typeof candidate.frontmatter !== 'object' ||
          Array.isArray(candidate.frontmatter)
        )
          throw new Error('伺服器來源資料不完整，未變更目前文件；草稿仍保留。');
        post = payload.post as PostDetail;
        if (post.id !== draft.page)
          throw new Error('來源身分不符，未載入其他筆記。');
      } else if (response.status !== 404)
        throw new Error(
          `${response.status}: ${payload.error ?? '無法核對來源，草稿仍保留。'}`
        );
    }
    await checkRecord();
    if (draft.offlineEdit !== undefined && post?.frontmatter.locked)
      throw new Error(
        '來源筆記已鎖定，未同步離線草稿；內容仍保留，可先下載備份。'
      );
    if (
      post &&
      !post.frontmatter.deletedAt &&
      post.workspaceId === draft.workspaceId
    ) {
      if (
        !(await selectPost(
          post.path,
          {
            confirmed: true,
            offerDraft: false,
            mode: 'markdown',
            history: resumeHistory,
          },
          post
        ))
      )
        throw new Error('來源無法開啟，草稿仍保留。');
      applyDraft(draft, true);
      if (
        draft.baseRevision &&
        draft.baseRevision !== post.revision &&
        draft.pendingSave === undefined
      ) {
        setConflict(true);
        setError('來源版本與草稿基準不同，請比較後合併或另存，不會自動覆寫。');
      }
    } else {
      selectionRequestRef.current++;
      editorDocumentRef.current++;
      activeRef.current = true;
      selectionLoadingRef.current = 0;
      draftPageRef.current = draft.page;
      revisionRef.current = draft.baseRevision;
      savedFormRef.current = null;
      setSelectedPath('');
      currentRef.current = {
        markdown: '',
        form: { ...EMPTY_FORM, workspaceId: draft.workspaceId },
        selectedPath: '',
      };
      setPreviewUrl('');
      setRecentUploads([]);
      setConflict(false);
      setError('');
      setSaveError('');
      setRefreshError('');
      applyDraft(draft, true);
      setMergeOpen(false);
      if (!draft.page.startsWith('new:')) {
        updateRecoveryMode({
          id: draft.page,
          path: draft.path,
          baseRevision: draft.baseRevision,
          reason: !post
            ? 'missing'
            : post.frontmatter.deletedAt
              ? 'trash'
              : 'moved',
        });
        setMode('markdown');
        modeRef.current = 'markdown';
      }
      setWorkspaceId(draft.workspaceId);
      workspaceIdRef.current = draft.workspaceId;
      localStorage.setItem('notes-workspace', draft.workspaceId);
      setView('notes');
      writeEntry({ workspaceId: draft.workspaceId, path: '' }, resumeHistory);
    }
    // Persist into this tab's mutable slot; other sessions stay separate.
    await retainDraftBeforeSave(
      writeDraftRef.current(latestMarkdownRef.current())
    );
    if (!signal.aborted && recoveryModeRef.current) {
      writeEntry(
        {
          workspaceId: draft.workspaceId,
          path: currentRef.current.selectedPath,
          draft: draftKey(draft.page, draftSessionId),
        },
        'replace'
      );
    }
    return true;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Re-read when returning to a workspace home.
  useEffect(() => {
    if (!selectedPath && !dirty) void refreshUnsavedNew();
  }, [selectedPath, workspaceId, dirty, refreshUnsavedNew]);
  // Notes left unsaved by a closed window were saved in the background.
  useEffect(() => {
    const synced = () => {
      void refreshUnsavedNew();
      void loadPosts().catch(() => {});
    };
    window.addEventListener(DRAFTS_SYNCED, synced);
    return () => window.removeEventListener(DRAFTS_SYNCED, synced);
  }, [refreshUnsavedNew, loadPosts]);

  useEffect(() => {
    const recovery = sessionStorage.getItem('cms-recovery');
    if (recovery) {
      try {
        const value = JSON.parse(recovery);
        setMarkdown(value.markdown);
        try {
          parseKnowledge(
            value.markdown,
            value.selectedPath?.endsWith('.md') ? 'md' : 'mdx'
          );
          visualInvalid.current = false;
          setSyntaxError('');
        } catch (err) {
          visualInvalid.current = true;
          setSyntaxError(err instanceof Error ? err.message : String(err));
        }
        const recoveredWorkspace = value.form.workspaceId ?? 'blog';
        setWorkspaceId(recoveredWorkspace);
        setForm({ ...value.form, workspaceId: recoveredWorkspace });
        setSelectedPath(value.selectedPath);
        revisionRef.current = value.revision;
        activeRef.current = true;
        setDirty(true);
        setStatus('已復原未儲存內容');
      } catch {
        sessionStorage.removeItem('cms-recovery');
      }
    }
  }, []);

  const updateForm = <K extends keyof FormState>(
    key: K,
    value: FormState[K]
  ) => {
    if (selectedPost?.deletedAt) return;
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
  };

  const addCardSummaryAnnotation = (
    summary: string | undefined,
    url: string | undefined,
    label: string | undefined
  ) => {
    if (!summary?.trim() || !url || !label) return false;
    const note = createAnnotation({
      id: uniqueId(),
      text: `${label}：${url}\n\n${summary.trim()}`,
    });
    setForm((current) => ({
      ...current,
      annotations: [...(current.annotations ?? []), note],
    }));
    setDirty(true);
    annotationController.show();
    return true;
  };

  const updateMarkdown = (value: string) => {
    traceSync('input');
    setMarkdown(value);
    setDirty(true);
    // A remote revision can arrive before the next render.
    dirtyRef.current = true;
    try {
      parseKnowledge(value, selectedPath.endsWith('.md') ? 'md' : 'mdx');
      visualInvalid.current = false;
      setSyntaxError('');
    } catch (err) {
      visualInvalid.current = true;
      setSyntaxError(err instanceof Error ? err.message : String(err));
    }
  };

  const syncYooptaFromMarkdown = () => {
    if (loadIntoEditor(markdown)) setMode('visual');
  };

  const insertAtCursor = (
    value: string,
    selectionStart = 0,
    selectionEnd = value.length
  ) => {
    const textarea = textareaRef.current;
    const prefix =
      markdown.endsWith('\n') || markdown.length === 0 ? '' : '\n\n';
    if (!textarea) {
      updateMarkdown(`${markdown}${prefix}${value}`);
      setMode('markdown');
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.replace(
      start,
      end,
      `${prefix}${value}`,
      start + prefix.length + selectionStart,
      start + prefix.length + selectionEnd
    );
    setMode('markdown');
    setMarkdownView((current) => (current === 'preview' ? 'split' : current));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + prefix.length + selectionStart,
        start + prefix.length + selectionEnd
      );
    });
  };

  const insertSnippet = (value: string) => {
    insertAtCursor(value);
  };

  const insertImagesMarkdown = (images: UploadedImage[]) => {
    const markdownImages = images
      .map((image) => `![${getImageAlt(image.fileName)}](${image.url})`)
      .join('\n\n');
    const firstAlt = getImageAlt(images[0]?.fileName ?? '');
    if (images.length > 1 && !selectedPath.endsWith('.md')) {
      const open = '<ImageCarousel>\n\n';
      insertAtCursor(
        `${open}${markdownImages}\n\n</ImageCarousel>\n`,
        open.length + 2,
        open.length + 2 + firstAlt.length
      );
      return;
    }
    insertAtCursor(`${markdownImages}\n`, 2, 2 + firstAlt.length);
  };

  const wrapSelection = (
    before: string,
    after: string,
    placeholder: string
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      const value = `${before}${placeholder}${after}`;
      insertAtCursor(value, before.length, before.length + placeholder.length);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = markdown.slice(start, end) || placeholder;
    const value = `${before}${selected}${after}`;
    textarea.replace(
      start,
      end,
      value,
      start + before.length,
      start + before.length + selected.length
    );
    setMode('markdown');
    setMarkdownView((current) => (current === 'preview' ? 'split' : current));
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + selected.length
      );
    });
  };

  const insertHeading = () => {
    insertAtCursor('## Heading\n\n', 3, 10);
  };

  const insertLink = () => {
    wrapSelection('[', '](https://example.com)', 'link text');
  };

  const openImagePicker = useCallback(() => {
    imageInsertAtRef.current =
      typeof editor.path.current === 'number'
        ? editor.path.current + 1
        : undefined;
    imageInputRef.current?.click();
  }, [editor]);

  const closeYooptaSlash = useCallback(() => {
    setYooptaSlash((current) => ({ ...current, open: false, search: '' }));
  }, []);

  /** `soft`: right after opening, a missing slash may not be committed yet. */
  const syncYooptaSlashSearch = useCallback(
    (soft = false) => {
      if (ime.current.active || ime.current.settling) return;
      const selection = window.getSelection();
      const anchorNode = selection?.anchorNode;
      const anchorElement =
        anchorNode instanceof HTMLElement
          ? anchorNode
          : anchorNode?.parentElement;
      const block = anchorElement?.closest('[data-yoopta-block-id]');
      slashBlockRef.current =
        block?.getAttribute('data-yoopta-block-id') ?? null;
      const text = block?.textContent ?? '';
      const slashIndex = text.lastIndexOf('/');

      if (slashIndex < 0) {
        if (!soft) closeYooptaSlash();
        return;
      }

      setYooptaSlash((current) => ({
        ...current,
        search: text.slice(slashIndex + 1).trimStart(),
        selected: 0,
      }));
    },
    [closeYooptaSlash]
  );

  // IME commits and pasted text change the query without a usable keydown.
  useEffect(() => {
    if (!yooptaSlash.open) return;
    const sync = () => requestAnimationFrame(() => syncYooptaSlashSearch());
    // Catch up with text typed while the menu was opening.
    const first = requestAnimationFrame(() => syncYooptaSlashSearch(true));
    editor.on('change', sync);
    return () => {
      cancelAnimationFrame(first);
      editor.off('change', sync);
    };
  }, [editor, yooptaSlash.open, syncYooptaSlashSearch]);

  const slashAnchorRef = useRef<DOMRect | null>(null);
  const openYooptaSlash = useCallback((target: HTMLElement, search = '') => {
    slashBlockRef.current =
      target.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset
        .yooptaBlockId ?? null;
    requestAnimationFrame(() => {
      if (ime.current.active || ime.current.settling || !target.isConnected)
        return;
      const selection = window.getSelection();
      const range =
        selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      const rangeRect = range?.getBoundingClientRect();
      const fallbackRect =
        target.closest('[contenteditable="true"]')?.getBoundingClientRect() ??
        target.getBoundingClientRect();
      const rect =
        rangeRect && (rangeRect.width > 0 || rangeRect.height > 0)
          ? rangeRect
          : fallbackRect;
      slashAnchorRef.current = rect;
      setYooptaSlash({
        open: true,
        search,
        selected: 0,
        ...placeMenu(rect, SLASH_MENU_SIZE),
      });
      // Firefox may commit the slash after this frame; do not close the
      // freshly opened menu by reading the pre-input DOM here.
    });
  }, []);

  // The on-screen keyboard opening (or the page scrolling under it) moves
  // the visible area; keep the open menu next to the caret and on screen.
  useEffect(() => {
    const view = window.visualViewport;
    if (!yooptaSlash.open || !view) return;
    const place = () => {
      const selection = window.getSelection();
      const rect =
        selection?.rangeCount && selection.getRangeAt(0).getClientRects()[0];
      const anchor = rect || slashAnchorRef.current;
      if (!anchor) return;
      setYooptaSlash((current) =>
        current.open
          ? { ...current, ...placeMenu(anchor, SLASH_MENU_SIZE) }
          : current
      );
    };
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    return () => {
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
    };
  }, [yooptaSlash.open]);

  const applyYooptaSlashItem = useCallback(
    (item: SlashCommandItem) => {
      if (
        item.id === 'ExcerptBoundary' &&
        hasExcerptBoundaryBlock(editor.getEditorValue())
      ) {
        closeYooptaSlash();
        return;
      }
      setSlashHistory((history) => {
        const next = recordSlashUse(history, item.id);
        try {
          window.localStorage.setItem(
            'notes-slash-recent',
            JSON.stringify(next)
          );
        } catch {
          /* Private mode or blocked storage: this visit only. */
        }
        return next;
      });
      if (item.id === 'PageTags' || item.id === 'InlineAi') {
        const blockId = slashBlockRef.current;
        const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
        if (slate) {
          const text = SlateNode.string(slate);
          const slash = text.lastIndexOf('/');
          if (slash >= 0) {
            const end = SlateEditor.end(slate, []);
            const start = SlateEditor.before(slate, end, {
              distance: text.length - slash,
              unit: 'offset',
            });
            if (start)
              SlateTransforms.delete(slate, {
                at: { anchor: start, focus: end },
              });
          }
        }
        closeYooptaSlash();
        if (item.id === 'InlineAi') {
          requestAnimationFrame(() =>
            openInlineAiRef.current('slash', blockId ? { blockId } : undefined)
          );
          return;
        }
        setTagPickerOpen(true);
        return;
      }
      if (item.id === 'SubPage') {
        startSubPageRef.current(slashBlockRef.current);
        return;
      }
      if (item.id === 'LeetCode') {
        closeYooptaSlash();
        setLeetCodeImportOpen(true);
        return;
      }
      if (item.id.startsWith('TemplateValue:')) {
        closeYooptaSlash();
        insertAtSlashRef.current(
          slashBlockRef.current,
          editor.y.inline('template-value', {
            props: {
              nodeType: 'inlineVoid',
              name: item.id.slice('TemplateValue:'.length),
            },
            children: [editor.y.text('')],
          })
        );
        return;
      }
      if (item.id === 'Database') {
        closeYooptaSlash();
        void createDatabaseRef.current(slashBlockRef.current);
        return;
      }
      if (item.id === 'Footnote') {
        closeYooptaSlash();
        insertFootnoteRef.current(slashBlockRef.current);
        return;
      }
      if (item.id === 'ImageCarousel') {
        // Pick several images; they upload into one carousel right here.
        const block = slashBlockRef.current
          ? editor.getEditorValue()[slashBlockRef.current]
          : undefined;
        const slate = block ? editor.blockEditorsMap[block.id] : undefined;
        const text = slate ? SlateNode.string(slate) : '';
        const slash = text.lastIndexOf('/');
        if (slate && slash >= 0) {
          const end = SlateEditor.end(slate, []);
          const start = SlateEditor.before(slate, end, {
            distance: text.length - slash,
            unit: 'offset',
          });
          if (start)
            SlateTransforms.delete(slate, {
              at: { anchor: start, focus: end },
            });
        }
        const empty = !text.slice(0, Math.max(slash, 0)).trim();
        closeYooptaSlash();
        imageInsertAtRef.current = block
          ? block.meta.order + (empty ? 0 : 1)
          : undefined;
        imageInputRef.current?.click();
        return;
      }
      if (
        item.id === 'Image' ||
        item.id === 'Code' ||
        item.id === 'LinkPicker'
      ) {
        const block = slashBlockRef.current
          ? editor.getEditorValue()[slashBlockRef.current]
          : undefined;
        const slate = block ? editor.blockEditorsMap[block.id] : undefined;
        const text = slate ? SlateNode.string(slate) : '';
        const slash = text.lastIndexOf('/');
        const empty = slash >= 0 ? !text.slice(0, slash).trim() : !text.trim();
        const targetType = item.id;
        const content =
          item.id === 'Image'
            ? editor.y('image', {
                props: { ...imageProps(), nodeType: 'void' },
              })
            : item.id === 'LinkPicker'
              ? editor.y('link-picker', { props: { nodeType: 'void' } })
              : editor.y('code', {
                  props: {
                    nodeType: 'void',
                    kind: 'code',
                    source: '```text\n\n```',
                  },
                });
        editor.batchOperations(() => {
          if (slate && slash >= 0) {
            const end = SlateEditor.end(slate, []);
            const start = SlateEditor.before(slate, end, {
              distance: text.length - slash,
              unit: 'offset',
            });
            if (start)
              SlateTransforms.delete(slate, {
                at: { anchor: start, focus: end },
              });
          }
          if (block && empty)
            editor.toggleBlock(targetType, {
              at: block.meta.order,
              scope: 'block',
              preserveContent: false,
              focus: false,
              elements: content,
            });
          else
            editor.insertBlock(targetType, {
              at: block ? block.meta.order + 1 : undefined,
              focus: false,
              elements: content,
            });
        });
        closeYooptaSlash();
        return;
      }

      // Snippets and registry components insert the block their MDX loads as.
      const snippet =
        item.id === 'ExcerptBoundary'
          ? excerptBoundary(selectedPath?.endsWith('.md') ? 'md' : 'mdx')
          : (KNOWLEDGE_SNIPPETS[item.id] ?? componentByBlock(item.id)?.snippet);
      if (snippet) {
        const block = Object.values(
          loadMdx(
            snippet,
            item.id === 'ExcerptBoundary' && selectedPath?.endsWith('.md')
              ? 'md'
              : 'mdx'
          ).value
        )[0];
        // The block where / was typed, never whatever Yoopta last focused.
        const target = slashBlockRef.current
          ? editor.getEditorValue()[slashBlockRef.current]
          : undefined;
        const slate = target ? editor.blockEditorsMap[target.id] : undefined;
        const text = slate ? SlateNode.string(slate) : '';
        const slash = text.lastIndexOf('/');
        const empty = slash >= 0 ? !text.slice(0, slash).trim() : !text.trim();
        if (target && slate && !empty) {
          // Text before the command stays: drop only "/query" and add the
          // new block after this one.
          editor.batchOperations(() => {
            if (slash >= 0) {
              const end = SlateEditor.end(slate, []);
              const start = SlateEditor.before(slate, end, {
                distance: text.length - slash,
                unit: 'offset',
              });
              if (start)
                SlateTransforms.delete(slate, {
                  at: { anchor: start, focus: end },
                });
            }
            editor.insertBlock(block.type, {
              at: target.meta.order + 1,
              focus: true,
              elements: block.value[0] as any,
            });
          });
        } else
          editor.toggleBlock(block.type, {
            at: target?.meta.order,
            scope: 'block',
            preserveContent: false,
            focus: true,
            elements: block.value[0] as any,
          });
        closeYooptaSlash();
        return;
      }

      editor.toggleBlock(item.id, {
        scope: 'block',
        preserveContent: false,
        focus: true,
      });
      closeYooptaSlash();
      setStatus(`Inserted ${item.title}`);
    },
    [closeYooptaSlash, editor, selectedPath]
  );

  /** Text before the caret in the focused leaf, if the caret is in plain prose. */
  const caretLeaf = (blockId: string) => {
    const slate = editor.blockEditorsMap[blockId];
    const selection = slate?.selection;
    if (!slate || !selection || !SlateRange.isCollapsed(selection)) return null;
    const leaf = SlateNode.get(slate, selection.anchor.path);
    // Inline code keeps literal brackets.
    if (!SlateText.isText(leaf) || (leaf as { code?: boolean }).code)
      return null;
    return {
      path: selection.anchor.path,
      offset: selection.anchor.offset,
      before: leaf.text.slice(0, selection.anchor.offset),
    };
  };
  const setLinkMenu = (next: typeof pageLinkMenu) => {
    pageLinkMenuRef.current = next;
    setPageLinkMenu(next);
  };
  const syncPageLinkMenu = (opening: boolean) => {
    if (ime.current.active || ime.current.settling) return;
    const pageLinkMenu = pageLinkMenuRef.current;
    const anchor = window.getSelection()?.anchorNode;
    const blockId =
      pageLinkMenu?.blockId ??
      (anchor instanceof Element
        ? anchor
        : anchor?.parentElement
      )?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset.yooptaBlockId;
    const caret = blockId ? caretLeaf(blockId) : null;
    if (!blockId || !caret) {
      if (pageLinkMenu) setLinkMenu(null);
      return;
    }
    const trigger = findLinkTrigger(caret.before);
    const key = trigger
      ? `${blockId}:${caret.path.join()}:${trigger.start}`
      : '';
    if (
      !pageLinkMenu &&
      !(
        opening &&
        trigger &&
        key !== dismissedLink.current &&
        (opensLinkTrigger(caret.before) ||
          Date.now() - bracketTypedAt.current < 1000)
      )
    )
      return;
    if (
      !trigger ||
      (pageLinkMenu &&
        (pageLinkMenu.start !== trigger.start ||
          pageLinkMenu.path.join() !== caret.path.join()))
    ) {
      setLinkMenu(null);
      return;
    }
    // `:name` with no emoji, once the list has loaded, is just text.
    if (
      trigger.opener === 'emoji' &&
      emojiIndex &&
      !searchEmoji(emojiIndex, trigger.query, 1).length
    ) {
      dismissedLink.current = key;
      setLinkMenu(null);
      return;
    }
    // `@word` that matches no date or page is just text (e.g. a handle).
    if (
      trigger.opener === 'mention' &&
      trigger.query.trim() &&
      !couldBeDate(trigger.query) &&
      !searchPages(
        allPosts.filter((post) => !post.deletedAt),
        trigger.query,
        { limit: 1, titleOnly: true }
      ).length
    ) {
      dismissedLink.current = key;
      setLinkMenu(null);
      return;
    }
    const rect = window.getSelection()?.getRangeAt(0)?.getBoundingClientRect();
    const current = pageLinkMenu;
    setLinkMenu({
      blockId,
      path: caret.path,
      start: trigger.start,
      query: trigger.query,
      opener: trigger.opener,
      selected: current?.query === trigger.query ? current.selected : 0,
      // Stays where it opened while the query is typed.
      ...(current
        ? {
            x: current.x,
            y: current.y,
            above: current.above,
            maxHeight: current.maxHeight,
          }
        : placeMenu(rect ?? { top: 72, bottom: 80, left: 12 }, LINK_MENU_SIZE)),
    });
  };
  const syncPageLinkMenuRef = useRef(syncPageLinkMenu);
  useEffect(() => {
    if (!pageLinkMenu || !window.visualViewport) return;
    const place = () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      const current = pageLinkMenuRef.current;
      if (!current) return;
      const next = { ...current, ...placeMenu(rect, LINK_MENU_SIZE) };
      pageLinkMenuRef.current = next;
      setPageLinkMenu(next);
    };
    const viewport = window.visualViewport;
    viewport.addEventListener('resize', place);
    viewport.addEventListener('scroll', place);
    return () => {
      viewport.removeEventListener('resize', place);
      viewport.removeEventListener('scroll', place);
    };
  }, [pageLinkMenu]);
  syncPageLinkMenuRef.current = syncPageLinkMenu;
  const insertPageLink = (target: PostSummary, heading?: HeadingTarget) => {
    const menu = pageLinkMenuRef.current;
    setLinkMenu(null);
    if (!menu) return;
    const slate = editor.blockEditorsMap[menu.blockId];
    const caret = caretLeaf(menu.blockId);
    if (!slate || !caret || caret.path.join() !== menu.path.join()) return;
    const pageTitle = target.title.replace(/[[\]]/g, '') || '未命名筆記';
    // A heading on this page is a plain #fragment link.
    const here = heading && target.path === selectedPath;
    const title = heading
      ? here
        ? heading.text
        : `${pageTitle} › ${heading.text}`
      : pageTitle;
    const url = heading
      ? here
        ? `#${heading.slug}`
        : `page:${target.id}#${heading.slug}`
      : `page:${target.id}`;
    SlateEditor.withoutNormalizing(slate, () => {
      SlateTransforms.select(slate, {
        anchor: { path: menu.path, offset: menu.start },
        focus: { path: menu.path, offset: caret.offset },
      });
      SlateTransforms.delete(slate);
      SlateTransforms.insertNodes(slate, [
        editor.y.inline('link', {
          props: { url },
          children: [editor.y.text(title)],
        }),
        { text: ' ' },
      ]);
    });
  };

  const insertDateMention = (value: string) => {
    const menu = pageLinkMenuRef.current;
    setLinkMenu(null);
    if (!menu) return;
    const slate = editor.blockEditorsMap[menu.blockId];
    const caret = caretLeaf(menu.blockId);
    if (!slate || !caret || caret.path.join() !== menu.path.join()) return;
    SlateEditor.withoutNormalizing(slate, () => {
      SlateTransforms.select(slate, {
        anchor: { path: menu.path, offset: menu.start },
        focus: { path: menu.path, offset: caret.offset },
      });
      SlateTransforms.delete(slate);
      SlateTransforms.insertNodes(slate, [
        editor.y.inline('date-mention', {
          props: { value, nodeType: 'inlineVoid' },
          children: [editor.y.text('')],
        }),
        { text: ' ' },
      ]);
    });
  };
  const insertEmoji = (emoji: string) => {
    const menu = pageLinkMenuRef.current;
    setLinkMenu(null);
    if (!menu) return;
    const slate = editor.blockEditorsMap[menu.blockId];
    const caret = caretLeaf(menu.blockId);
    if (!slate || !caret || caret.path.join() !== menu.path.join()) return;
    SlateTransforms.select(slate, {
      anchor: { path: menu.path, offset: menu.start },
      focus: { path: menu.path, offset: caret.offset },
    });
    SlateTransforms.insertText(slate, emoji);
  };
  const chooseLink = (choice: LinkChoice) =>
    choice.kind === 'date'
      ? insertDateMention(choice.value)
      : choice.kind === 'emoji'
        ? insertEmoji(choice.entry.emoji)
        : insertPageLink(choice.page, choice.heading);

  /**
   * Replaces the typed `/註腳` with a reference `[^n]` and adds `[^n]: ` at
   * the end of the page, where the caret moves to write the note.
   */
  const insertFootnote = (blockId: string | null) => {
    if (!blockId) return;
    const slate = editor.blockEditorsMap[blockId];
    const caret = caretLeaf(blockId);
    if (!slate || !caret) return;
    const slash = caret.before.lastIndexOf('/');
    const label = nextFootnoteLabel(editor);
    SlateEditor.withoutNormalizing(slate, () => {
      if (slash >= 0)
        SlateTransforms.delete(slate, {
          at: {
            anchor: { path: caret.path, offset: slash },
            focus: { path: caret.path, offset: caret.offset },
          },
        });
      SlateTransforms.insertNodes(slate, [
        editor.y.inline('footnote-ref', {
          props: { nodeType: 'inlineVoid', identifier: label, label },
          children: [editor.y.text('')],
        }),
        { text: '' },
      ]);
    });
    const last = Math.max(
      ...Object.values(editor.getEditorValue()).map((block) => block.meta.order)
    );
    editor.insertBlock('KnowledgeFootnote', {
      at: last + 1,
      focus: true,
      elements: editor.y('knowledge-footnote', {
        props: { identifier: label, label },
        children: [editor.y.text('')],
      }),
    });
  };
  /** Replaces the typed `/query` with an inline element. */
  const insertAtSlash = (blockId: string | null, node: unknown) => {
    if (!blockId) return;
    const slate = editor.blockEditorsMap[blockId];
    const caret = caretLeaf(blockId);
    if (!slate || !caret) return;
    const slash = caret.before.lastIndexOf('/');
    SlateEditor.withoutNormalizing(slate, () => {
      if (slash >= 0)
        SlateTransforms.delete(slate, {
          at: {
            anchor: { path: caret.path, offset: slash },
            focus: { path: caret.path, offset: caret.offset },
          },
        });
      SlateTransforms.insertNodes(slate, [node as never, { text: '' }]);
    });
  };
  /** Saves pending edits; false when they could not be saved. */
  const settleEdits = async () => {
    if (!dirtyRef.current) return true;
    await saveRef.current();
    return !dirtyRef.current;
  };
  /**
   * A new page from a template, written at once and opened: placeholders
   * filled in, its title pattern, icon and tags, and this workspace's
   * new-page layout.
   */
  const newFromTemplate = async (templateId: string) => {
    const template = availableTemplates.find((page) => page.id === templateId);
    if (!template || savingRef.current || uploadingRef.current) return;
    if (!(await settleEdits())) return;
    setError('');
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?path=${encodeURIComponent(template.path)}`
      );
      const now = new Date();
      const pattern = post.frontmatter.templateTitle;
      const layout = effectivePageDefaults(preferences, currentWorkspace);
      const { post: created } = await postJson('page', {
        frontmatter: {
          title:
            typeof pattern === 'string'
              ? templateTitle(pattern, now)
              : template.title || '未命名筆記',
          workspaceId,
          ...(typeof post.frontmatter.icon === 'string'
            ? { icon: post.frontmatter.icon }
            : {}),
          ...(Array.isArray(post.frontmatter.tags)
            ? { tags: post.frontmatter.tags }
            : {}),
          ...(layout.fullWidth ? { fullWidth: true } : {}),
          ...(layout.smallText ? { smallText: true } : {}),
          ...(layout.font ? { font: layout.font } : {}),
        },
        markdown: instantiateTemplate(post.markdown, now),
      });
      await loadPosts();
      setSidebarOpen(false);
      await selectPost(created.path);
      setStatus(`已從範本「${template.title}」建立`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  /** A template copied from the open page; the page itself is unchanged. */
  const saveAsTemplate = async () => {
    if (!selectedPath || savingRef.current || uploadingRef.current) return;
    if (!(await settleEdits())) return;
    setError('');
    try {
      const title = form.title.trim() || '未命名筆記';
      const { post: created } = await postJson('page', {
        frontmatter: {
          title: `${title}（範本）`,
          workspaceId,
          template: true,
          ...(form.icon ? { icon: form.icon } : {}),
          ...(splitList(form.tags).length
            ? { tags: splitList(form.tags) }
            : {}),
        },
        markdown: latestMarkdownRef.current(),
      });
      document.getElementById('note-page-settings')?.hidePopover?.();
      await loadPosts();
      await selectPost(created.path);
      setStatus(`已另存為範本「${title}（範本）」；可在這裡調整內容與標題規則`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  /**
   * Fills the current, still empty page from a template: body with its
   * placeholders filled in, plus title, icon and tags where empty.
   */
  const applyTemplate = async (template: PostSummary) => {
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?path=${encodeURIComponent(template.path)}`
      );
      const now = new Date();
      const body = instantiateTemplate(post.markdown, now);
      const pattern = post.frontmatter.templateTitle;
      setForm((current) => ({
        ...current,
        // The new-page placeholder title counts as empty.
        title:
          (current.title.trim() !== '未命名筆記' && current.title.trim()) ||
          (typeof pattern === 'string'
            ? templateTitle(pattern, now)
            : current.title),
        icon:
          current.icon ||
          (typeof post.frontmatter.icon === 'string'
            ? post.frontmatter.icon
            : ''),
        tags: current.tags || joinList(post.frontmatter.tags),
      }));
      setMarkdown(body);
      loadIntoEditor(body, selectedPath);
      setDirty(true);
      setStatus(`已套用範本「${template.title}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  /** MDX of some blocks, in document order. */
  const blocksSource = (ids: string[]) => {
    const value = editor.getEditorValue();
    if (!mdxSession.current) return '';
    const blocks = Object.fromEntries(
      ids.flatMap((id) => (value[id] ? [[id, value[id]]] : []))
    );
    return saveMdx(blocks, mdxSession.current, (subset) =>
      yooptaMarkdown.serialize(editor, subset)
    ).trim();
  };
  /**
   * Like Notion's "Turn into page": the blocks become a new child page and
   * a link to it takes their place. Nothing is removed until the page is saved.
   */
  const moveBlocksToPage = async (ids: string[]) => {
    const value = editor.getEditorValue();
    const blocks = ids
      .map((id) => value[id])
      .filter(Boolean)
      .sort((a, b) => a.meta.order - b.meta.order);
    if (!blocks.length) return;
    const markdown = blocksSource(blocks.map((block) => block.id));
    const firstLine =
      document
        .querySelector(`[data-yoopta-block-id="${blocks[0].id}"]`)
        ?.textContent?.trim()
        .split('\n')[0]
        ?.slice(0, 60) || '新頁面';
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/page',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frontmatter: {
              title: firstLine,
              workspaceId,
              ...(selectedPost ? { parentId: selectedPost.id } : {}),
            },
            markdown: `${markdown}\n`,
          }),
        }
      );
      const at = blocks[0].meta.order;
      // One step: the blocks go and the link takes their place.
      editor.batchOperations(() => {
        for (const block of [...blocks].reverse())
          editor.deleteBlock({ blockId: block.id, focus: false });
        editor.insertBlock('Paragraph', {
          at,
          focus: false,
          elements: editor.y('paragraph', {
            children: [
              editor.y.inline('link', {
                props: { url: `page:${post.id}` },
                children: [editor.y.text(post.frontmatter.title as string)],
              }),
            ],
          }),
        });
      });
      editor.setPath({ current: null, selected: null });
      await loadPosts();
      setStatus(`已移到新頁面「${post.frontmatter.title}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  /**
   * A new database page. From `/資料庫` it is a child of this page and a
   * link replaces the command; from ⌘K it opens at the workspace root.
   */
  const createDatabase = async (slashBlock: string | null) => {
    try {
      const { post } = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/database',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId,
            title: '未命名資料庫',
            ...(slashBlock && selectedPost
              ? { parentId: selectedPost.id }
              : {}),
          }),
        }
      );
      await loadPosts();
      if (slashBlock)
        insertAtSlash(
          slashBlock,
          editor.y.inline('link', {
            props: { url: `page:${post.id}` },
            children: [editor.y.text('未命名資料庫')],
          })
        );
      else await selectPost(post.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const createDatabaseRef = useRef(createDatabase);
  createDatabaseRef.current = createDatabase;
  const insertAtSlashRef = useRef(insertAtSlash);
  insertAtSlashRef.current = insertAtSlash;
  const insertFootnoteRef = useRef(insertFootnote);
  insertFootnoteRef.current = insertFootnote;

  /** The non-empty text selection inside one block, as a Slate range. */
  const selectedTextRange = () => {
    const anchor = window.getSelection()?.anchorNode;
    const blockId = (
      anchor instanceof Element ? anchor : anchor?.parentElement
    )?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset.yooptaBlockId;
    const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
    const range = slate?.selection;
    if (!blockId || !slate || !range || SlateRange.isCollapsed(range))
      return null;
    return { blockId, slate, range };
  };
  const openSelectionColors = (anchor: HTMLElement) => {
    if (editor.readOnly || conflict || modeRef.current !== 'visual') return;
    const selected = captureColorSelection(editor);
    if (!selected.ok) {
      setStatus(selected.reason);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    setSelectionColors({
      ...selected,
      document: editorDocumentRef.current,
      input: inputVersionRef.current,
      anchor: { left: rect.left, top: rect.top, bottom: rect.bottom },
    });
  };
  const toggleSelectionMark = (mark: Mark) => {
    const current = selectedTextRange();
    if (current) toggleMark(current.slate, current.range, mark);
  };

  /** The Library replaces the note area, like Notion's full-page Library. */
  const openLibrary = (how: 'push' | 'none' = 'push', tab?: 'chats') => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      how === 'push' &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟頁面庫？'
      )
    )
      return;
    switchWorkspace(workspaceId, { confirmed: true, history: 'none' });
    setView('library');
    setLibraryTab(tab);
    writeEntry({ workspaceId, path: '', view: 'library' }, how);
    setSidebarOpen(false);
  };
  const openLibraryRef = useRef(openLibrary);
  openLibraryRef.current = openLibrary;
  /** All tasks across notes, as a full-page view. */
  const openTasks = (how: 'push' | 'none' = 'push') => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      how === 'push' &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟待辦？'
      )
    )
      return;
    switchWorkspace(workspaceId, { confirmed: true, history: 'none' });
    setView('tasks');
    writeEntry({ workspaceId, path: '', view: 'tasks' }, how);
    setSidebarOpen(false);
  };
  const openTasksRef = useRef(openTasks);
  openTasksRef.current = openTasks;
  /** The workspace's trash as a full-page view. */
  const openTrash = (
    how: 'push' | 'none' = 'push',
    nextWorkspace = workspaceId
  ) => {
    if (savingRef.current || uploadingRef.current) {
      setError('正在儲存或上傳，請稍候再開啟垃圾桶。');
      return;
    }
    if (
      how === 'push' &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟垃圾桶？'
      )
    )
      return;
    switchWorkspace(nextWorkspace, { confirmed: true, history: 'none' });
    setView('trash');
    writeEntry({ workspaceId: nextWorkspace, path: '', view: 'trash' }, how);
    setSidebarOpen(false);
  };
  const openTrashRef = useRef(openTrash);
  openTrashRef.current = openTrash;
  /** The workspace's finance app (accounts, transactions, categories). */
  const openFinance = (
    how: 'push' | 'replace' | 'none' = 'push',
    tab?: FinanceTab
  ) => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      how === 'push' &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟理財？'
      )
    )
      return;
    const next = tab && FINANCE_TABS.includes(tab) ? tab : 'overview';
    const workspaceId = workspaceIdRef.current;
    switchWorkspace(workspaceId, { confirmed: true, history: 'none' });
    setView('finance');
    setFinanceTab(next);
    localStorage.setItem('finance-workspace', workspaceId);
    writeEntry({ workspaceId, path: '', view: 'finance', tab: next }, how);
    setSidebarOpen(false);
  };
  const openFinanceRef = useRef(openFinance);
  openFinanceRef.current = openFinance;
  /** Pages trashed together with `page` (its sub-pages at the time). */
  const trashedWith = (page: PostSummary) =>
    groupedTrashPages(allPosts, page).length;
  const restorePage = async (page: PostSummary): Promise<TrashActionResult> => {
    if (restoreBusyRef.current)
      return { ok: false, message: '正在還原，請稍候再檢查。' };
    restoreBusyRef.current = true;
    setRestoreBusy(true);
    setError('');
    try {
      const result = await requestTrash<RestoreResult & { post?: PostDetail }>(
        'restore',
        {
          id: page.id,
          path: page.path,
          revision: page.revision,
          workspaceId: page.workspaceId,
        },
        'restore-operation-v1'
      );
      const post = result.post;
      if (
        post &&
        page.path === currentRef.current.selectedPath &&
        page.id === draftPageRef.current
      ) {
        revisionRef.current = post.revision;
        loadForm(post);
      }
      let refreshError = '';
      try {
        await loadPosts();
      } catch (error) {
        refreshError = `；還原結果已回覆，但清單更新失敗：${errorText(error)}。請重新檢查，勿直接重送還原。`;
      }
      const message = result.message + refreshError;
      setStatus(message);
      return { ok: result.ok, message, restoreReport: result };
    } catch (err) {
      const message = errorText(err);
      setError(message);
      return { ok: false, message };
    } finally {
      restoreBusyRef.current = false;
      setRestoreBusy(false);
    }
  };
  const purgePage = async (
    page: PostSummary
  ): Promise<TrashActionResult | undefined> => {
    setError('');
    try {
      const review = await trashConfirmation.confirm({
        kind: 'purge',
        targets: [page],
        workspaceId: page.workspaceId,
        description: `永久刪除「${page.title || '未命名筆記'}」？`,
      });
      if (!review) return;
      const report = await requestTrash<EmptyTrashResult>(
        'purge',
        reviewedTrashTarget(review.groups[0])
      );
      setPurgeReport({ workspaceId: page.workspaceId, report });
      let refreshError = '';
      try {
        await loadPosts();
      } catch (error) {
        refreshError = `；清單更新失敗：${errorText(error)}`;
      }
      if (
        page.path === selectedPath &&
        report.results.some(
          (item) =>
            item.purgedIds.includes(page.id) || (item.id === page.id && item.ok)
        )
      )
        openTrash();
      const message = `${report.ok ? '已永久刪除' : '部分操作未完成，已永久刪除'} ${report.purged} 個頁面${refreshError}`;
      setStatus(message);
      return { ok: report.ok, message, report };
    } catch (err) {
      const message = errorText(err);
      setError(message);
      return { ok: false, message };
    }
  };
  const emptyTrash = async (
    count: number,
    targets: TrashTarget[],
    retry = false
  ): Promise<TrashActionResult | undefined> => {
    setError('');
    try {
      const reviewed = targets.map((target) => {
        if (!retry) return target;
        const current = allPosts.find(
          (page) => page.id === target.id && page.workspaceId === workspaceId
        );
        return current
          ? {
              id: current.id,
              path: current.path,
              revision: current.revision,
              title: current.title,
            }
          : target;
      });
      const review = await trashConfirmation.confirm({
        kind: 'purge',
        targets: reviewed,
        workspaceId,
        description: retry
          ? '重試指定的未完成項目（使用清單中的最新版本）？'
          : `永久刪除垃圾桶中的 ${count} 個頁面？`,
      });
      if (!review) return;
      const report = await requestTrash<EmptyTrashResult>('trash/empty', {
        workspaceId,
        targets: review.groups.map(reviewedTrashTarget),
      });
      let refreshError = '';
      try {
        await loadPosts();
      } catch (error) {
        refreshError = `；清單更新失敗：${errorText(error)}`;
      }
      const message = `${report.ok ? '已永久刪除' : '部分操作未完成，已永久刪除'} ${report.purged} 個頁面${refreshError}`;
      setStatus(message);
      return { ok: report.ok, message, report };
    } catch (err) {
      const message = errorText(err);
      setError(message);
      return { ok: false, message };
    }
  };
  /** A chat also replaces the note area, like Notion AI's full-page chat. */
  const openChat = (id: string, how: 'push' | 'none' = 'push') => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      how === 'push' &&
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟 AI 對話？'
      )
    )
      return;
    switchWorkspace(workspaceId, { confirmed: true, history: 'none' });
    setView('chat');
    setChatId(id);
    writeEntry({ workspaceId, path: '', view: 'chat', chat: id }, how);
    setSidebarOpen(false);
  };
  const openChatRef = useRef(openChat);
  openChatRef.current = openChat;
  const returnFromChat = (dock: boolean) => {
    if (
      aiReturn &&
      allPosts.some((post) => post.id === aiReturn.id && !post.deletedAt)
    ) {
      const id = chatId;
      void selectPost(aiReturn.path).then((opened) => {
        if (opened === false) return;
        setAiDrawerChatId(id);
        setAiOpen(dock);
        if (!dock) requestAnimationFrame(() => aiTriggerRef.current?.focus());
      });
      return;
    }
    openLibrary('push', 'chats');
  };
  /** Opens an empty chat; its file is written with the first message. */
  const newChat = async () => openChat(NEW_CHAT);
  const deleteChat = async (id: string) => {
    const title =
      chats.find((chat) => chat.id === id)?.title.trim() || '未命名對話';
    if (
      !window.confirm(
        `刪除對話「${title}」？檔案會移到 workspace/chats/.deleted/，需要時可以從那裡找回。`
      )
    )
      return;
    try {
      await fetchJson('/api/workspace/chat/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      await loadChats();
      if (view === 'chat' && chatId === id) openChat(NEW_CHAT);
      setStatus(`已刪除對話「${title}」`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  /** Opens (creating if needed) the daily note for `day` in this workspace. */
  const openDaily = async (day = dayString(new Date())) => {
    if (savingRef.current || uploadingRef.current) return;
    if (
      dirty &&
      !window.confirm(
        '尚有未儲存內容。草稿會保留在此裝置，之後開啟此頁可還原。確定開啟每日筆記？'
      )
    )
      return;
    try {
      const { post } = await fetchJson<{ post: PostSummary }>(
        '/api/workspace/daily',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspaceId, day }),
        }
      );
      await loadPosts();
      await selectPost(post.path, { confirmed: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const pageLinkRef = useRef<
    (id: string, peek: boolean, fragment: string) => void
  >(() => {});
  pageLinkRef.current = (id, peek, fragment) => {
    if (peek) {
      setPeekId(id);
      return;
    }
    const page = id
      ? allPosts.find((item) => item.id === id && !item.deletedAt)
      : selectedPost;
    if (!page) {
      setStatus('找不到這篇筆記，可能已刪除');
      return;
    }
    if (!fragment) {
      void selectPost(page.path);
      return;
    }
    // Heading slugs come from the page index, which slugs like the Blog.
    void fetch(`/api/workspace/index/page?id=${encodeURIComponent(page.id)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((facts) => {
        const heading = (facts?.headings ?? []).find(
          (item: HeadingTarget) => item.slug === fragment
        );
        if (page.path === selectedPath) {
          if (heading) revealInEditor(heading.text, true);
          else setStatus('找不到這個標題，可能已改名');
        } else
          void selectPost(
            page.path,
            heading ? { reveal: heading.text, revealHeading: true } : {}
          );
      })
      .catch(() => void selectPost(page.path));
  };
  useEffect(() => {
    const onLink = (event: Event) => {
      const { id, peek, fragment } = (
        event as CustomEvent<{ id: string; peek: boolean; fragment?: string }>
      ).detail;
      pageLinkRef.current(id, peek, fragment ?? '');
    };
    window.addEventListener(PAGE_LINK_EVENT, onLink);
    return () => window.removeEventListener(PAGE_LINK_EVENT, onLink);
  }, []);
  const pageOpen = Boolean(activeRef.current || selectedPath);
  const quickCommands: QuickCommand[] = [
    {
      id: 'new-page',
      label: '新增頁面',
      keywords: ['new', 'page', '筆記'],
      run: () => newPost(),
    },
    ...availableTemplates.map((template) => ({
      id: `template:${template.id}`,
      label: `從範本新增：${template.title || '未命名範本'}`,
      keywords: ['template', 'new', '範本', '新增', template.title],
      run: () => void newFromTemplate(template.id),
    })),
    {
      id: 'leetcode-import',
      label: '匯入 LeetCode 題目',
      keywords: ['leetcode', 'algorithm', 'problem', '刷題', '題目', '演算法'],
      run: () => setLeetCodeImportOpen(true),
    },
    {
      id: 'notion-import',
      label: '匯入 Notion 匯出 Zip',
      keywords: ['notion', 'import', 'zip', 'markdown', '匯入'],
      run: () => setNotionImportOpen(true),
    },
    {
      id: 'export-blueprint',
      label: '匯出工作區為藍圖',
      keywords: ['blueprint', 'export', 'template', '藍圖', '匯出', '範本'],
      run: () => setExportBlueprintOpen(true),
    },
    {
      id: 'today',
      label: '今天的每日筆記',
      keywords: ['daily', 'today', '日記'],
      shortcut: '⌘⇧D',
      run: () => void openDaily(),
    },
    {
      id: 'capture',
      label: '快速記錄到收件匣',
      keywords: ['inbox', 'capture', '收件匣'],
      shortcut: '⌥⌘N',
      run: () => setCaptureOpen(true),
    },
    // 理財 is a workspace feature pack (⋯ › 工作區設定… › 功能).
    ...(workspaceFeatureIds.includes('finance')
      ? [
          {
            id: 'finance-entry',
            label: '記一筆（理財）',
            keywords: [
              'finance',
              'money',
              'expense',
              '記帳',
              '支出',
              '收入',
              '花費',
            ],
            run: () => {
              openFinance('push', 'overview');
              setFinanceEntry((n) => n + 1);
            },
          },
          {
            id: 'finance',
            label: '開啟理財',
            keywords: ['finance', 'money', 'budget', '理財', '帳戶', '記帳'],
            run: () => openFinance(),
          },
        ]
      : []),
    {
      id: 'chat',
      label: '✦ AI 新對話',
      keywords: ['ai', 'chat', '對話', '新對話'],
      run: () => void newChat(),
    },
    {
      id: 'library',
      label: '開啟頁面庫',
      keywords: ['library', '全部'],
      run: () => openLibrary(),
    },
    {
      id: 'tasks',
      label: '開啟待辦',
      keywords: ['tasks', 'todo'],
      run: () => openTasks(),
    },
    {
      id: 'database',
      label: '新增資料庫',
      keywords: ['database', 'table', '表格'],
      run: () => void createDatabase(null),
    },
    ...(pageOpen
      ? [
          ...(mode === 'visual'
            ? [
                {
                  id: 'inline-ai',
                  label: '✦ AI：在此頁撰寫或改寫',
                  keywords: ['ai', 'inline', 'write', '寫作', '改寫', '問 AI'],
                  shortcut: '⌘J',
                  // After the palette closes, so focus can return to the note.
                  run: () =>
                    requestAnimationFrame(() =>
                      openInlineAiRef.current('shortcut')
                    ),
                },
              ]
            : []),
          {
            id: 'ai-panel',
            label: '✦ AI：開啟對話面板',
            keywords: ['ai', 'chat', 'panel', '對話', '面板'],
            run: () => setAiOpen(true),
          },
          {
            id: 'annotations',
            label: '個人批注',
            keywords: ['annotation', 'comment', '批注'],
            run: () => openInsights('annotations'),
          },
          {
            id: 'public-summary',
            label: '對外摘要（RSS／列表）',
            keywords: ['ai', 'summary', '摘要'],
            run: () => openInsights('summary'),
          },
          {
            id: 'find',
            label: '在此頁尋找',
            keywords: ['find', 'search', '取代'],
            shortcut: '⌘F',
            run: () => setFind({ query: '', replace: false }),
          },
          {
            id: 'mode',
            label: mode === 'visual' ? '切換到 MDX 原始碼' : '切換到視覺編輯',
            keywords: ['source', 'mdx', 'markdown', 'visual', '原始碼'],
            run: () =>
              mode === 'visual'
                ? setMode('markdown')
                : syncYooptaFromMarkdown(),
          },
          {
            id: 'width',
            label: form.fullWidth ? '取消全寬' : '全寬',
            keywords: ['width', 'full'],
            run: () => updateForm('fullWidth', !form.fullWidth),
          },
          {
            id: 'lock',
            label: form.locked ? '解除鎖定此頁' : '鎖定此頁',
            keywords: ['lock', 'readonly'],
            run: () => updateForm('locked', !form.locked),
          },
        ]
      : []),
    {
      id: 'theme',
      label: document.documentElement.classList.contains('dark')
        ? '切換到淺色'
        : '切換到深色',
      keywords: ['dark', 'light', 'theme', '外觀', '深色', '淺色'],
      run: () =>
        chooseTheme(
          document.documentElement.classList.contains('dark') ? 'light' : 'dark'
        ),
    },
    {
      id: 'shortcuts',
      label: '鍵盤快捷鍵',
      keywords: ['shortcut', 'keyboard', 'help', '說明'],
      shortcut: '⌘?',
      run: () => setShortcutsOpen(true),
    },
    {
      id: 'settings',
      label: '設定',
      keywords: ['settings', 'preferences', 'ai', '設定', '偏好設定'],
      run: () => setServerSettingsOpen(true),
    },
  ];
  const databaseHost = {
    version: allPosts,
    onOpenRow: (row: { path: string }) => void selectPost(row.path),
    coverUrl: (cover: string, path: string) => noteImageUrl(cover, path),
    databases: allPosts
      .filter((page) => page.frontmatter?.database && !page.deletedAt)
      .map((page) => ({
        id: page.id,
        title: page.title,
        workspaceId: page.workspaceId,
      })),
    templates: availableTemplates.map((page) => ({
      id: page.id,
      title: page.title,
    })),
  };
  const openDailyRef = useRef(openDaily);
  openDailyRef.current = openDaily;
  const openPageById = (id: string) => {
    const page = allPosts.find((item) => item.id === id && !item.deletedAt);
    if (page) void selectPost(page.path);
    else setStatus('找不到這篇筆記，可能已刪除');
  };
  /** Library bulk actions: one revision-checked write per page, as in the editor. */
  const eachPage = async (
    pages: PostSummary[],
    write: (page: PostSummary) => Promise<unknown>
  ) => {
    const failed: string[] = [];
    for (const page of pages)
      try {
        await write(page);
      } catch {
        failed.push(page.title);
      }
    await loadPosts();
    if (failed.length)
      throw new Error(`以下頁面未完成（可能剛被修改）：${failed.join('、')}`);
  };
  const postJson = (route: string, body: unknown) =>
    fetchJson<{ post: PostDetail }>(`/api/workspace/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const executeTrash = async (
    targets: (TrashTarget & { workspaceId: string })[],
    previous: TrashMoveItem[] = []
  ) => {
    if (trashBusyRef.current) return false;
    trashBusyRef.current = true;
    setTrashBusy(true);
    const items = new Map(previous.map((item) => [item.id, item]));
    let processed = 0;
    const publishResults = () =>
      setTrashNotice({
        message:
          processed < targets.length
            ? `正在處理 ${processed} / ${targets.length} 個群組…`
            : [...items.values()].every((item) => item.ok)
              ? `已將 ${new Set([...items.values()].flatMap((item) => item.localIds)).size} 個頁面移到垃圾桶`
              : '部分操作未完成，請查看逐項結果',
        workspaces: [
          ...new Set([...items.values()].map((item) => item.workspaceId)),
        ],
        items: [...items.values()],
      });
    try {
      for (const target of targets) {
        try {
          const result = await requestTrash<TrashMoveResult>('trash', target);
          items.set(target.id, {
            ...target,
            revision: result.post.revision,
            path: result.post.path,
            ok: result.ok,
            localComplete: result.localComplete,
            localIds: result.localIds,
            publicationWithdrawal: result.publicationWithdrawal,
            message:
              result.localError?.message ??
              result.publicationWithdrawal.failed
                .map((item) => item.message)
                .join('；'),
          });
        } catch (error) {
          items.set(target.id, {
            ...target,
            ok: false,
            localComplete: false,
            localIds: [],
            message: errorText(error),
          });
        }
        processed++;
        publishResults();
      }
      try {
        await loadPosts();
      } catch (error) {
        setError(`操作結果已保留，清單更新失敗：${errorText(error)}`);
      }
      return [...items.values()].every((item) => item.ok);
    } finally {
      trashBusyRef.current = false;
      setTrashBusy(false);
    }
  };
  const retryTrash = async (items: TrashMoveItem[]) => {
    const targets = items.map(
      (item) =>
        allPosts.find(
          (page) => page.id === item.id && page.workspaceId === item.workspaceId
        ) ?? item
    );
    const liveTargets = allPosts.filter((page) =>
      targets.some((target) => target.id === page.id)
    );
    const affectsCurrent =
      targets.some((page) => page.path === selectedPath) ||
      planPageTrash(allPosts, liveTargets).affected.some(
        (page) => page.path === selectedPath
      );
    if (
      affectsCurrent &&
      (dirty || savingRef.current || uploadingRef.current)
    ) {
      setError('請等目前頁面儲存完成，再重試。');
      return;
    }
    try {
      const review = await trashConfirmation.confirm({
        kind: 'move',
        targets,
        description: `重試 ${targets.length} 個未完成群組？使用目前清單版本，已完成項目不會重做。`,
      });
      if (
        review?.groups.some((group) =>
          group.pages.some((page) => page.path === selectedPath)
        ) &&
        (dirty || savingRef.current || uploadingRef.current)
      )
        throw new Error('請等目前頁面儲存完成，再移到垃圾桶。');
      if (review)
        await executeTrash(
          review.groups.map(reviewedTrashTarget),
          trashNotice?.items
        );
    } catch (error) {
      setError(errorText(error));
    }
  };
  const trashSelectedPages = async (pages: PostSummary[]) => {
    if (trashBusyRef.current) return false;
    const plan = planPageTrash(allPosts, pages);
    if (!plan.roots.length) return false;
    const includesCurrent = plan.affected.some(
      (page) => page.path === selectedPath
    );
    if (includesCurrent && (dirty || savingRef.current || uploadingRef.current))
      throw new Error('請等目前頁面儲存完成，再移到垃圾桶。');
    const below = plan.affected.length - plan.roots.length;
    const question =
      plan.roots.length === 1
        ? below
          ? `將「${plan.roots[0].title}」和底下 ${below} 個子頁面移到垃圾桶？之後可從垃圾桶一起還原。`
          : `將「${plan.roots[0].title}」移到垃圾桶？之後可從垃圾桶還原。`
        : `將 ${plan.roots.length} 個頁面${below ? `及 ${below} 個子頁面` : ''}（共 ${plan.affected.length} 頁）移到垃圾桶？之後可從垃圾桶還原。`;
    const review = await trashConfirmation.confirm({
      kind: 'move',
      targets: plan.roots,
      description: question,
    });
    if (!review) return false;
    const reviewedIncludesCurrent = review.groups.some((group) =>
      group.pages.some((page) => page.path === selectedPath)
    );
    if (
      reviewedIncludesCurrent &&
      (dirty || savingRef.current || uploadingRef.current)
    )
      throw new Error('請等目前頁面儲存完成，再移到垃圾桶。');
    pageSettingsRef.current?.hidePopover();
    setError('');
    setTrashNotice(undefined);
    const ok = await executeTrash(review.groups.map(reviewedTrashTarget));
    if (reviewedIncludesCurrent)
      switchWorkspace(workspaceId, { confirmed: true });
    return ok;
  };
  const libraryActions = {
    onFavorite: (pages: PostSummary[], favorite: boolean) =>
      eachPage(pages, (page) =>
        postJson('page', {
          path: page.path,
          revision: page.revision,
          frontmatter: { favorite: favorite || null },
        })
      ),
    onIcon: (pages: PostSummary[], icon: string) =>
      eachPage(pages, (page) =>
        postJson('page', {
          path: page.path,
          revision: page.revision,
          frontmatter: { icon: icon || null },
        })
      ),
    onMove: (pages: PostSummary[], target: string) =>
      eachPage(
        pages.filter((page) => page.workspaceId !== target),
        (page) =>
          postJson('transfer', {
            path: page.path,
            revision: page.revision,
            workspaceId: target,
          })
      ),
    onTrash: trashSelectedPages,
  };
  const pageByPath = (path: string) =>
    allPosts.find((post) => post.path === path);
  const downloadNotesExport = (
    pageId?: string,
    format: 'zip' | 'mdx' = 'zip'
  ) => {
    if (dirty || saving || conflict) {
      setError('請先儲存目前編輯的內容，再匯出筆記。');
      return;
    }
    const query = new URLSearchParams({ workspace: workspaceId, format });
    if (pageId) query.set('page', pageId);
    const link = document.createElement('a');
    link.href = `/api/workspace/export?${query}`;
    document.body.append(link);
    link.click();
    link.remove();
    setStatus('已開始下載筆記匯出檔');
  };
  // Rename selects the title once the renamed page is rendered: selecting in
  // the next frame could still hit the previous page's title, and the new
  // value then collapses the selection, so typing would append to the title.
  const renameSelectPathRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (renameSelectPathRef.current !== selectedPath) return;
    renameSelectPathRef.current = null;
    titleRef.current?.focus();
    titleRef.current?.select();
  }, [selectedPath]);
  const pageActions = {
    onNewChild: (path: string) => {
      const parent = pageByPath(path);
      if (parent)
        newPost({ parentId: parent.id, workspaceId: parent.workspaceId });
    },
    onRename: async (path: string) => {
      if (savingRef.current || uploadingRef.current)
        throw new Error('請等目前儲存或上傳完成，再重新命名。');
      if (path !== selectedPath) {
        renameSelectPathRef.current = path;
        if (!(await selectPost(path))) renameSelectPathRef.current = null;
        return;
      }
      requestAnimationFrame(() => {
        titleRef.current?.focus();
        titleRef.current?.select();
      });
    },
    onDuplicate: async (path: string) => {
      if (savingRef.current) return;
      const { post } = await fetchJson<{ post: PostDetail }>(
        `/api/workspace/page?path=${encodeURIComponent(path)}`
      );
      // A copy is a new private note: new id, no trash or publication state.
      const {
        id: _id,
        deletedAt: _deleted,
        published: _published,
        ...frontmatter
      } = post.frontmatter;
      const title = `${String(frontmatter.title || '未命名筆記')} 的副本`;
      const copy = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/page',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: workspaceDirectories ? undefined : `note-${uniqueId()}.mdx`,
            frontmatter: { ...frontmatter, title },
            markdown: post.markdown,
          }),
        }
      );
      await loadPosts();
      await selectPost(copy.post.path);
      setStatus(`已建立「${title}」`);
    },
    onTrash: async (path: string) => {
      const page = pageByPath(path);
      if (page) await trashSelectedPages([page]);
    },
  };

  /** Notion's "+": a new paragraph below with the slash menu already open. */
  const addBlockBelow = (blockId: string) => {
    const block = editor.getEditorValue()[blockId];
    if (!block) return;
    // Focus here rather than via insertBlock, whose delayed focus would move
    // the caret back to the start after the "/" is typed.
    const id = editor.insertBlock('Paragraph', {
      at: block.meta.order + 1,
      focus: false,
    });
    requestAnimationFrame(() => {
      const slate = editor.blockEditorsMap[id];
      const element = document.querySelector<HTMLElement>(
        `[data-yoopta-block-id="${CSS.escape(id)}"]`
      );
      if (!slate || !element) return;
      try {
        // Slash commands act on Yoopta's current block; point it at the new one.
        editor.setPath({ current: block.meta.order + 1 });
        ReactEditor.focus(slate as ReactEditor);
        SlateTransforms.select(slate, SlateEditor.end(slate, []));
        SlateTransforms.insertText(slate, '/');
        SlateTransforms.select(slate, SlateEditor.end(slate, []));
      } catch {
        return;
      }
      openYooptaSlash(element);
    });
  };

  /** Asks for a title where `/子頁面` was chosen. */
  const startSubPage = (blockId: string | null) => {
    const caret = blockId ? caretLeaf(blockId) : null;
    const slash = caret ? caret.before.lastIndexOf('/') : -1;
    const position = { x: yooptaSlash.x, y: yooptaSlash.y };
    closeYooptaSlash();
    if (!blockId || !caret || slash < 0) return;
    if (!selectedPost || selectedPost.deletedAt) {
      setError('請先讓這一頁完成儲存，再建立子頁面。');
      return;
    }
    setSubPage({
      blockId,
      path: caret.path,
      start: slash,
      end: caret.offset,
      ...position,
      title: '',
      busy: false,
    });
  };
  const startSubPageRef = useRef(startSubPage);
  startSubPageRef.current = startSubPage;
  /** Puts the caret back into a block after a popover took focus. */
  const refocusBlock = (blockId: string) => {
    const slate = editor.blockEditorsMap[blockId];
    if (!slate) return;
    try {
      ReactEditor.focus(slate as ReactEditor);
    } catch {
      /* The block was removed meanwhile. */
    }
  };
  const cancelSubPage = () => {
    const request = subPage;
    setSubPage(null);
    if (request) refocusBlock(request.blockId);
  };
  /** Creates the child page file, then replaces `/query` with a link to it. */
  const createSubPage = async () => {
    const request = subPage;
    const parent = selectedPost;
    if (!request || request.busy || !parent) return;
    setSubPage({ ...request, busy: true });
    const title = request.title.trim() || '未命名頁面';
    const order =
      allPosts
        .filter((post) => post.parentId === parent.id)
        .reduce((max, post) => Math.max(max, post.order ?? 0), 0) + 1;
    try {
      const payload = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/page',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: workspaceDirectories ? undefined : `note-${uniqueId()}.mdx`,
            frontmatter: buildFrontmatter({
              ...EMPTY_FORM,
              workspaceId: parent.workspaceId,
              title,
              parentId: parent.id,
              order,
            }),
            markdown: '',
          }),
        }
      );
      const slate = editor.blockEditorsMap[request.blockId];
      const range = {
        anchor: { path: request.path, offset: request.start },
        focus: { path: request.path, offset: request.end },
      };
      let linked = false;
      try {
        if (slate && SlateEditor.string(slate, range).startsWith('/')) {
          SlateEditor.withoutNormalizing(slate, () => {
            SlateTransforms.select(slate, range);
            SlateTransforms.delete(slate);
            SlateTransforms.insertNodes(slate, [
              editor.y.inline('link', {
                props: { url: `page:${payload.post.id}`, nodeType: 'inline' },
                children: [editor.y.text(title.replace(/[[\]]/g, ''))],
              }),
              { text: ' ' },
            ]);
          });
          linked = true;
        }
      } catch {
        /* The text moved meanwhile; the page still exists in the tree. */
      }
      setSubPage(null);
      refocusBlock(request.blockId);
      await loadPosts();
      setStatus(
        linked
          ? `已建立子頁面「${title}」`
          : `已建立子頁面「${title}」，請手動插入連結`
      );
    } catch (err) {
      setSubPage({ ...request, busy: false });
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Turns Markdown typed into a paragraph into the formatting it means. */
  const applyMarkdownShortcut = (blockId: string) => {
    if (ime.current.active || ime.current.settling) return;
    const block = editor.getEditorValue()[blockId];
    const slate = editor.blockEditorsMap[blockId];
    if (!block || !slate) return;
    if (block.type === 'Paragraph') {
      const kind = blockShortcut(SlateNode.string(slate));
      if (kind === 'Divider') {
        editor.toggleBlock('Divider', {
          at: block.meta.order,
          scope: 'block',
          preserveContent: false,
          focus: false,
        });
        editor.insertBlock('Paragraph', {
          at: block.meta.order + 1,
          focus: true,
        });
        return;
      }
      if (kind === 'Code') {
        editor.toggleBlock('Code', {
          at: block.meta.order,
          scope: 'block',
          preserveContent: false,
          focus: true,
          elements: editor.y('code', {
            props: { nodeType: 'void', kind: 'code', source: '```text\n\n```' },
          }),
        });
        return;
      }
    }
    const caret = caretLeaf(blockId);
    const hit = caret && inlineShortcut(caret.before);
    if (!caret || !hit) return;
    const { path, offset } = caret;
    const at = (from: number, to: number) => ({
      anchor: { path, offset: from },
      focus: { path, offset: to },
    });
    const contentEnd = offset - hit.marker;
    SlateEditor.withoutNormalizing(slate, () => {
      SlateTransforms.delete(slate, { at: at(contentEnd, offset) });
      SlateTransforms.delete(slate, {
        at: at(hit.start, hit.start + hit.marker),
      });
      const formatted = at(hit.start, hit.start + hit.content.length);
      const after = SlateEditor.rangeRef(slate, formatted);
      SlateTransforms.setNodes(slate, { [hit.mark]: true } as never, {
        at: formatted,
        match: SlateText.isText,
        split: true,
      });
      const range = after.unref();
      if (range) SlateTransforms.select(slate, SlateRange.end(range));
    });
    // Typing continues without the mark, as in Notion.
    SlateEditor.removeMark(slate, hit.mark);
  };

  const handleYooptaKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Note IME keys in the text, so only a composition they drove waits
    // for a confirming Enter after it ends.
    const keyTarget = event.target instanceof Element ? event.target : null;
    if (
      keyTarget?.closest('.yoopta-slate') &&
      !keyTarget.closest('input,textarea,select,.cm-editor')
    ) {
      ime.current.press(event.nativeEvent);
      syncPathToCaret(editor, caretElement());
    }
    // Keep native IME defaults, but do not let application or Yoopta handlers
    // interpret candidate keys as editing commands (including Safari's 229).
    if (ime.current.blocks(event.nativeEvent)) {
      if (ime.current.trailingEnter(event.nativeEvent)) event.preventDefault();
      event.stopPropagation();
      return;
    }
    // Inputs inside blocks (e.g. a linked database's cells) keep their keys.
    if (
      event.target instanceof Element &&
      (event.target.closest('.cms-card-options-panel') ||
        (event.target.closest('.cms-component-block') &&
          event.target.closest('input, textarea, select, form')))
    )
      return;
    if (handleColumnKeys(event, editor)) return;
    if (handleContainerKeys(event, editor)) return;
    if (handleEditorDelete(event, editor)) return;
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.nativeEvent.isComposing &&
      !yooptaSlash.open
    ) {
      leaveLinkEnd(editor);
      followNewLine(editor);
    }
    if (event.key === 'Escape' && editor.path.selected?.length) {
      event.preventDefault();
      event.stopPropagation();
      clearEditorBlockSelection(editor);
      return;
    }
    const target =
      event.target instanceof HTMLElement ? event.target : undefined;
    if (
      !target?.closest('.yoopta-editor') ||
      target.closest('input, textarea, select, [contenteditable="false"]')
    )
      return;

    if (
      event.key === 'Tab' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !yooptaSlash.open
    ) {
      const blockId = target.closest<HTMLElement>('[data-yoopta-block-id]')
        ?.dataset.yooptaBlockId;
      const block = blockId ? editor.getEditorValue()[blockId] : undefined;
      if (
        block &&
        ['BulletedList', 'NumberedList', 'TodoList'].includes(block.type)
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) editor.decreaseBlockDepth({ blockId: block.id });
        else editor.increaseBlockDepth({ blockId: block.id });
        return;
      }
    }

    if (pageLinkMenu && !event.nativeEvent.isComposing) {
      const count = linkChoices.length;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (count)
          setLinkMenu({
            ...pageLinkMenu,
            selected:
              (pageLinkMenu.selected +
                (event.key === 'ArrowDown' ? 1 : -1) +
                count) %
              count,
          });
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        const choice = linkChoices[pageLinkMenu.selected];
        if (choice) {
          event.preventDefault();
          event.stopPropagation();
          chooseLink(choice);
          return;
        }
        // Nothing to choose: the key keeps its usual meaning.
        setLinkMenu(null);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismissedLink.current = `${pageLinkMenu.blockId}:${pageLinkMenu.path.join()}:${pageLinkMenu.start}`;
        setLinkMenu(null);
        return;
      }
      requestAnimationFrame(() => syncPageLinkMenu(false));
    }

    const keyBlockId = target.closest<HTMLElement>('[data-yoopta-block-id]')
      ?.dataset.yooptaBlockId;
    // Space at the start of an empty line opens inline AI, as in Notion.
    if (
      event.key === ' ' &&
      keyBlockId &&
      spaceTrigger &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.shiftKey &&
      !pageLinkMenu &&
      !yooptaSlash.open &&
      !inlineAi
    ) {
      const block = editor.getEditorValue()[keyBlockId];
      const slate = editor.blockEditorsMap[keyBlockId];
      if (block && slate && isEmptyParagraph(block.type, slate.children)) {
        if (inlineSpaceDismissed.current === keyBlockId)
          inlineSpaceDismissed.current = null;
        else if (openInlineAi('space', { blockId: keyBlockId })) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }
    }
    if (
      keyBlockId &&
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ((!event.shiftKey && event.key.toLowerCase() === 'd') ||
        (event.shiftKey &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')))
    ) {
      const block = editor.getEditorValue()[keyBlockId];
      if (block) {
        event.preventDefault();
        event.stopPropagation();
        if (event.key.toLowerCase() === 'd')
          editor.duplicateBlock({ blockId: keyBlockId, focus: true });
        else {
          const count = Object.keys(editor.getEditorValue()).length;
          const to = block.meta.order + (event.key === 'ArrowUp' ? -1 : 1);
          if (to >= 0 && to < count) {
            editor.moveBlock(keyBlockId, to);
            requestAnimationFrame(() =>
              editor.focusBlock(keyBlockId, { waitExecution: false })
            );
          }
        }
        return;
      }
    }
    if (
      keyBlockId &&
      !pageLinkMenu &&
      !yooptaSlash.open &&
      !event.metaKey &&
      !event.ctrlKey &&
      ['*', '`', '~', '-'].includes(event.key)
    )
      requestAnimationFrame(() => applyMarkdownShortcut(keyBlockId));

    // Editor changes arrive batched, so catch the second bracket per keystroke.
    if (
      !pageLinkMenu &&
      (['[', '【', '@', '＠', ':'].includes(event.key) ||
        // An emoji name opens the picker as it is typed.
        /^[\p{L}\p{N}_+-]$/u.test(event.key)) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      bracketTypedAt.current = Date.now();
      requestAnimationFrame(() => syncPageLinkMenu(true));
    }

    if (yooptaSlash.open) {
      // Keys that confirm an IME candidate belong to the IME, not the menu.
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setYooptaSlash((current) => ({
          ...current,
          selected:
            filteredYooptaSlashItems.length > 0
              ? (current.selected + 1) % filteredYooptaSlashItems.length
              : 0,
        }));
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setYooptaSlash((current) => ({
          ...current,
          selected:
            filteredYooptaSlashItems.length > 0
              ? (current.selected - 1 + filteredYooptaSlashItems.length) %
                filteredYooptaSlashItems.length
              : 0,
        }));
        return;
      }

      if (event.key === 'Enter') {
        // The last keystroke may not have reached the menu yet: filter by the
        // text as it is now, keeping the highlighted item when nothing changed.
        // Read the editor's model, as Tab does: the page's text can lag a
        // render behind it, and Enter would then pick from the full list.
        const slate = slashBlockRef.current
          ? editor.blockEditorsMap[slashBlockRef.current]
          : undefined;
        const text = slate ? SlateNode.string(slate) : '';
        const live =
          text.lastIndexOf('/') >= 0
            ? text.slice(text.lastIndexOf('/') + 1).trimStart()
            : yooptaSlash.search;
        const item =
          live === yooptaSlash.search
            ? filteredYooptaSlashItems[yooptaSlash.selected]
            : slashItemsFor(live, availableSlashItems)[0];
        if (item) {
          event.preventDefault();
          // Lists would otherwise also start a new item on this Enter.
          event.stopPropagation();
          applyYooptaSlashItem(item);
        }
        return;
      }

      if (event.key === 'Tab' && !event.shiftKey) {
        // Tab completes the typed name, as in a shell: /lin → /link.
        // It never indents or leaves the note while the menu is open.
        event.preventDefault();
        event.stopPropagation();
        const slate = slashBlockRef.current
          ? editor.blockEditorsMap[slashBlockRef.current]
          : undefined;
        const text = slate ? SlateNode.string(slate) : '';
        const slash = text.lastIndexOf('/');
        if (!slate || slash < 0 || !slate.selection) return;
        const live = text.slice(slash + 1);
        const items =
          live === yooptaSlash.search
            ? filteredYooptaSlashItems
            : slashItemsFor(live, availableSlashItems);
        const highlighted =
          items[live === yooptaSlash.search ? yooptaSlash.selected : 0];
        // A complete /tag opens its picker; partial names still complete.
        if (
          highlighted?.id === 'PageTags' &&
          /^(tag|tags|標籤)$/i.test(live.trim())
        ) {
          applyYooptaSlashItem(highlighted);
          return;
        }
        const completion = slashCompletion(
          live,
          live === yooptaSlash.search
            ? filteredYooptaSlashItems
            : slashItemsFor(live, availableSlashItems),
          live === yooptaSlash.search ? yooptaSlash.selected : 0
        );
        if (!completion) return;
        SlateTransforms.insertText(
          slate,
          completion.text.slice(live.trim().length)
        );
        const search = completion.text;
        const selected = Math.max(
          0,
          slashItemsFor(search, availableSlashItems).findIndex(
            (item) => item.id === completion.item.id
          )
        );
        setYooptaSlash((current) => ({ ...current, search, selected }));
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        closeYooptaSlash();
        return;
      }

      requestAnimationFrame(() => syncYooptaSlashSearch());
      return;
    }

    if (
      event.key === '/' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      slashOpensAfter(textBeforeCaret())
    ) {
      openYooptaSlash(target);
    }
  };

  /**
   * The block's text before the caret, for whether "/" opens the menu.
   * Read from the editor's model, which already has the new line right
   * after Enter; the page's own caret can lag a frame behind.
   */
  const textBeforeCaret = () => {
    const order = editor.path.current;
    const block =
      typeof order === 'number'
        ? Object.values(editor.getEditorValue()).find(
            (item) => item.meta.order === order
          )
        : undefined;
    const slate = block ? editor.blockEditorsMap[block.id] : undefined;
    if (slate?.selection)
      try {
        return SlateEditor.string(slate, {
          anchor: SlateEditor.start(slate, []),
          focus: slate.selection.anchor,
        });
      } catch {
        /* Fall back to the page's caret below. */
      }
    const selection = window.getSelection();
    if (!selection?.rangeCount) return '';
    const caret = selection.getRangeAt(0);
    const node = caret.startContainer;
    const element =
      node.nodeType === 1 ? (node as Element) : node.parentElement;
    const host = element?.closest('[data-yoopta-block-id]');
    if (!host) return '';
    const before = document.createRange();
    before.setStart(host, 0);
    before.setEnd(caret.startContainer, caret.startOffset);
    // Slate's zero-width placeholders are not text.
    return before.toString().replace(/[\u200b\ufeff]/g, '');
  };

  const onEditorChange = (value: YooptaContentValue) => {
    if (mode !== 'visual' || syncingEditor.current || !mdxSession.current)
      return;
    setExcerptBoundaryPresent(hasExcerptBoundaryBlock(value));
    syncPageLinkMenu(true);
    try {
      const next = saveMdx(
        value,
        mdxSession.current,
        (blocks) => yooptaMarkdown.serialize(editor, blocks),
        false
      );
      if (next !== currentRef.current.markdown || visualInvalid.current)
        updateMarkdown(next);
      setStatus('編輯中');
    } catch (err) {
      visualInvalid.current = true;
      setSyntaxError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleShellKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (ime.current.blocks(event.nativeEvent)) return;
    if (
      !event.defaultPrevented &&
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 's'
    ) {
      event.preventDefault();
      savePost();
    }
  };

  const uploadImage = async (file: File): Promise<UploadedImage> => {
    if (!isServingOffline())
      try {
        const data = await fileToBase64(file);
        const payload = await fetchJson<{ image: UploadedImage }>(
          '/api/workspace/upload',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              postPath: selectedPath,
              slug: form.slug,
              title: form.title,
              workspaceId: form.workspaceId,
              fileName: file.name,
              mimeType: imageFileMime(file) ?? file.type,
              data,
            }),
          }
        );
        return payload.image;
      } catch (error) {
        // The server answered: its error stands. Unreachable: keep it on this device.
        if (error instanceof HttpError || !selectedPost?.id) throw error;
      }
    // A note created offline gets its id when it first reaches the server.
    if (!selectedPost?.id)
      throw new Error('這篇新筆記連線儲存後，才能在離線時加入照片');
    return queuePhoto(file, selectedPost.id, form.workspaceId);
  };

  /** Any attachment, sent as raw bytes, into this page's folder. */
  const uploadFile = async (file: File) => {
    // Same limit as the server; checked first so large files fail fast.
    if (file.size > 50 * 1024 * 1024)
      throw new Error(`「${file.name}」超過 50 MB 上限`);
    const query = new URLSearchParams({
      postPath: selectedPath,
      title: form.title,
      workspaceId: form.workspaceId,
      name: file.name,
    });
    const payload = await fetchJson<{ file: UploadedFile }>(
      `/api/workspace/upload/file?${query}`,
      { method: 'POST', body: file }
    );
    return payload.file;
  };
  /** Dropped or pasted files that are not images become File/Pdf/Audio blocks. */
  const handleAttachmentFiles = async (files: File[], at: number) => {
    if (!files.length || !activeRef.current || selectedPost?.deletedAt) return;
    if (mode !== 'visual') {
      setError('請在視覺模式中拖放檔案');
      return;
    }
    setError('');
    setStatus(`正在上傳 ${files.length} 個檔案…`);
    try {
      const uploaded: UploadedFile[] = [];
      for (const file of files) uploaded.push(await uploadFile(file));
      editor.batchOperations(() => {
        for (const [index, file] of uploaded.entries()) {
          const spec = componentByName(
            file.kind === 'pdf'
              ? 'Pdf'
              : file.kind === 'audio'
                ? 'Audio'
                : 'File'
          );
          if (!spec) continue;
          const block = Object.values(
            loadMdx(
              writeComponent(
                spec,
                spec.name === 'File'
                  ? { src: file.url, name: file.name, size: String(file.size) }
                  : { src: file.url }
              )
            ).value
          )[0];
          editor.insertBlock(block.type, {
            at: at + index,
            elements: block.value[0] as any,
          });
        }
      });
      setStatus('檔案已插入，正在儲存…');
    } catch (err) {
      setError(errorText(err));
      setStatus('檔案上傳失敗');
    }
  };

  const replaceImageFile = async (file: File) => {
    if (uploadingRef.current) throw new Error('請等待目前圖片上傳完成');
    uploadingRef.current = true;
    setUploadingImages(1);
    try {
      return await uploadImage(file);
    } finally {
      uploadingRef.current = false;
      setUploadingImages(0);
    }
  };
  /** `replace`: an empty image block the new images take the place of. */
  const handleImageFiles = async (files: File[], replace?: string) => {
    const images = files.filter(isImageFile);
    if (
      !images.length ||
      uploadingRef.current ||
      !activeRef.current ||
      selectedPost?.deletedAt
    )
      return;
    const visual = mode === 'visual';
    const at =
      imageInsertAtRef.current ??
      (typeof editor.path.current === 'number'
        ? editor.path.current + 1
        : Object.keys(editor.getEditorValue()).length);
    imageInsertAtRef.current = undefined;
    uploadingRef.current = true;
    setError('');
    setUploadingImages(images.length);
    setStatus(`正在上傳 ${images.length} 張圖片…`);
    try {
      const uploaded: UploadedImage[] = [];
      for (const file of images) uploaded.push(await uploadImage(file));
      const carousel = uploaded.length > 1 && !selectedPath.endsWith('.md');
      if (visual && carousel)
        // Several images at once become one carousel, not a long column.
        editor.insertBlock('ImageCarousel', {
          at,
          focus: false,
          blockData: {
            value: [
              {
                id: uniqueId(),
                type: 'image-carousel',
                // Two images read best next to each other; more become a carousel.
                props: {
                  variant: uploaded.length === 2 ? 'side-by-side' : 'basic',
                },
                children: uploaded.map((image) => ({
                  id: uniqueId(),
                  type: 'image',
                  children: [{ text: '' }],
                  props: {
                    ...imageProps(image.url, getImageAlt(image.fileName)),
                    nodeType: 'void',
                  },
                })),
              },
            ],
          },
        });
      else if (visual) {
        editor.batchOperations(() => {
          for (const [index, image] of uploaded.entries())
            editor.insertBlock('Image', {
              at: at + index,
              blockData: {
                value: [
                  {
                    id: uniqueId(),
                    type: 'image',
                    children: [{ text: '' }],
                    props: {
                      ...imageProps(image.url, getImageAlt(image.fileName)),
                      nodeType: 'void',
                    },
                  },
                ],
              },
            });
        });
      } else {
        setMarkdownView((current) =>
          current === 'preview' ? 'split' : current
        );
        insertImagesMarkdown(uploaded);
      }
      if (visual && replace && editor.getEditorValue()[replace])
        editor.deleteBlock({ blockId: replace, focus: false });
      setRecentUploads((current) => [...uploaded, ...current].slice(0, 4));
      setStatus('圖片已插入，正在儲存…');
    } catch (err) {
      setError(errorText(err));
      setStatus('圖片上傳失敗');
    } finally {
      uploadingRef.current = false;
      setUploadingImages(0);
      setDraggingImage(false);
    }
  };

  const getImageFiles = (files: FileList | null) =>
    Array.from(files ?? []).filter(isImageFile);

  const handleEditorDragOver = (event: DragEvent<HTMLElement>) => {
    if (
      !event.dataTransfer.types.includes('Files') &&
      getImageFiles(event.dataTransfer.files).length === 0
    )
      return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDraggingImage(true);
  };

  const handleEditorDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDraggingImage(false);
    }
  };

  const handleEditorDrop = (event: DragEvent<HTMLElement>) => {
    const images = getImageFiles(event.dataTransfer.files);
    const others = Array.from(event.dataTransfer.files).filter(
      (file) => !isImageFile(file)
    );
    if (!images.length && !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!images.length && !others.length) return;
    if (mode === 'visual') {
      const target =
        event.target instanceof Element
          ? event.target.closest('[data-yoopta-block-id]')
          : null;
      const blockId = target?.getAttribute('data-yoopta-block-id');
      const block = blockId ? editor.getEditorValue()[blockId] : null;
      imageInsertAtRef.current = block
        ? block.meta.order + 1
        : Object.keys(editor.getEditorValue()).length;
    }
    const at =
      imageInsertAtRef.current ?? Object.keys(editor.getEditorValue()).length;
    void (async () => {
      if (images.length) {
        setDraggingImage(false);
        await handleImageFiles(images);
      }
      await handleAttachmentFiles(others, at + images.length);
      setDraggingImage(false);
    })();
  };

  /** Pasted Markdown becomes real blocks or formatting, as in Notion. */
  const pasteMarkdown = (event: ClipboardEvent<HTMLElement>) => {
    if (mode !== 'visual' || !mdxSession.current) return false;
    const target = event.target instanceof Element ? event.target : null;
    if (
      !target?.closest('.yoopta-editor') ||
      target.closest(
        'input, textarea, select, .cms-code-block, [data-knowledge="source"]'
      )
    )
      return false;
    const text = event.clipboardData.getData('text/plain');
    const kind = pasteKind(text, event.clipboardData.getData('text/html'));
    if (!kind) return false;
    const source =
      kind === 'blocks'
        ? keepLineBreaks(normalizePasted(text))
        : normalizePasted(text);
    let parsed: YooptaContentValue;
    try {
      parsed = loadMdx(source).value;
    } catch {
      try {
        // Text that is not valid MDX (e.g. a stray "<" or "{") reads as Markdown.
        parsed = loadMdx(source, 'md').value;
      } catch {
        return false;
      }
    }
    const blocks = Object.values(parsed).sort(
      (a, b) => a.meta.order - b.meta.order
    );
    if (!blocks.length) return false;
    const blockId = target.closest<HTMLElement>('[data-yoopta-block-id]')
      ?.dataset.yooptaBlockId;
    const current = blockId ? editor.getEditorValue()[blockId] : undefined;
    const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
    if (kind === 'inline') {
      const [first] = blocks;
      if (
        !slate?.selection ||
        blocks.length !== 1 ||
        first.type !== 'Paragraph'
      )
        return false;
      event.preventDefault();
      event.stopPropagation();
      // Markdown parsing trims paragraph edges; keep the spaces that were pasted.
      const lead = /^[ \t]*/.exec(text)?.[0] ?? '';
      const trail = /[ \t]*$/.exec(text)?.[0] ?? '';
      const inline = [
        ...(lead ? [{ text: lead }] : []),
        ...structuredClone(
          (first.value[0] as { children: SlateDescendant[] }).children
        ),
        ...(trail ? [{ text: trail }] : []),
      ];
      SlateEditor.withoutNormalizing(slate, () => {
        if (slate.selection && !SlateRange.isCollapsed(slate.selection))
          SlateTransforms.delete(slate);
        SlateTransforms.insertNodes(slate, inline);
      });
      return true;
    }
    event.preventDefault();
    event.stopPropagation();
    const replaceCurrent = Boolean(
      current &&
        slate &&
        current.type === 'Paragraph' &&
        !SlateNode.string(slate).trim()
    );
    const at = current
      ? current.meta.order + (replaceCurrent ? 0 : 1)
      : Object.keys(editor.getEditorValue()).length;
    let last = '';
    editor.batchOperations(() => {
      if (replaceCurrent && current)
        editor.deleteBlock({ blockId: current.id });
      blocks.forEach((block, index) => {
        last = editor.insertBlock(block.type, {
          at: at + index,
          blockData: {
            id: block.id,
            value: block.value,
            meta: { ...block.meta, order: at + index },
          },
        });
      });
    });
    requestAnimationFrame(() =>
      editor.focusBlock(last, { waitExecution: false })
    );
    setStatus(`已貼上 ${blocks.length} 個區塊`);
    return true;
  };

  const handleEditorPaste = (event: ClipboardEvent<HTMLElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select')) return;
    const images = getImageFiles(event.clipboardData.files);
    const others = Array.from(event.clipboardData.files).filter(
      (file) => !isImageFile(file)
    );
    if (others.length && !images.length) {
      event.preventDefault();
      event.stopPropagation();
      void handleAttachmentFiles(
        others,
        typeof editor.path.current === 'number'
          ? editor.path.current + 1
          : Object.keys(editor.getEditorValue()).length
      );
      return;
    }
    if (images.length === 0) {
      pasteMarkdown(event);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    imageInsertAtRef.current =
      typeof editor.path.current === 'number'
        ? editor.path.current + 1
        : undefined;
    handleImageFiles(images);
  };

  const fillImageBlock = (blockId: string, files: File[]) => {
    const block = editor.getEditorValue()[blockId];
    if (!block) return;
    imageInsertAtRef.current = block.meta.order;
    void handleImageFiles(files, blockId);
  };

  const handleImageInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const images = getImageFiles(event.currentTarget.files);
    event.currentTarget.value = '';
    handleImageFiles(images);
  };

  useEffect(() => {
    const layout = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      const { blockId, action } = detail;
      if (
        mode !== 'visual' ||
        !mdxSession.current ||
        visualInvalid.current ||
        conflict ||
        pageLocked
      )
        return;
      const blocks = Object.values(editor.getEditorValue()).sort(
        (a, b) => a.meta.order - b.meta.order
      );
      const index = blocks.findIndex((block) => block.id === blockId);
      const first = blocks[index];
      if (!first) return;
      let targets = [first],
        source = '';
      if (action === 'pair' && first.type === 'XPostCard') {
        const next = blocks[index + 1];
        if (next?.type !== 'XPostCard') {
          setError(
            '下一個區塊不是貼文卡片。請先將兩張卡片移到一起，再選擇並排。'
          );
          return;
        }
        targets = [first, next];
        source = `<XPostGrid>\n\n${targets.map((block) => (block.value[0] as SlateElement).props?.source).join('\n\n')}\n\n</XPostGrid>`;
      } else if (action === 'replace') {
        // A card becoming a link, or a new link becoming its card.
        const { source: next } = detail;
        if (typeof next !== 'string' || !next.trim()) return;
        source = next;
      } else if (action === 'split' && first.type === 'XPostGrid') {
        source = ((first.value[0] as SlateElement).props?.cards as any[])
          .map((card) => card.source)
          .join('\n\n');
      } else return;
      const addition = loadMdx(source, 'mdx');
      let slot = 0;
      const prefix =
        mdxSession.current.originals.get(first.id)?.prefix ??
        (index ? '\n\n' : '');
      for (const [id, original] of addition.session.originals)
        mdxSession.current.originals.set(id, {
          ...original,
          prefix: slot++ === 0 ? prefix : '\n\n',
          order: -2,
        });
      syncingEditor.current = true;
      try {
        editor.batchOperations(() => {
          for (const block of targets)
            editor.deleteBlock({ blockId: block.id });
          Object.values(addition.value)
            .sort((a, b) => a.meta.order - b.meta.order)
            .forEach((block, offset) => {
              editor.insertBlock(block.type, {
                at: first.meta.order + offset,
                blockData: { id: block.id, value: block.value },
              });
            });
        });
        updateMarkdown(
          saveMdx(editor.getEditorValue(), mdxSession.current, (blocks) =>
            yooptaMarkdown.serialize(editor, blocks)
          )
        );
        if (action === 'replace') {
          addCardSummaryAnnotation(detail.summary, detail.url, detail.label);
          if (detail.warning) setStatus(`卡片已建立；${detail.warning}`);
        }
      } finally {
        syncingEditor.current = false;
      }
    };
    document.addEventListener('cms:x-post-layout', layout);
    return () => document.removeEventListener('cms:x-post-layout', layout);
  });

  /** The note's MDX from the live editor; React state may lag one change. */
  const liveMarkdown = () => {
    try {
      if (mode === 'visual' && mdxSession.current)
        return saveMdx(editor.getEditorValue(), mdxSession.current, (blocks) =>
          yooptaMarkdown.serialize(editor, blocks)
        );
    } catch {
      return '\0';
    }
    return currentRef.current.markdown;
  };
  /**
   * Opens inline AI for a selection, one or more blocks, or an empty line. Without a
   * scope it uses the editor's selection or caret, else the last block.
   */
  const openInlineAi = (
    trigger: InlineAiTrigger,
    scope?: {
      blockId?: string;
      blockIds?: string[];
      document?: boolean;
      selectedText?: string;
      range?: SlateRange;
    }
  ) => {
    if (
      mode !== 'visual' ||
      !mdxSession.current ||
      pageLocked ||
      conflict ||
      syntaxError
    )
      return false;
    const value = editor.getEditorValue();
    if (scope?.document) {
      const first = Object.values(value).sort(
        (a, b) => a.meta.order - b.meta.order
      )[0];
      const body = liveMarkdown();
      if (!first || !body.trim() || body === '\0') return false;
      annotationController.close();
      setSelectionColors(null);
      setInlineAi({
        kind: 'document',
        blockId: first.id,
        text: body,
        body,
        trigger,
      });
      return true;
    }
    const selectedOrders = editor.path.selected ?? [];
    const scopedIds =
      scope?.blockIds ??
      (selectedOrders.length > 1
        ? Object.values(value)
            .filter((block) => selectedOrders.includes(block.meta.order))
            .map((block) => block.id)
        : []);
    const selectedBlocks = [...new Set(scopedIds)]
      .map((id) => value[id])
      .filter((block) => block !== undefined)
      .sort((a, b) => a.meta.order - b.meta.order);
    if (selectedBlocks.length > 1) {
      const blockIds = selectedBlocks.map((block) => block.id);
      annotationController.close();
      setSelectionColors(null);
      setInlineAi({
        kind: 'blocks',
        blockId: blockIds.at(-1) ?? '',
        blockIds,
        text: blocksSource(blockIds),
        body: liveMarkdown(),
        trigger,
      });
      return true;
    }
    let blockId: string | undefined = scope?.blockId ?? selectedBlocks[0]?.id;
    let text = scope?.selectedText ?? '';
    let range = scope?.range;
    const selection = window.getSelection();
    const root = editor.refElement;
    const inside = (node: Node | null | undefined) =>
      Boolean(node && root?.contains(node));
    const blockOf = (node: Node | null | undefined) =>
      (node instanceof Element
        ? node
        : node?.parentElement
      )?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset.yooptaBlockId;
    if (!blockId && selection?.rangeCount && inside(selection.anchorNode)) {
      const current = selection.getRangeAt(0);
      blockId = blockOf(current.endContainer);
      if (
        blockId &&
        !selection.isCollapsed &&
        inside(current.startContainer) &&
        inside(current.endContainer)
      ) {
        text = selection.toString();
        range = captureBlockRange(editor, blockId, text);
      }
    }
    if (!blockId && typeof editor.path.current === 'number')
      blockId = Object.values(value).find(
        (block) => block.meta.order === editor.path.current
      )?.id;
    if (!blockId)
      blockId = Object.values(value).sort(
        (a, b) => b.meta.order - a.meta.order
      )[0]?.id;
    const block = blockId ? value[blockId] : undefined;
    if (!block) return false;
    const slate = editor.blockEditorsMap[block.id];
    const empty =
      !text.trim() &&
      isEmptyParagraph(block.type, slate?.children ?? block.value);
    const kind = text.trim() ? 'selection' : empty ? 'empty' : 'block';
    let blockText = '';
    if (kind === 'block') {
      try {
        blockText = saveMdx(
          { [block.id]: block },
          mdxSession.current,
          (blocks) => yooptaMarkdown.serialize(editor, blocks)
        ).trim();
      } catch {
        blockText = slate ? SlateNode.string(slate) : '';
      }
    }
    annotationController.close();
    setSelectionColors(null);
    setInlineAi({
      kind,
      blockId: block.id,
      text: kind === 'selection' ? text : blockText,
      range: kind === 'selection' ? range : undefined,
      body: liveMarkdown(),
      trigger,
    });
    return true;
  };
  openInlineAiRef.current = openInlineAi;
  const openScopedAi = (scope: {
    blockId: string;
    selectedText?: string;
    range?: SlateRange;
  }) => openInlineAi('menu', scope);
  const openBlocksAi = (ids: string[]) =>
    openInlineAi('menu', { blockIds: ids });
  const openSelectionAi = () => {
    openInlineAi('toolbar');
  };
  const closeInlineAi = (reason: 'discard' | 'applied') => {
    const target = inlineAi;
    setInlineAi(null);
    if (!target || reason !== 'discard') return;
    if (target.trigger === 'space')
      inlineSpaceDismissed.current = target.blockId;
    // Focus returns at once, so the next key lands in the note.
    if (editor.getEditorValue()[target.blockId])
      editor.focusBlock(target.blockId, { waitExecution: false });
  };
  /**
   * Re-reads the target when a request starts: the note may have changed
   * since inline AI opened (e.g. the /ai text was just removed).
   */
  const refreshInlineAi = () => {
    const target = inlineAi;
    if (!target || !mdxSession.current) return null;
    const body = liveMarkdown();
    const block = editor.getEditorValue()[target.blockId];
    const slate = editor.blockEditorsMap[target.blockId];
    if (!block || !slate) return null;
    let next: InlineAiTarget = { ...target, body };
    if (target.kind === 'document') {
      next.text = body;
    } else if (target.kind === 'blocks') {
      const ids = target.blockIds ?? [];
      if (ids.length < 2 || ids.some((id) => !editor.getEditorValue()[id]))
        return null;
      next.text = blocksSource(ids);
    } else if (target.kind === 'block') {
      try {
        next.text = saveMdx(
          { [block.id]: block },
          mdxSession.current,
          (blocks) => yooptaMarkdown.serialize(editor, blocks)
        ).trim();
      } catch {
        next.text = SlateNode.string(slate);
      }
    } else if (target.kind === 'selection' && target.range) {
      try {
        if (SlateEditor.string(slate, target.range) !== target.text)
          next = { ...next, range: undefined };
      } catch {
        next = { ...next, range: undefined };
      }
    }
    setInlineAi(next);
    return next;
  };
  /** Puts parsed AI blocks at `at`, optionally replacing selected blocks. */
  const insertAiBlocks = (
    source: string,
    at: number,
    remove?: string | string[]
  ) => {
    if (!mdxSession.current) return '';
    const addition = loadMdx(source, mdxSession.current.format);
    const blocks = Object.values(addition.value).sort(
      (a, b) => a.meta.order - b.meta.order
    );
    if (!blocks.length) return '';
    const current = editor.getEditorValue();
    const removeIds = (Array.isArray(remove) ? remove : remove ? [remove] : [])
      .filter((id) => current[id])
      .sort((a, b) => current[b].meta.order - current[a].meta.order);
    const insertAt = removeIds.length
      ? Math.min(...removeIds.map((id) => current[id].meta.order))
      : at;
    for (const [id, block] of addition.session.originals)
      mdxSession.current.originals.set(id, {
        ...block,
        prefix: '\n\n',
        order: -2,
      });
    let last = '';
    syncingEditor.current = true;
    try {
      editor.batchOperations(() => {
        for (const id of removeIds) editor.deleteBlock({ blockId: id });
        blocks.forEach((block, index) => {
          last = editor.insertBlock(block.type, {
            at: insertAt + index,
            blockData: { id: block.id, value: block.value },
          });
        });
      });
      updateMarkdown(
        saveMdx(editor.getEditorValue(), mdxSession.current, (all) =>
          yooptaMarkdown.serialize(editor, all)
        )
      );
    } finally {
      syncingEditor.current = false;
    }
    return last;
  };
  /** 取代 or 插入 an inline AI result; returns an error, or '' when applied. */
  const applyInlineAi = (
    result: InlineAiResult,
    place: 'replace' | 'insert'
  ): string => {
    const target = inlineAi;
    if (!target || !mdxSession.current) return '這篇筆記目前無法編輯';
    if (pageLocked) return '筆記已鎖定，無法套用';
    if (
      liveMarkdown() !== target.body ||
      currentRef.current.markdown !== target.body ||
      visualInvalid.current ||
      conflict
    )
      return '筆記已變更，請再試一次以取得最新結果';
    const block = editor.getEditorValue()[target.blockId];
    const slate = editor.blockEditorsMap[target.blockId];
    if (!block || !slate) return '原本的區塊已不存在';
    let parsed: YooptaContentValue = {};
    try {
      parsed = loadMdx(result.mdx, mdxSession.current.format).value;
    } catch {
      return 'AI 結果無法加入筆記，請複製文字後手動編輯';
    }
    const blocks = Object.values(parsed).sort(
      (a, b) => a.meta.order - b.meta.order
    );
    if (!blocks.length) return 'AI 沒有產生可加入的內容';
    if (target.kind === 'blocks') {
      const ids = target.blockIds ?? [];
      const selected = ids.map((id) => editor.getEditorValue()[id]);
      if (ids.length < 2 || selected.some((item) => !item))
        return '選取的區塊已變更，請重新選取';
      const orders = selected.map((item) => item.meta.order);
      const last =
        place === 'replace'
          ? insertAiBlocks(result.mdx, Math.min(...orders), ids)
          : insertAiBlocks(result.mdx, Math.max(...orders) + 1);
      if (!last) return 'AI 結果無法加入筆記';
      requestAnimationFrame(() =>
        editor.focusBlock(last, { waitExecution: false })
      );
      return '';
    }
    const single =
      blocks.length === 1 && blocks[0].type === 'Paragraph'
        ? structuredClone(
            (blocks[0].value[0] as { children: SlateDescendant[] }).children
          )
        : null;
    if (place === 'replace') {
      if (target.kind === 'selection') {
        if (blocks.some((candidate) => candidate.type === 'Image'))
          return '圖片區塊請選擇「插入下方」';
        const range = target.range;
        if (!range || !AI_EDITABLE_TYPES.has(block.type))
          return '這段選取無法直接取代，請改用插入下方';
        if (SlateEditor.string(slate, range) !== target.text)
          return '選取範圍已變更，請重新選取';
        SlateEditor.withoutNormalizing(slate, () => {
          if (single) SlateTransforms.insertNodes(slate, single, { at: range });
          else replaceSelectedText(slate, range, result.text);
        });
        return '';
      }
      if (target.kind === 'block') {
        if (single && AI_EDITABLE_TYPES.has(block.type)) {
          SlateEditor.withoutNormalizing(slate, () => {
            SlateTransforms.insertNodes(slate, single, {
              at: SlateEditor.range(slate, []),
            });
          });
          return '';
        }
        const last = insertAiBlocks(result.mdx, block.meta.order, block.id);
        if (last)
          requestAnimationFrame(() =>
            editor.focusBlock(last, { waitExecution: false })
          );
        return last ? '' : 'AI 結果無法加入筆記';
      }
    }
    const last =
      target.kind === 'empty'
        ? insertAiBlocks(result.mdx, block.meta.order, block.id)
        : insertAiBlocks(result.mdx, block.meta.order + 1);
    if (!last) return 'AI 結果無法加入筆記';
    requestAnimationFrame(() =>
      editor.focusBlock(last, { waitExecution: false })
    );
    return '';
  };
  const saveAiArticleDraft = async (
    result: InlineAiResult
  ): Promise<string> => {
    const target = inlineAi;
    if (!target || target.kind !== 'document' || !selectedPath)
      return '請先開啟文章再建立另一版本草稿';
    if (pageLocked || conflict || visualInvalid.current)
      return '目前無法建立草稿，請先排除編輯問題';
    if (liveMarkdown() !== target.body) return '文章已變更，請重新產生另一版本';
    const body = result.mdx.trim();
    if (!body) return 'AI 沒有產生可儲存的草稿';
    try {
      if (!Object.keys(loadMdx(body, 'mdx').value).length)
        return 'AI 沒有產生可編輯的內容';
    } catch {
      return 'AI 結果無法載入 Yoopta，請調整後再試';
    }
    const title = `${form.title.trim() || '未命名文章'}（AI 草稿）`;
    try {
      const payload = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/page',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: workspaceDirectories ? undefined : `note-${uniqueId()}.mdx`,
            frontmatter: {
              ...buildFrontmatter({
                ...EMPTY_FORM,
                workspaceId: form.workspaceId,
                title,
                date: localDay(),
                tags: form.tags,
                category: form.category,
              }),
              published: false,
            },
            markdown: `${body}\n`,
          }),
        }
      );
      await loadPosts();
      const opened = await selectPost(payload.post.path, { confirmed: true });
      if (!opened) setStatus(`已建立私人草稿「${title}」，可從頁面清單開啟`);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  type XScope = { blockId: string; selectedText: string; range?: SlateRange };
  /** The X post a selection or a whole link paragraph points to. */
  const xPostTargetUrl = (scope: XScope) => {
    if (scope.selectedText && scope.range)
      return selectedPostUrl(
        editor,
        scope.blockId,
        scope.range,
        scope.selectedText
      );
    const block = editor.getEditorValue()[scope.blockId];
    const slate = editor.blockEditorsMap[scope.blockId];
    if (block?.type !== 'Paragraph' || !slate) return '';
    const whole = SlateEditor.range(slate, []);
    return selectedPostUrl(
      editor,
      scope.blockId,
      whole,
      SlateEditor.string(slate, whole)
    );
  };
  /**
   * 轉為卡片並整理: fetches the post, asks AI for notes and puts a card
   * where the link was; text around a selected link stays in place.
   */
  const convertXPostCard = async (scope: XScope) => {
    const url = xPostTargetUrl(scope);
    const slate = editor.blockEditorsMap[scope.blockId];
    if (!url || !slate || !mdxSession.current) return;
    const range = scope.range ?? SlateEditor.range(slate, []);
    const text = SlateEditor.string(slate, range);
    const body = SlateNode.string(slate);
    setStatus('正在擷取 X 貼文並請 AI 整理…');
    let data: { post: XPostSnapshot; summary?: string; summaryError?: string };
    try {
      data = await aiRequest<typeof data>('ai/twitter', {
        url,
        summarize: true,
        translate: false,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setStatus('');
      return;
    }
    const block = editor.getEditorValue()[scope.blockId];
    const live = editor.blockEditorsMap[scope.blockId];
    if (!block || !live || SlateNode.string(live) !== body || pageLocked) {
      setError('筆記已變更，請重新選取連結後再轉為卡片');
      setStatus('');
      return;
    }
    const insertion = xPostCardSource(data.post);
    const parts = splitSelectedParagraph(editor, {
      kind: 'selection',
      blockId: scope.blockId,
      text,
      range,
      body: '',
      postUrl: url,
    });
    const partSource = (value: SlateDescendant[]) => {
      if (!parts || !mdxSession.current) return '';
      if (!value.some((node) => SlateNode.string(node).trim())) return '';
      const piece = { ...parts.block, value };
      return saveMdx({ [piece.id]: piece }, mdxSession.current, (blocks) =>
        yooptaMarkdown.serialize(editor, blocks)
      ).trim();
    };
    const source = parts
      ? [partSource(parts.before), insertion, partSource(parts.after)]
          .filter(Boolean)
          .join('\n\n')
      : insertion;
    const inserted = insertAiBlocks(source, block.meta.order, block.id);
    const annotated = inserted
      ? addCardSummaryAnnotation(
          data.summary,
          data.post.sourceUrl,
          'X 貼文卡片'
        )
      : false;
    setStatus(
      !inserted
        ? '卡片未插入，請重試'
        : data.summaryError
          ? `已轉為卡片；${data.summaryError}`
          : annotated
            ? '已轉為 X 貼文卡片；AI 摘要已放入私人批注'
            : '已轉為 X 貼文卡片；AI 未產生摘要'
    );
  };
  const saveState = noteSaveState({
    dirty,
    saving,
    conflict,
    invalid: Boolean(syntaxError),
    revision: revisionRef.current,
    failed: Boolean(saveError),
    local: localDraft,
    draftMatches: storedDraftRef.current === draftSignature(markdown, form),
  });
  return (
    <div
      className={`cms-shell${sidebarOpen ? ' sidebar-open' : ''}`}
      onInputCapture={(event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.closest(
            '.cms-note-title, .cms-editor-panel, #note-page-settings, #note-insights'
          )
        )
          inputVersionRef.current++;
      }}
      onKeyDown={(event) => {
        if (ime.current.blocks(event.nativeEvent)) return;
        if (event.key === 'Escape') setSidebarOpen(false);
        handleShellKeyDown(event);
      }}
    >
      <WorkspaceContextMenu
        onNew={newPost}
        onHome={() => switchWorkspace(workspaceId)}
        onSettings={() => setServerSettingsOpen(true)}
        onOpenPage={(path) => selectPost(path).then(() => {})}
        pageActions={pageActions}
      />
      {FINANCE_APP ? (
        <FinanceTabBar
          tab={view === 'finance' && !selectedPath ? financeTab : undefined}
          onTab={(tab) => {
            setFinanceHome((n) => n + 1);
            openFinance('push', tab);
          }}
          onAdd={() => {
            const sheet = document.getElementById('fin-entry-sheet');
            if (sheet && view === 'finance' && !selectedPath)
              sheet.showPopover();
            else {
              openFinance('push', 'overview');
              setFinanceEntry((n) => n + 1);
            }
          }}
        />
      ) : (
        <MobileTabBar
          sidebarOpen={sidebarOpen}
          disabled={saving}
          onPages={() => setSidebarOpen(true)}
          onSearch={() => setQuickOpen(true)}
          onNew={() => newPost()}
          onHome={() => switchWorkspace(workspaceId)}
        />
      )}
      <aside
        ref={sidebarRef}
        className="cms-sidebar"
        id="notes-sidebar"
        aria-label="筆記導覽"
        {...(sidebarOpen
          ? { role: 'dialog' as const, 'aria-modal': true }
          : {})}
      >
        <button
          className="cms-sidebar-close"
          type="button"
          aria-label="關閉筆記側欄"
          onClick={() => setSidebarOpen(false)}
        >
          ×
        </button>
        <div className="cms-sidebar-header">
          <span className="cms-workspace-icon" aria-hidden="true">
            {currentWorkspace?.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="cms-sidebar-workspace-picker">
            <select
              id="notes-workspace"
              aria-label="切換工作區"
              value={workspaceId}
              disabled={saving || uploadingImages > 0}
              onChange={(event) => switchWorkspace(event.target.value)}
            >
              {appWorkspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <details
            className="cms-workspace-menu"
            onKeyDown={closeOnEscape}
            onToggle={closeOnOutsidePress}
          >
            <summary aria-label="工作區選項" title="工作區選項">
              <MoreHorizontal size={18} aria-hidden="true" />
            </summary>
            <div role="menu" aria-label="工作區選項">
              {(
                [
                  [
                    Settings,
                    '工作區設定…',
                    () => setWorkspaceSettingsOpen(true),
                  ],
                  [FolderPlus, '建立工作區…', () => setNewWorkspaceOpen(true)],
                  ...(workspaceFeatureIds.includes('leetcode')
                    ? ([
                        [
                          Download,
                          '匯入 LeetCode 題目…',
                          () => setLeetCodeImportOpen(true),
                        ],
                      ] as const)
                    : []),
                  [
                    FileArchive,
                    '匯入 Notion 匯出 Zip…',
                    () => setNotionImportOpen(true),
                  ],
                  [
                    Download,
                    '匯出工作區內容 Zip',
                    () => void downloadNotesExport(),
                  ],
                  [
                    Upload,
                    '匯出此工作區為藍圖…',
                    () => setExportBlueprintOpen(true),
                  ],
                ] as const
              ).map(([Icon, label, run]) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  onClick={(event) => {
                    event.currentTarget
                      .closest('details')
                      ?.removeAttribute('open');
                    setSidebarOpen(false);
                    run();
                  }}
                >
                  <Icon size={15} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </details>
          <button
            type="button"
            aria-label="新增筆記"
            title="新增筆記"
            disabled={saving || uploadingImages > 0}
            onClick={() => {
              setSidebarOpen(false);
              newPost();
            }}
          >
            <SquarePen size={18} aria-hidden="true" />
          </button>
        </div>

        <label className="cms-search-field">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label="Search posts"
            placeholder="搜尋"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <nav className="cms-side-nav" aria-label="快速動作">
          {showInSidebar('home') && (
            <button
              className="cms-home-nav"
              type="button"
              onClick={() => switchWorkspace(workspaceId)}
            >
              <Home size={16} aria-hidden="true" /> 工作區首頁
            </button>
          )}
          <div className="cms-side-row">
            <button
              className="cms-home-nav"
              type="button"
              title="今天的每日筆記（⌘⇧D）"
              onClick={() => void openDaily()}
            >
              <CalendarDays size={16} aria-hidden="true" /> 今天
            </button>
            {/* Other days are one click away instead of a calendar that
                always takes a fifth of the sidebar. */}
            <details className="cms-daily-picker" onKeyDown={closeOnEscape}>
              <summary aria-label="選擇每日筆記日期" title="選擇每日筆記日期">
                <CalendarRange size={14} aria-hidden="true" />
              </summary>
              <div className="cms-daily-popover">
                <MiniCalendar
                  month={calendarMonth}
                  days={dailyDays}
                  selected={
                    typeof selectedPost?.frontmatter?.daily === 'string'
                      ? selectedPost.frontmatter.daily
                      : undefined
                  }
                  onMonth={setCalendarMonth}
                  weekStart={preferences.weekStart}
                  onPick={(day) => {
                    document
                      .querySelector('.cms-daily-picker')
                      ?.removeAttribute('open');
                    setSidebarOpen(false);
                    void openDaily(day);
                  }}
                />
              </div>
            </details>
          </div>
          <button
            className="cms-home-nav"
            type="button"
            title="快速記錄到收件匣（⌥⌘N）"
            onClick={() => setCaptureOpen(true)}
          >
            <InboxIcon size={16} aria-hidden="true" /> 快速記錄
          </button>
          <button
            className="cms-home-nav"
            type="button"
            onClick={() => void newChat()}
          >
            <MessageSquarePlus size={16} aria-hidden="true" /> 新對話
          </button>
          <button
            className="cms-home-nav"
            type="button"
            aria-current={view === 'library' ? 'page' : undefined}
            onClick={() => openLibrary()}
          >
            <LibraryIcon size={16} aria-hidden="true" /> 頁面庫
          </button>
          <button
            className="cms-home-nav"
            type="button"
            aria-current={view === 'tasks' ? 'page' : undefined}
            onClick={() => openTasks()}
          >
            <ListTodo size={16} aria-hidden="true" /> 待辦
          </button>
          {workspaceFeatureIds.includes('finance') && (
            <button
              className="cms-home-nav"
              type="button"
              aria-current={view === 'finance' ? 'page' : undefined}
              onClick={() => openFinance()}
            >
              <Wallet size={16} aria-hidden="true" /> 理財
            </button>
          )}
        </nav>

        {favoritePages.length > 0 && (
          <details className="cms-side-section" open>
            <summary>
              <ChevronRight size={12} aria-hidden="true" /> 收藏
            </summary>
            <ul className="cms-sidebar-chats" aria-label="收藏的頁面">
              {favoritePages.map((page) => (
                <li key={page.path}>
                  <button
                    type="button"
                    aria-current={
                      page.path === selectedPath ? 'page' : undefined
                    }
                    onClick={() => {
                      setSidebarOpen(false);
                      void selectPost(page.path);
                    }}
                  >
                    {page.icon ? (
                      <span className="cms-page-icon" aria-hidden="true">
                        {page.icon}
                      </span>
                    ) : (
                      <FileText size={14} aria-hidden="true" />
                    )}
                    <span>{page.title || '未命名'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

        {showInSidebar('chats') && visibleChats.length > 0 && (
          <details className="cms-side-section" open>
            <summary>
              <ChevronRight size={12} aria-hidden="true" /> AI 對話
            </summary>
            <ul className="cms-sidebar-chats" aria-label="最近的 AI 對話">
              {visibleChats.slice(0, 5).map((chat) => (
                <li key={chat.id}>
                  <button
                    type="button"
                    aria-current={
                      view === 'chat' && chatId === chat.id ? 'page' : undefined
                    }
                    onClick={() => openChat(chat.id)}
                  >
                    <MessageSquare size={14} aria-hidden="true" />
                    <span>{chat.title || '未命名對話'}</span>
                  </button>
                  <button
                    type="button"
                    className="cms-sidebar-chat-delete"
                    aria-label={`刪除對話 ${chat.title || '未命名對話'}`}
                    title="刪除對話"
                    onClick={() => void deleteChat(chat.id)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {visibleChats.length > 5 && (
                <li>
                  <button
                    type="button"
                    className="cms-side-more"
                    onClick={() => openLibrary('push', 'chats')}
                  >
                    全部對話
                  </button>
                </li>
              )}
            </ul>
          </details>
        )}

        <div className="cms-side-pages-head">
          <span>頁面</span>
          {view !== 'trash' && filter !== 'all' && (
            <button
              type="button"
              className="cms-side-filter-chip"
              title="顯示全部筆記"
              aria-label={`清除篩選：${FILTER_LABELS[filter]}`}
              onClick={() => setFilter('all')}
            >
              {FILTER_LABELS[filter]} <X size={11} aria-hidden="true" />
            </button>
          )}
          <span className="cms-side-head-actions">
            <details className="cms-nav-options" onKeyDown={closeOnEscape}>
              <summary aria-label="檢視選項" title="排序與篩選">
                <MoreHorizontal size={14} aria-hidden="true" />
              </summary>
              <div className="cms-nav-options-panel">
                <label>
                  排序
                  <select
                    aria-label="Sort posts"
                    value={sort}
                    onChange={(event) =>
                      setSort(event.target.value as SortMode)
                    }
                  >
                    <option value="manual">頁面排列順序</option>
                    <option value="updated">最近更新</option>
                    <option value="date">日期（新到舊）</option>
                    <option value="title">標題 A–Z</option>
                  </select>
                </label>
                <div
                  className="cms-segmented"
                  role="group"
                  aria-label="篩選頁面"
                  hidden={!showInSidebar('filters')}
                >
                  {(['all', 'favorites', 'published', 'drafts'] as FilterMode[])
                    .filter(
                      (item) =>
                        publishingEnabled ||
                        !['published', 'drafts'].includes(item)
                    )
                    .map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={view !== 'trash' && filter === item}
                        className={
                          view !== 'trash' && filter === item ? 'active' : ''
                        }
                        onClick={() => setFilter(item)}
                      >
                        {item === 'favorites' ? (
                          <Star size={13} aria-hidden="true" />
                        ) : item === 'published' ? (
                          <Globe size={13} aria-hidden="true" />
                        ) : null}
                        {FILTER_LABELS[item]}
                      </button>
                    ))}
                </div>
              </div>
            </details>
            <TemplateMenu
              templates={availableTemplates.map((page) => ({
                id: page.id,
                title: page.title,
                icon: page.icon,
              }))}
              disabled={saving || uploadingImages > 0}
              onPick={(id) => void newFromTemplate(id)}
            />
            <button
              type="button"
              aria-label="新增頁面"
              title="新增頁面"
              disabled={saving || uploadingImages > 0}
              onClick={() => {
                setSidebarOpen(false);
                newPost();
              }}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </span>
        </div>

        {showInSidebar('tree') && (
          <PageTree
            pages={filteredPosts}
            allPages={posts}
            locked={dirty || saving || conflict || uploadingImages > 0}
            onMove={movePage}
            selectedPath={selectedPath}
            searching={Boolean(query.trim())}
            manual={sort === 'manual'}
            onSelect={(path) => {
              setSidebarOpen(false);
              return selectPost(path).then(() => {});
            }}
            onAddChild={(path) => {
              setSidebarOpen(false);
              pageActions.onNewChild(path);
            }}
            publication={publicationPages}
            onFavorite={(path) => {
              const page = pageByPath(path);
              if (page) void libraryActions.onFavorite([page], !page.favorite);
            }}
            onTrash={(path) => void pageActions.onTrash(path)}
          />
        )}
        <footer className="cms-side-footer">
          <button
            type="button"
            className={view === 'trash' ? 'active' : ''}
            hidden={!showInSidebar('filters')}
            onClick={() => openTrash()}
          >
            <Trash2 size={15} aria-hidden="true" /> 垃圾桶
          </button>
          <button
            type="button"
            onClick={() => {
              setRequestedDraftKey(
                new URLSearchParams(window.location.search).get('draft') ??
                  undefined
              );
              setLocalDraftsOpen(true);
            }}
          >
            <FileText size={15} aria-hidden="true" /> 本機草稿
          </button>
          <button
            type="button"
            onClick={() => {
              setGitOpen(true);
              setSidebarOpen(false);
            }}
          >
            <GitBranch size={15} aria-hidden="true" /> Git 版本與變更
          </button>
          <button
            hidden={!publishingEnabled}
            type="button"
            onClick={async () => {
              try {
                const report = await fetchJson<{
                  publicCount: number;
                  privateCount: number;
                  issues: string[];
                }>('/api/workspace/publication-check');
                setError(report.issues.join('；'));
                setStatus(
                  `發布檢查：${report.publicCount} 公開、${report.privateCount} 私人／垃圾桶。${report.issues.length ? '請修正問題' : '檢查通過；尚未部署'}`
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              }
            }}
          >
            <ShieldCheck size={15} aria-hidden="true" /> 檢查下次發布內容
          </button>
          <div className="cms-side-footer-row">
            <button
              type="button"
              onClick={() => {
                setServerSettingsOpen(true);
                setSidebarOpen(false);
              }}
            >
              <Settings size={15} aria-hidden="true" /> 設定
            </button>
            <label className="cms-theme-picker" title="外觀">
              <SunMoon size={15} aria-hidden="true" />
              <select
                aria-label="外觀"
                value={themePreference}
                onChange={(event) =>
                  chooseTheme(readThemePreference(event.target.value))
                }
              >
                <option value="system">跟隨系統</option>
                <option value="light">淺色</option>
                <option value="dark">深色</option>
              </select>
            </label>
          </div>
        </footer>
      </aside>

      <main
        className={`cms-main${annotationController.open ? ' annotations-open' : ''}${outlineOpen ? ' outline-open' : ''}`}
      >
        {peekId &&
          (() => {
            const peek = allPosts.find((post) => post.id === peekId);
            return peek ? (
              <SidePeek
                page={peek}
                appUrl={notesUrl({
                  workspaceId: peek.workspaceId,
                  path: peek.path,
                })}
                onOpen={() => {
                  setPeekId('');
                  void selectPost(peek.path);
                }}
                onClose={() => setPeekId('')}
              />
            ) : null;
          })()}
        {shortcutsOpen && (
          <ShortcutHelp onClose={() => setShortcutsOpen(false)} />
        )}
        {captureOpen && (
          <QuickCapture
            onClose={() => setCaptureOpen(false)}
            onSave={async (text) => {
              await fetchJson('/api/workspace/inbox', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ workspaceId, text }),
              });
              await loadPosts();
              setStatus('已加入收件匣');
            }}
          />
        )}
        {serverSettingsOpen && (
          <ServerSettings
            onClose={() => setServerSettingsOpen(false)}
            initialPage={
              typeof serverSettingsOpen === 'string'
                ? serverSettingsOpen
                : undefined
            }
            personal={{
              preferences,
              onSave: savePreferences,
              theme: themePreference,
              onTheme: chooseTheme,
            }}
            workspace={
              currentWorkspace && {
                record: currentWorkspace,
                onSaved: replaceWorkspace,
                onPagesAdded: refreshPages,
              }
            }
          />
        )}
        {gitOpen && (
          <GitPanel
            pagePath={selectedPath || undefined}
            pageId={selectedPost?.id}
            revision={revisionRef.current}
            locked={pageLocked}
            unsaved={dirty || saving || conflict}
            pullBlocked={
              dirty ||
              saving ||
              conflict ||
              uploadingImages > 0 ||
              pendingNoteSaveRef.current !== undefined ||
              mergeDraftRef.current !== undefined
            }
            beforePull={() => {
              if (
                dirtyRef.current ||
                savingRef.current ||
                uploadingRef.current ||
                conflict ||
                pendingNoteSaveRef.current !== undefined ||
                mergeDraftRef.current !== undefined
              )
                throw new Error('請先儲存草稿並確認待處理的儲存結果。');
            }}
            afterPull={async () => {
              await loadPosts();
              if (
                !selectedPath ||
                !selectedPost?.id ||
                draftPageRef.current !== selectedPost.id
              )
                return;
              if (
                dirtyRef.current ||
                savingRef.current ||
                uploadingRef.current ||
                pendingNoteSaveRef.current !== undefined ||
                mergeDraftRef.current !== undefined
              )
                return;
              const loaded = await selectPost(selectedPath, {
                history: 'replace',
                confirmed: true,
                refresh: true,
                expectedId: selectedPost.id,
              });
              if (loaded) setStatus('已載入拉取後的筆記版本');
            }}
            onRestored={async (page, expectedRevision) => {
              const canLoad = () =>
                !dirtyRef.current &&
                !savingRef.current &&
                draftPageRef.current === page.id &&
                (revisionRef.current === expectedRevision ||
                  revisionRef.current === page.revision);
              if (!canLoad())
                throw new Error(
                  '磁碟還原已確認，但編輯狀態已改變；保留目前草稿，請自行核對。'
                );
              await loadPosts();
              if (!canLoad())
                throw new Error(
                  '磁碟還原已確認；目前有新草稿，未替換編輯內容。'
                );
              const loaded = await selectPost(page.path, {
                history: 'replace',
                confirmed: true,
                refresh: true,
                expectedId: page.id,
              });
              if (!loaded)
                throw new Error(
                  '磁碟還原已確認，但編輯內容尚未重新載入；目前草稿保留，請核對。'
                );
              setGitOpen(false);
              setStatus('已還原 Git 版本；原內容保留於版本紀錄');
            }}
            onClose={() => setGitOpen(false)}
          />
        )}
        {historyOpen && selectedPath && (
          <HistoryPanel
            path={selectedPath}
            current={markdown}
            busy={dirty || saving || conflict}
            onRestore={async (id) => {
              const result = await fetchJson<{ post: PostDetail }>(
                '/api/workspace/history/restore',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    path: selectedPath,
                    revision: revisionRef.current,
                    id,
                  }),
                }
              );
              setHistoryOpen(false);
              await loadPosts();
              await selectPost(result.post.path, {
                history: 'replace',
                confirmed: true,
              });
              setStatus('已還原為選取的版本');
            }}
            onClose={() => setHistoryOpen(false)}
          />
        )}
        {quickOpen && (
          <QuickSwitcher
            pages={allPosts}
            workspaces={workspaces}
            workspaceId={workspaceId}
            recentIds={[
              ...(openedIds[workspaceId] ?? []),
              ...Object.entries(openedIds)
                .filter(([id]) => id !== workspaceId)
                .flatMap(([, ids]) => ids),
            ]}
            commands={quickCommands}
            onOpen={openFromSearch}
            onClose={() => setQuickOpen(false)}
          />
        )}
        <div className="cms-topbar">
          <button
            type="button"
            ref={sidebarToggleRef}
            className="cms-sidebar-toggle"
            aria-label={sidebarOpen ? '關閉筆記側欄' : '開啟筆記側欄'}
            aria-expanded={sidebarOpen}
            aria-controls="notes-sidebar"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            <PanelLeft size={18} aria-hidden="true" />
          </button>
          <div className="cms-mobile-workspace-picker">
            <select
              aria-label="切換工作區"
              value={workspaceId}
              disabled={saving || uploadingImages > 0}
              onChange={(event) => switchWorkspace(event.target.value)}
            >
              {appWorkspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <span>
            <button
              type="button"
              className="cms-workspace-home-link"
              aria-label="工作區首頁"
              disabled={saving}
              onClick={() => switchWorkspace(workspaceId)}
            >
              {currentWorkspace?.name}
            </button>
            <span aria-hidden="true"> / </span>{' '}
            {form.title ||
              (view === 'library'
                ? '頁面庫'
                : view === 'tasks'
                  ? '待辦'
                  : view === 'trash'
                    ? '垃圾桶'
                    : view === 'finance'
                      ? '理財'
                      : view === 'chat'
                        ? chats.find((chat) => chat.id === chatId)?.title ||
                          'AI 對話'
                        : '首頁')}
          </span>
          {activeRef.current && (
            <DocumentOutline
              open={outlineOpen}
              suppressed={
                annotationController.open ||
                aiOpen ||
                Boolean(conflictReview) ||
                mergeOpen ||
                (!outlineOpen && (Boolean(saveError) || conflict))
              }
              onOpenChange={(open) => {
                setOutlineOpen(open);
                if (open) {
                  conflictReviewRequestRef.current++;
                  setConflictReview(null);
                  setMergeOpen(false);
                  annotationController.close();
                  setAiOpen(false);
                }
              }}
              tools={
                <DocumentTools active="outline" onSelect={selectDocumentTool} />
              }
              markdown={markdown}
              mode={mode}
              onSourceJump={(offset) => {
                setMode('markdown');
                setMarkdownView('write');
                setSourceJump({ offset });
              }}
            />
          )}
          <button
            type="button"
            className="cms-quick-trigger"
            aria-label="快速搜尋"
            title="快速搜尋（⌘K／Ctrl+K）"
            aria-haspopup="dialog"
            onClick={() => setQuickOpen(true)}
          >
            <Search size={17} aria-hidden="true" />
          </button>
          <div
            className="cms-topbar-actions"
            hidden={!activeRef.current && !selectedPath}
          >
            {selectedPost && !selectedPost.deletedAt && (
              <span
                className="cms-publication-chip"
                data-state={selectedPublicationState}
                title={
                  selectedPublication
                    ? `Blog：${PUBLICATION_LABELS[selectedPublicationState]}${
                        publicationChanged ? '，筆記有未發布修改' : ''
                      }（發布於 ${new Date(
                        selectedPublication.publishedAt
                      ).toLocaleString('zh-TW')}）`
                    : publishingEnabled
                      ? '這篇筆記尚未發布到 Blog'
                      : '此工作區的筆記不會發布到 Blog'
                }
              >
                <Globe size={12} aria-hidden="true" />
                {PUBLICATION_LABELS[selectedPublicationState]}
                {publicationChanged && selectedPublication
                  ? ' · 有未發布修改'
                  : ''}
              </span>
            )}
            <div
              className="cms-save-status"
              role="status"
              data-state={saveState.phase}
              title={saveState.text}
            >
              {saveState.text}
            </div>
            <PagePresence
              pageId={
                selectedPath &&
                allPosts.some(
                  (post) => post.id === draftPageRef.current && !post.deletedAt
                )
                  ? (draftPageRef.current ?? undefined)
                  : undefined
              }
              editing={dirty || saving}
            />
            {!dirty &&
              !saving &&
              status &&
              ![
                '筆記已儲存',
                '所有變更已儲存',
                '儲存中…',
                '編輯中',
                'Loaded into Yoopta',
                'MDX kept in source mode',
                'Loading post...',
                'Ready',
                'New note',
              ].includes(status) && (
                <span className="cms-operation-status" role="status">
                  {status}
                </span>
              )}
            {moveNotice && (
              <span className="cms-operation-status" role="status">
                {moveNotice.text}
              </span>
            )}
            <button
              type="button"
              className="cms-ai-topbar-trigger"
              ref={aiTriggerRef}
              aria-label="✦ AI"
              title="用 AI 協助寫作或畫架構圖"
              aria-expanded={aiOpen}
              disabled={Boolean(syntaxError) || conflict}
              onClick={() => {
                annotationController.close();
                setAiOpen(!aiOpen);
              }}
            >
              ✦ AI
            </button>
            <CompactNoteActions>
              {previewUrl && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="筆記預覽"
                  title="筆記預覽"
                >
                  <ExternalLink size={16} aria-hidden="true" />
                  <span className="cms-secondary-action-label">筆記預覽</span>
                </a>
              )}
              {selectedPath && (
                <button
                  type="button"
                  aria-label="版本紀錄"
                  title="版本紀錄"
                  onClick={() => setHistoryOpen(true)}
                >
                  <History size={16} aria-hidden="true" />
                  <span className="cms-secondary-action-label">版本紀錄</span>
                </button>
              )}
              {selectedPath && (
                <button
                  type="button"
                  disabled={
                    dirty ||
                    saving ||
                    conflict ||
                    Boolean(selectedPost?.deletedAt)
                  }
                  aria-label={selectedPost?.favorite ? '取消收藏' : '收藏'}
                  title={selectedPost?.favorite ? '取消收藏' : '收藏'}
                  onClick={async () => {
                    savingRef.current = true;
                    setSaving(true);
                    setError('');
                    try {
                      const result = await fetchJson<{ post: PostDetail }>(
                        '/api/workspace/page',
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            path: selectedPath,
                            revision: revisionRef.current,
                            frontmatter: { favorite: !selectedPost?.favorite },
                          }),
                        }
                      );
                      revisionRef.current = result.post.revision;
                      await loadPosts();
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : String(err)
                      );
                    } finally {
                      savingRef.current = false;
                      setSaving(false);
                    }
                  }}
                >
                  <Star
                    size={17}
                    aria-hidden="true"
                    fill={selectedPost?.favorite ? 'currentColor' : 'none'}
                  />
                  <span className="cms-secondary-action-label">
                    {selectedPost?.favorite ? '取消收藏' : '收藏'}
                  </span>
                </button>
              )}
            </CompactNoteActions>
          </div>
          <div
            className="cms-page-actions"
            hidden={!activeRef.current && !selectedPath}
          >
            {' '}
            <div className="cms-tabs">
              {(['markdown', 'visual'] as Mode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={mode === item ? 'active' : ''}
                  aria-pressed={mode === item}
                  title={item === 'visual' ? '視覺編輯' : 'MDX 原始碼'}
                  onClick={() =>
                    item === 'visual'
                      ? syncYooptaFromMarkdown()
                      : setMode('markdown')
                  }
                >
                  <span className="cms-sr-only">
                    {item === 'visual' ? '視覺編輯' : 'MDX 原始碼'}
                  </span>
                  {item === 'visual' ? (
                    <FileText size={16} aria-hidden="true" />
                  ) : (
                    <Code2 size={16} aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              ref={annotationTriggerRef}
              aria-label="批注"
              title="個人批注"
              aria-expanded={annotationController.open}
              onClick={() =>
                annotationController.open
                  ? annotationController.close()
                  : annotationController.show()
              }
            >
              <MessageSquare size={16} aria-hidden="true" />
              <span className="cms-insights-count">
                {
                  (form.annotations ?? []).filter(
                    (value) =>
                      value && typeof value === 'object' && 'text' in value
                  ).length
                }
              </span>
            </button>
            {publishingEnabled && selectedPath && (
              <button
                className="cms-publish-trigger"
                popoverTarget="note-page-settings"
                popoverTargetAction="show"
                type="button"
                onClick={() => {
                  const panel =
                    pageSettingsRef.current?.querySelector<HTMLDetailsElement>(
                      '.cms-publication-panel'
                    );
                  if (panel) panel.open = true;
                }}
              >
                <Globe size={14} aria-hidden="true" /> 發布
              </button>
            )}
            <button
              type="button"
              aria-label="頁面設定"
              title="頁面設定"
              popoverTarget="note-page-settings"
            >
              <MoreHorizontal size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        {trashConfirmation.dialog}
        <KeyboardViewport
          enabled={!pageLocked && !conflict && activeRef.current}
        />
        <CrossBlockSelection
          editor={editor}
          enabled={
            mode === 'visual' && !pageLocked && !conflict && activeRef.current
          }
          version={editorDocumentRef.current}
        />
        <CrossSelectionColorTrigger
          editor={editor}
          enabled={
            !selectionColors &&
            mode === 'visual' &&
            !pageLocked &&
            !conflict &&
            activeRef.current
          }
          version={editorDocumentRef.current}
          onOpen={openSelectionColors}
        />
        {selectionColors &&
          mode === 'visual' &&
          !pageLocked &&
          !conflict &&
          selectionColors.document === editorDocumentRef.current &&
          activeRef.current && (
            <SelectionColorPicker
              editor={editor}
              target={selectionColors}
              isCurrent={() =>
                selectionColors.document === editorDocumentRef.current &&
                activeRef.current &&
                selectionColors.input === inputVersionRef.current &&
                modeRef.current === 'visual' &&
                !pageLocked &&
                !conflict
              }
              onClose={() => setSelectionColors(null)}
            />
          )}
        {localDraftsOpen && (
          <LocalDraftsDialog
            key={requestedDraftKey ?? 'inventory'}
            store={drafts}
            pages={allPosts}
            workspaceId={workspaceId}
            workspaces={workspaces}
            activeKey={
              activeRef.current && draftPageRef.current
                ? draftKey(draftPageRef.current, draftSessionId)
                : undefined
            }
            prepare={async () => {
              if (
                dirtyRef.current ||
                pendingNoteSaveRef.current !== undefined ||
                mergeDraftRef.current !== undefined
              )
                await retainDraftBeforeSave(
                  writeDraftRef.current(latestMarkdownRef.current())
                );
            }}
            fallbackFocus={() => sidebarToggleRef.current?.focus()}
            requestedKey={requestedDraftKey}
            onResume={resumeLocalDraft}
            onClose={() => {
              setLocalDraftsOpen(false);
              setRequestedDraftKey(undefined);
            }}
          />
        )}
        {workspaceSettingsOpen &&
          workspaces.some((item) => item.id === workspaceId) && (
            <WorkspaceSettings
              workspace={
                workspaces.find((item) => item.id === workspaceId) as Workspace
              }
              preferences={preferences}
              initialPage={
                typeof workspaceSettingsOpen === 'string'
                  ? workspaceSettingsOpen
                  : undefined
              }
              onSaved={replaceWorkspace}
              onPagesAdded={refreshPages}
              onClose={() => setWorkspaceSettingsOpen(false)}
            />
          )}
        <NewWorkspaceDialog
          isOpen={newWorkspaceOpen}
          finance={FINANCE_APP}
          existingNames={workspaces.map((w) => w.name)}
          onClose={() => setNewWorkspaceOpen(false)}
          onCreated={async (newId) => {
            await loadPosts();
            switchWorkspace(newId);
          }}
        />
        <Suspense fallback={null}>
          <LeetCodeImportDialog
            isOpen={leetcodeImportOpen}
            workspaceId={workspaceId}
            onClose={() => setLeetCodeImportOpen(false)}
            onImported={async (newPath) => {
              await loadPosts();
              openFromSearch({ path: newPath });
            }}
          />
        </Suspense>
        <ExportBlueprintDialog
          isOpen={exportBlueprintOpen}
          workspaceId={workspaceId}
          workspaceName={
            workspaces.find((w) => w.id === workspaceId)?.name || workspaceId
          }
          onClose={() => setExportBlueprintOpen(false)}
        />
        <NotionImportDialog
          isOpen={notionImportOpen}
          workspaceId={workspaceId}
          onClose={() => setNotionImportOpen(false)}
          onImported={async () => {
            await loadPosts();
          }}
        />
        {trashNotice && (
          <section className="cms-trash-notice" aria-label="移到垃圾桶的結果">
            <p role="status">{trashNotice.message}</p>
            <MoveResults
              items={trashNotice.items}
              busy={trashBusy}
              onRetry={(items) => void retryTrash(items)}
            />
            {trashNotice.workspaces.map((id) => (
              <button
                type="button"
                key={id}
                onClick={() => openTrash('push', id)}
              >
                {trashNotice.workspaces.length === 1
                  ? '查看垃圾桶'
                  : `查看 ${workspaces.find((workspace) => workspace.id === id)?.name ?? id} 垃圾桶`}
              </button>
            ))}
            <button
              type="button"
              aria-label="關閉刪除提示"
              onClick={() => setTrashNotice(undefined)}
            >
              ×
            </button>
          </section>
        )}
        {purgeReport?.workspaceId === workspaceId && view !== 'trash' && (
          <PurgeResults
            report={purgeReport.report}
            busy={trashBusy}
            onRetry={(targets) => {
              void emptyTrash(targets.length, targets, true).then((result) => {
                if (result?.report) {
                  const next = result.report;
                  setPurgeReport((previous) => ({
                    workspaceId,
                    report:
                      previous?.workspaceId === workspaceId
                        ? mergeEmptyTrashResults(previous.report, next)
                        : next,
                  }));
                }
              });
            }}
          />
        )}
        {sidebarOpen && (
          <button
            className="cms-sidebar-backdrop"
            type="button"
            aria-label="關閉筆記導覽"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {view === 'library' && !activeRef.current && !selectedPath && (
          <Library
            pages={allPosts}
            workspaces={workspaces}
            visited={visited}
            sidebarSections={SIDEBAR_SECTIONS.map(({ id, label }) => ({
              key: id,
              label,
              visible: showInSidebar(id),
            }))}
            onSidebarChange={(key, visible) => {
              const next = sidebarSections(
                visible
                  ? sidebarHidden.filter((item) => item !== key)
                  : [...sidebarHidden, key]
              );
              // A workspace with its own sidebar items keeps them its own;
              // either way the sidebar changes at once.
              const own = currentWorkspace?.sidebarHidden;
              if (own && currentWorkspace)
                replaceWorkspace({ ...currentWorkspace, sidebarHidden: next });
              void (
                own
                  ? aiRequest<{ workspace: Workspace }>('workspaces/settings', {
                      id: workspaceId,
                      sidebarHidden: next,
                    }).then(({ workspace }) => replaceWorkspace(workspace))
                  : savePreferences({ sidebarHidden: next })
              ).catch((reason) => {
                if (own && currentWorkspace) replaceWorkspace(currentWorkspace);
                setError(
                  reason instanceof Error ? reason.message : String(reason)
                );
              });
            }}
            onOpen={(path) => void selectPost(path)}
            chats={visibleChats}
            onOpenChat={(id) => openChat(id)}
            onDeleteChat={(id) => void deleteChat(id)}
            initialTab={libraryTab}
            {...libraryActions}
          />
        )}
        {noLedger && (
          <section className="cms-empty-app" aria-label="帳本">
            <h1>還沒有帳本</h1>
            <p>帳本和筆記分開：建立一個帳本工作區來記錄帳戶、收支與投資。</p>
            <button type="button" onClick={() => setNewWorkspaceOpen(true)}>
              建立帳本
            </button>
          </section>
        )}
        {view === 'finance' &&
          !noLedger &&
          !activeRef.current &&
          !selectedPath && (
            <Suspense fallback={null}>
              <FinanceApp
                workspaceId={workspaceId}
                workspaceName={currentWorkspace?.name ?? workspaceId}
                standalone={FINANCE_APP}
                tab={financeTab}
                focusEntry={financeEntry}
                home={financeHome}
                onTab={(tab) => {
                  setFinanceTab(tab);
                  writeEntry(
                    { workspaceId, path: '', view: 'finance', tab },
                    'replace'
                  );
                }}
                onOpenPage={(path) => void selectPost(path)}
              />
            </Suspense>
          )}
        {view === 'trash' && !activeRef.current && !selectedPath && (
          <div className="cms-trash-workspace">
            <TrashView
              key={workspaceId}
              report={
                purgeReport?.workspaceId === workspaceId
                  ? purgeReport.report
                  : undefined
              }
              onReport={(report) => setPurgeReport({ workspaceId, report })}
              pages={allPosts.filter(
                (page) => page.workspaceId === workspaceId
              )}
              workspaceName={currentWorkspace?.name ?? workspaceId}
              onOpen={(page) => void selectPost(page.path)}
              onRestore={restorePage}
              onPurge={(page) => purgePage(page)}
              onEmpty={emptyTrash}
              onRetry={(targets) => emptyTrash(targets.length, targets, true)}
            />
            <TrashRecoveryPanel
              key={`recovery-${workspaceId}`}
              workspaceId={workspaceId}
              version={allPosts}
              onChanged={loadPosts}
              onOpen={(path) => void selectPost(path)}
            />
          </div>
        )}
        {view === 'tasks' && !activeRef.current && !selectedPath && (
          <TasksView
            workspaceId={workspaceId}
            workspaceName={currentWorkspace?.name ?? workspaceId}
            version={allPosts}
            onOpen={(task) =>
              void selectPost(task.path, { reveal: task.text }).catch((err) =>
                setError(err instanceof Error ? err.message : String(err))
              )
            }
          />
        )}
        {view === 'chat' && chatId && !activeRef.current && !selectedPath && (
          <Suspense fallback={null}>
            <ChatView
              chatId={chatId}
              version={chatVersion}
              workspaceId={workspaceId}
              workspaceName={currentWorkspace?.name ?? workspaceId}
              pages={allPosts}
              activePage={
                aiReturn &&
                allPosts.some(
                  (post) => post.id === aiReturn.id && !post.deletedAt
                )
                  ? {
                      id: aiReturn.id,
                      title: aiReturn.title,
                      path: allPosts.find((post) => post.id === aiReturn.id)
                        ?.path,
                    }
                  : null
              }
              onNewChat={() => void newChat()}
              onEscape={() => returnFromChat(false)}
              onCollapse={
                aiReturn &&
                allPosts.some(
                  (post) => post.id === aiReturn.id && !post.deletedAt
                )
                  ? () => returnFromChat(true)
                  : undefined
              }
              onOpenPage={openPageById}
              onChanged={() => void loadChats()}
              onPagesChanged={refreshChatPages}
              onOpenSettings={() => setServerSettingsOpen('ai')}
              onCreated={(id) => {
                setChatId(id);
                writeEntry(
                  { workspaceId, path: '', view: 'chat', chat: id },
                  'replace'
                );
                void loadChats();
              }}
              onDelete={(id) => void deleteChat(id)}
            />
          </Suspense>
        )}
        {view === 'notes' && (
          <LinkRenameRecoveryPanel
            key={workspaceId}
            workspaceId={workspaceId}
            version={allPosts}
            onOpen={(path) => {
              void selectPost(path);
            }}
          />
        )}
        {view === 'notes' && !activeRef.current && !selectedPath && (
          <section className="cms-workspace-home">
            <h1>{currentWorkspace?.name}</h1>
            <p>
              {publishingEnabled
                ? '在這裡撰寫與整理文章，準備好後再發布選定版本。草稿與子頁面不會自動公開。'
                : '記錄想法、整理文件。這個工作區的筆記保持私人。'}
            </p>
            <button
              type="button"
              disabled={saving || uploadingImages > 0}
              onClick={() => newPost()}
            >
              建立筆記
            </button>
            {unsavedNew.some((draft) => draft.workspaceId === workspaceId) && (
              <section
                className="cms-unsaved-drafts"
                aria-label="未儲存的新筆記"
              >
                <h2>未儲存的新筆記</h2>
                <p>這些內容尚未完成儲存確認，請還原草稿檢查或重試。</p>
                <ul>
                  {unsavedNew
                    .filter((draft) => draft.workspaceId === workspaceId)
                    .map((draft) => (
                      <li key={draft.key}>
                        <span>
                          <strong>
                            {String(draft.form.title || '未命名筆記')}
                          </strong>
                          <small>
                            {new Date(draft.updatedAt).toLocaleString('zh-TW')}
                            {' · '}
                            {draft.markdown.slice(0, 60) || '（空白）'}
                          </small>
                        </span>
                        <button
                          type="button"
                          onClick={() => restoreNewDraft(draft)}
                        >
                          繼續編輯
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm('刪除這份未儲存的草稿？'))
                              return;
                            void drafts
                              .delete(draft.key)
                              .then(refreshUnsavedNew);
                          }}
                        >
                          刪除
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
            {recentlyOpened.length > 0 && (
              <>
                <h2>最近開啟</h2>
                <div className="cms-recent-grid">
                  {recentlyOpened.map((page) => (
                    <button
                      className="cms-recent-page"
                      type="button"
                      key={page.id}
                      onClick={() => selectPost(page.path)}
                    >
                      <span className="cms-recent-icon">
                        {page.icon ? (
                          <span aria-hidden="true">{page.icon}</span>
                        ) : (
                          <FileText
                            size={26}
                            strokeWidth={1.4}
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <strong>{page.title}</strong>
                      <small>最近開啟</small>
                    </button>
                  ))}
                </div>
              </>
            )}
            <h2>最近編輯</h2>
            {catalogStatus === 'loading' && (
              <p role="status">正在讀取筆記清單…</p>
            )}
            {catalogStatus === 'failed' && (
              <aside
                className="cms-catalog-error"
                aria-label="筆記清單讀取失敗"
              >
                <p role="alert">
                  {catalogHasSnapshot
                    ? '筆記清單更新失敗，目前顯示上次成功讀取的內容。'
                    : '尚未讀取到筆記清單，無法判斷工作區是否為空。'}{' '}
                  {catalogError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setCatalogAttempt((attempt) => attempt + 1);
                  }}
                >
                  重新讀取筆記清單
                </button>
              </aside>
            )}
            {catalogStatus === 'ready' &&
              !posts.some((page) => !page.deletedAt) && (
                <p>
                  這個工作區還沒有筆記。可建立新筆記，或從其他工作區移入頁面。
                </p>
              )}
            <div className="cms-recent-grid">
              {[...posts]
                .filter((page) => !page.deletedAt)
                .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
                .slice(0, 8)
                .map((page) => (
                  <button
                    className="cms-recent-page"
                    type="button"
                    key={page.id}
                    onClick={() => selectPost(page.path)}
                  >
                    <span className="cms-recent-icon">
                      {page.icon ? (
                        <span aria-hidden="true">{page.icon}</span>
                      ) : (
                        <FileText
                          size={26}
                          strokeWidth={1.4}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <strong>{page.title}</strong>
                    <small>
                      {new Date(page.modifiedAt).toLocaleDateString('zh-TW')}{' '}
                      編輯
                    </small>
                  </button>
                ))}
            </div>
          </section>
        )}
        {error && !activeRef.current && !selectedPath && (
          <p className="cms-error" role="alert">
            {error}
          </p>
        )}
        {(activeRef.current || selectedPath) && (
          <Suspense fallback={null}>
            <AnnotationPanel
              tools={
                <DocumentTools
                  active="annotations"
                  onSelect={selectDocumentTool}
                />
              }
              key={`annotations:${form.workspaceId}:${selectedPost?.id ?? draftPageRef.current}`}
              open={annotationController.open}
              pageId={selectedPost?.id ?? draftPageRef.current ?? 'new'}
              workspaceId={form.workspaceId}
              markdown={markdown}
              format={mdxSession.current?.format ?? 'mdx'}
              values={form.annotations ?? []}
              savedValues={
                Array.isArray(selectedPost?.frontmatter?.annotations)
                  ? selectedPost.frontmatter.annotations
                  : []
              }
              disabled={Boolean(
                form.locked ||
                  selectedPost?.deletedAt ||
                  conflict ||
                  syntaxError ||
                  mergeDraft !== undefined ||
                  recoveryMode !== undefined
              )}
              saving={saving}
              saveError={error || undefined}
              request={annotationController.request}
              activeId={annotationController.activeId}
              onChange={(value) => {
                updateForm('annotations', value);
                // An explicit annotation save/action retries the shared queue.
                // Revision conflicts still require the normal conflict workflow.
                if (!conflict) {
                  setError('');
                  if (saveError && pendingNoteSaveRef.current !== undefined)
                    requestAnimationFrame(() => void saveRef.current());
                }
              }}
              onLocate={annotationController.locate}
              onReanchor={annotationController.beginReanchor}
              onClose={() => {
                annotationController.close();
                annotationTriggerRef.current?.focus();
              }}
            />
          </Suspense>
        )}
        {annotationController.message && (
          <p className="cms-annotation-message" role="status">
            {annotationController.message}
          </p>
        )}
        {annotationController.selection &&
          !selectionColors &&
          createPortal(
            <button
              type="button"
              className="cms-annotation-adder"
              style={{
                left: Math.max(
                  8,
                  Math.min(
                    annotationController.selection.rect.left,
                    window.innerWidth - 210
                  )
                ),
                top: Math.max(
                  8,
                  Math.min(
                    annotationController.selection.rect.bottom + 8,
                    window.innerHeight - 54
                  )
                ),
              }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => annotationController.start()}
            >
              {annotationController.reanchor
                ? '連結到這段原文'
                : '＋ 批注選取內容'}
            </button>,
            document.body
          )}
        {aiOpen && activeRef.current && (
          <aside className="cms-ai-drawer" aria-label="AI Agent 側欄">
            <Suspense fallback={null}>
              <ChatView
                chatId={aiDrawerChatId}
                version={chatVersion}
                workspaceId={workspaceId}
                workspaceName={currentWorkspace?.name ?? workspaceId}
                pages={allPosts}
                activePage={
                  selectedPost?.id
                    ? {
                        id: selectedPost.id,
                        title: form.title || selectedPost.title || '目前筆記',
                        path: selectedPost.path,
                      }
                    : null
                }
                activePageUnsaved={dirty || saving || conflict}
                getEditorDraft={chatEditorDraft}
                onEditorProposal={editorProposal}
                selection={aiSelection || undefined}
                onClearSelection={() => setAiSelection('')}
                drawer
                onClose={() => {
                  setAiOpen(false);
                  requestAnimationFrame(() => aiTriggerRef.current?.focus());
                }}
                onNewChat={() => setAiDrawerChatId(NEW_CHAT)}
                history={[...visibleChats].sort((a, b) =>
                  b.updatedAt.localeCompare(a.updatedAt)
                )}
                onSelectChat={setAiDrawerChatId}
                // One ✦ AI entry: the whole-article menu opens from the panel.
                onWholeArticle={
                  selectedPath &&
                  mode === 'visual' &&
                  !syntaxError &&
                  !conflict &&
                  !pageLocked
                    ? () => {
                        setAiOpen(false);
                        openInlineAi('menu', { document: true });
                      }
                    : undefined
                }
                onExpand={() => {
                  if (selectedPost?.id)
                    setAiReturn({
                      path: selectedPath,
                      id: selectedPost.id,
                      title: form.title || selectedPost.title || '目前筆記',
                    });
                  setAiOpen(false);
                  openChat(aiDrawerChatId);
                }}
                onOpenPage={openPageById}
                onChanged={() => void loadChats()}
                onPagesChanged={refreshChatPages}
                onOpenSettings={() => setServerSettingsOpen('ai')}
                onCreated={(id) => {
                  setAiDrawerChatId(id);
                  void loadChats();
                }}
                onDelete={(id) => {
                  void deleteChat(id);
                  if (aiDrawerChatId === id) setAiDrawerChatId(NEW_CHAT);
                }}
              />
            </Suspense>
          </aside>
        )}
        {inlineAi && mode === 'visual' && activeRef.current && (
          <InlineAi
            key={`${selectedPath}:${inlineAi.blockId}:${inlineAi.trigger}`}
            target={inlineAi}
            pageId={selectedPost?.id}
            pagePath={selectedPath || undefined}
            onRunStart={refreshInlineAi}
            pages={allPosts}
            canReplace={(() => {
              if (inlineAi.kind === 'document') return false;
              if (inlineAi.kind === 'blocks')
                return (inlineAi.blockIds ?? []).every((id) =>
                  Boolean(editor.getEditorValue()[id])
                );
              const block = editor.getEditorValue()[inlineAi.blockId];
              if (!block || !AI_EDITABLE_TYPES.has(block.type)) return false;
              if (inlineAi.kind === 'selection') return Boolean(inlineAi.range);
              return inlineAi.kind === 'block';
            })()}
            stale={markdown !== inlineAi.body}
            disabled={Boolean(
              pageLocked ||
                conflict ||
                syntaxError ||
                mergeDraft !== undefined ||
                recoveryMode !== undefined
            )}
            onApply={applyInlineAi}
            onSaveDraft={saveAiArticleDraft}
            onClose={closeInlineAi}
            onOpenSettings={() => {
              setInlineAi(null);
              setServerSettingsOpen('ai');
            }}
            onOpenPage={openPageById}
          />
        )}
        <div
          hidden={!activeRef.current && !selectedPath}
          className={
            [
              form.fullWidth ? 'note-full-width' : '',
              form.smallText ? 'note-small-text' : '',
              form.font ? `note-font-${form.font}` : '',
              form.locked ? 'note-locked' : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined
          }
        >
          {recoveryMode && (
            <section className="cms-save-notice" aria-label="本機草稿復原模式">
              <strong>已暫停寫回來源</strong>
              <span>
                {
                  {
                    missing: '來源檔案不存在，不會重建舊路徑。',
                    unbased:
                      '草稿缺少原始版本基準，不會沿用目前磁碟版本盲目儲存。',
                    moved: '來源已移到其他工作區，不會將草稿寫到新位置。',
                    trash: '來源在垃圾桶，不會自動還原或覆寫。',
                    unverified:
                      '無法核對原筆記來源，已暫停寫回；可比較版本或另存私人筆記。',
                  }[recoveryMode.reason]
                }
              </span>
              <span>
                目前編輯只保存到本機草稿；可比較後合併，或另存為新的私人筆記。
              </span>
              {saveError && <span>{saveError}</span>}
              <button
                type="button"
                disabled={saving}
                onClick={() => void readConflictVersion()}
              >
                比較版本
              </button>
              <button
                type="button"
                disabled={
                  saving ||
                  (isNoteRecoveryCopy(recoveryCopy) &&
                    Boolean(recoveryCopy.confirmed))
                }
                onClick={() => void recoverLocalCopy()}
              >
                {hasUnconfirmedRecoveryCopy(recoveryCopy)
                  ? '重試同一筆私人另存'
                  : '另存為私人筆記'}
              </button>
              {isNoteRecoveryCopy(recoveryCopy) && recoveryCopy.confirmed && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void openRecoveredCopy()}
                >
                  開啟私人復原筆記
                </button>
              )}
              {recoveryNotice && !conflictReview && (
                <p role="status">{recoveryNotice}</p>
              )}
            </section>
          )}
          {dirty && localDraft === 'failed' && (
            <div className="cms-save-notice" role="status">
              目前修改只在此分頁的記憶體中；關閉或重新整理可能遺失。請先儲存到伺服器，或複製內容備份。
            </div>
          )}
          {saveError && !offlineSave && !conflict && !recoveryMode && (
            <div
              className="cms-save-notice"
              role="alert"
              aria-label="待確認儲存"
            >
              <strong>待確認儲存</strong>
              <span>{saveError}</span>
              {retryableSave && (
                <span>
                  連線恢復或回到此頁時會自動核對原請求；目前內容仍保留在此裝置。
                </span>
              )}
              <span>
                {networkOnline
                  ? '可重試與伺服器核對原請求，再儲存後續修改。'
                  : '目前離線；連線恢復後可重試確認。'}
              </span>
              <button
                type="button"
                disabled={
                  saving ||
                  !isPendingNoteSave(pendingNoteSaveRef.current) ||
                  mergeDraft !== undefined ||
                  recoveryMode !== undefined
                }
                onClick={() => void saveRef.current()}
              >
                重試儲存
              </button>
              <button type="button" onClick={() => void readConflictVersion()}>
                比較版本
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyText(latestMarkdownRef.current()).catch(() =>
                    setSaveError('無法複製，請開啟原始碼自行備份；草稿仍保留。')
                  )
                }
              >
                複製目前內容
              </button>
            </div>
          )}
          {refreshError && (
            <div className="cms-save-notice" role="status">
              {refreshError}
              <button
                type="button"
                onClick={() =>
                  void loadPosts()
                    .then(() => setRefreshError(''))
                    .catch(() =>
                      setRefreshError(
                        '頁面清單仍無法更新；已確認的筆記儲存不受影響。'
                      )
                    )
                }
              >
                重新整理清單
              </button>
            </div>
          )}
          {error && (conflict || error !== saveError) && (
            <div className="cms-error">
              {error}
              {conflict && (
                <>
                  <button
                    type="button"
                    onClick={() => void readConflictVersion()}
                  >
                    比較版本
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void acceptDiskVersion()}
                  >
                    重新載入磁碟版本
                  </button>
                </>
              )}
            </div>
          )}

          {conflictReview &&
            (() => {
              const base =
                isNoteConflictSnapshot(baseSnapshotRef.current) &&
                baseSnapshotRef.current.revision === revisionRef.current
                  ? baseSnapshotRef.current
                  : undefined;
              const local = localConflictSnapshot();
              return (
                <NoteConflictReview
                  base={base}
                  local={local}
                  remote={
                    conflictReview.remote && snapshotOf(conflictReview.remote)
                  }
                  path={conflictReview.remote?.path}
                  busy={conflictReview.busy}
                  error={conflictReview.error}
                  onRefresh={() => void readConflictVersion()}
                  onClose={() => {
                    conflictReviewRequestRef.current++;
                    setConflictReview(null);
                  }}
                  actions={
                    <section aria-label="私人復原筆記">
                      <button
                        type="button"
                        disabled={
                          saving ||
                          conflictReview.busy ||
                          !conflictReview.remote ||
                          Boolean(conflictReview.remote.frontmatter.deletedAt)
                        }
                        onClick={prepareMerge}
                      >
                        {mergeDraft !== undefined ? '繼續合併提案' : '手動合併'}
                      </button>
                      <button
                        type="button"
                        disabled={
                          saving ||
                          conflictReview.busy ||
                          !conflictReview.remote ||
                          Boolean(conflictReview.remote.frontmatter.deletedAt)
                        }
                        onClick={() => void acceptDiskVersion()}
                      >
                        採用磁碟版本
                      </button>
                      {isNoteRecoveryCopy(recoveryCopy) &&
                      recoveryCopy.confirmed ? (
                        <>
                          <p>
                            已另存：{recoveryCopy.confirmed.title}
                            。原筆記的衝突尚未解決。
                          </p>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void openRecoveredCopy()}
                          >
                            開啟私人復原筆記
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            saving ||
                            (recoveryCopy !== undefined &&
                              !isNoteRecoveryCopy(recoveryCopy))
                          }
                          onClick={() => void recoverLocalCopy()}
                        >
                          {recoveryCopy === undefined
                            ? '另存本地內容為私人筆記'
                            : '重試另存私人筆記'}
                        </button>
                      )}
                      {recoveryNotice && <p role="status">{recoveryNotice}</p>}
                    </section>
                  }
                />
              );
            })()}

          {mergeDraft !== undefined && !mergeOpen && (
            <section className="cms-save-notice" aria-label="合併提案">
              <span>有尚未套用的合併提案，原內容暫停自動儲存。</span>
              <button
                type="button"
                onClick={() => {
                  conflictReviewRequestRef.current++;
                  setConflictReview(null);
                  setMergeOpen(true);
                }}
              >
                繼續合併提案
              </button>
            </section>
          )}
          {mergeOpen &&
            isNoteMergeDraft(mergeDraft) &&
            mergeDraft.pageId === draftPageRef.current && (
              <Suspense fallback={null}>
                <NoteMergeEditor
                  draft={mergeDraft}
                  busy={saving || uploadingImages > 0}
                  stored={mergeStoredId === mergeDraft.editId}
                  storageFailed={localDraft === 'failed'}
                  error={mergeError}
                  onChange={persistMergeProposal}
                  onApply={() => void applyMerge()}
                  onRefresh={() => void refreshMerge()}
                  onClose={() => setMergeOpen(false)}
                  onDiscard={discardMerge}
                />
              </Suspense>
            )}
          {mergeOpen &&
            mergeDraft !== undefined &&
            (!isNoteMergeDraft(mergeDraft) ||
              mergeDraft.pageId !== draftPageRef.current) && (
              <section className="cms-save-notice" role="alert">
                <p>合併提案格式或筆記身分不相容，已保留且不會自動套用。</p>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(JSON.stringify(mergeDraft, null, 2)).catch(
                      () => setMergeError('無法複製提案，請先備份目前內容。')
                    )
                  }
                >
                  複製提案備份
                </button>
                <button type="button" onClick={discardMerge}>
                  放棄合併提案
                </button>
                {mergeError && <p>{mergeError}</p>}
              </section>
            )}

          {syntaxError && (
            <div className="cms-error" role="alert">
              <strong>MDX 語法有誤，已暫停自動儲存。</strong>
              <pre>{syntaxError}</pre>
              <span>內容仍保留在編輯器；可切換原始碼修復。</span>
            </div>
          )}

          {form.cover && (
            <div className="cms-page-cover">
              {noteImageUrl(form.cover, selectedPath) ? (
                <img
                  src={noteImageUrl(form.cover, selectedPath) ?? ''}
                  alt=""
                />
              ) : (
                <span>封面圖片無法顯示：{form.cover}</span>
              )}
              <button
                type="button"
                className="cms-cover-change"
                disabled={Boolean(selectedPost?.deletedAt)}
                onClick={() => setDecorPicker('cover')}
              >
                更換封面
              </button>
            </div>
          )}
          <div className="cms-page-heading">
            {form.icon && (
              <button
                type="button"
                className="cms-page-icon-large"
                disabled={Boolean(selectedPost?.deletedAt)}
                aria-label={`更換頁面圖示（目前 ${form.icon}）`}
                onClick={() => setDecorPicker('icon')}
              >
                {form.icon}
              </button>
            )}
            <div className="cms-page-affordances">
              {!form.icon && (
                <button
                  type="button"
                  disabled={Boolean(selectedPost?.deletedAt)}
                  onClick={() => setDecorPicker('icon')}
                >
                  <Smile size={14} aria-hidden="true" /> 新增圖示
                </button>
              )}
              {!form.cover && (
                <button
                  type="button"
                  disabled={Boolean(selectedPost?.deletedAt)}
                  onClick={() => setDecorPicker('cover')}
                >
                  <ImageIcon size={14} aria-hidden="true" /> 新增封面
                </button>
              )}
              {!splitList(form.tags).length && (
                <button
                  type="button"
                  disabled={Boolean(
                    pageLocked || conflict || selectedPost?.deletedAt
                  )}
                  onClick={() => setTagPickerOpen(true)}
                >
                  <TagIcon size={14} aria-hidden="true" /> 新增標籤
                </button>
              )}
              <button type="button" popoverTarget="note-page-settings">
                <MoreHorizontal size={14} aria-hidden="true" /> 頁面資訊
              </button>
            </div>
            {decorPicker === 'icon' && !selectedPost?.deletedAt && (
              <IconPicker
                value={form.icon ?? ''}
                onPick={(icon) => {
                  updateForm('icon', icon);
                  setDecorPicker(null);
                }}
                onClose={() => setDecorPicker(null)}
              />
            )}
            {decorPicker === 'cover' && !selectedPost?.deletedAt && (
              <CoverPicker
                value={form.cover ?? ''}
                canUpload={Boolean(selectedPath)}
                onPick={(cover) => {
                  updateForm('cover', cover);
                  setDecorPicker(null);
                }}
                onUpload={async (file) => {
                  const image = await uploadImage(file);
                  updateForm('cover', image.url);
                  setDecorPicker(null);
                }}
                onClose={() => setDecorPicker(null)}
              />
            )}
            <textarea
              ref={titleRef}
              rows={1}
              className="cms-note-title"
              aria-label="筆記標題"
              spellCheck={preferences.spellcheck}
              value={form.title}
              placeholder="未命名筆記"
              readOnly={Boolean(form.locked || selectedPost?.deletedAt)}
              onChange={(event) => updateForm('title', event.target.value)}
            />
            <NoteTags
              key={selectedPath}
              tags={splitList(form.tags)}
              suggestions={allTags}
              sourceKey={JSON.stringify([form.title, markdown])}
              getSource={() => ({
                title: currentRef.current.form.title,
                markdown: latestMarkdownRef.current(),
                workspaceId: currentRef.current.form.workspaceId,
              })}
              disabled={Boolean(pageLocked || conflict)}
              open={tagPickerOpen}
              onClose={() => setTagPickerOpen(false)}
              onOpen={() => setTagPickerOpen(true)}
              onChange={(tags) => updateForm('tags', tags.join(', '))}
            />
          </div>
          <div
            ref={pageSettingsRef}
            id="note-page-settings"
            popover="auto"
            role="dialog"
            className="cms-page-settings"
            aria-label="頁面設定"
          >
            <div className="cms-settings-heading">
              <strong>頁面設定</strong>
              <button
                type="button"
                aria-label="關閉頁面設定"
                popoverTarget="note-page-settings"
                popoverTargetAction="hide"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {selectedPath && (
              <MovePage
                workspaces={workspaces}
                current={workspaceId}
                disabled={
                  saving || conflict || Boolean(selectedPost?.deletedAt)
                }
                onMove={(target) => void moveToWorkspace(target)}
              />
            )}
            <OfflinePageControl
              key={selectedPost?.id}
              id={selectedPost?.id}
              revision={revisionRef.current}
              disabled={
                dirty || saving || conflict || Boolean(selectedPost?.deletedAt)
              }
            />
            <fieldset
              className="cms-layout-settings"
              disabled={Boolean(selectedPost?.deletedAt)}
            >
              <legend>版面</legend>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(form.fullWidth)}
                  onChange={(event) =>
                    updateForm('fullWidth', event.target.checked)
                  }
                />
                全寬
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(form.smallText)}
                  onChange={(event) =>
                    updateForm('smallText', event.target.checked)
                  }
                />
                小字
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(form.template)}
                  onChange={(event) =>
                    updateForm('template', event.target.checked)
                  }
                />
                設為範本
              </label>
              {!form.template && selectedPath && (
                <button
                  type="button"
                  className="cms-save-as-template"
                  disabled={saving || conflict}
                  onClick={() => void saveAsTemplate()}
                >
                  另存為範本
                </button>
              )}
              {form.template && (
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(form.dailyTemplate)}
                    onChange={(event) =>
                      updateForm('dailyTemplate', event.target.checked)
                    }
                  />
                  用於每日筆記
                </label>
              )}
              {form.template && (
                <TemplateScope
                  own={form.workspaceId}
                  value={form.templateWorkspaces ?? []}
                  workspaces={workspaces}
                  feature={templateFeature(selectedPost?.frontmatter)}
                  onChange={(next) => updateForm('templateWorkspaces', next)}
                />
              )}
              <label>
                <input
                  type="checkbox"
                  checked={Boolean(form.locked)}
                  onChange={(event) =>
                    updateForm('locked', event.target.checked)
                  }
                />
                鎖定頁面
              </label>
              <div
                className="cms-font-choice"
                role="radiogroup"
                aria-label="字型"
              >
                {(
                  [
                    ['', '預設', 'Ag'],
                    ['serif', '襯線', 'Ag'],
                    ['mono', '等寬', 'Ag'],
                  ] as const
                ).map(([value, label, sample]) => (
                  <button
                    key={value || 'default'}
                    type="button"
                    role="radio"
                    aria-checked={(form.font ?? '') === value}
                    className={value ? `note-font-${value}` : ''}
                    onClick={() => updateForm('font', value)}
                  >
                    <span aria-hidden="true">{sample}</span>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <section className="cms-stats-bar" aria-label="Post stats">
              <strong>
                私人工作版本
                {selectedPost?.published ? ' · Blog 已有匯出版本' : ''}
              </strong>
              <span>約 {stats.minutes} 分鐘</span>
              <span>{stats.words} 字</span>
              <span>{stats.chars} 字元</span>
              {selectedStats && (
                <span role="status">
                  選取 {selectedStats.words} 字・{selectedStats.chars} 字元
                </span>
              )}
              <span>{stats.headings} headings</span>
              <span>{stats.codeBlocks} code blocks</span>
              <span className="cms-stats-file">
                {selectedPost?.path ?? 'New draft'}
              </span>
            </section>

            <details className="cms-metadata">
              <summary>筆記屬性</summary>
              <fieldset
                className="cms-form cms-readonly-fields"
                disabled={Boolean(selectedPost?.deletedAt)}
              >
                <label className="wide">
                  <span>標題</span>
                  <input
                    value={form.title}
                    onChange={(event) => {
                      updateForm('title', event.target.value);
                    }}
                  />
                </label>
                <label>
                  <span>父頁面</span>
                  <select
                    value={form.parentId}
                    onChange={(event) =>
                      updateForm('parentId', event.target.value)
                    }
                  >
                    <option value="">工作區根目錄</option>
                    {posts
                      .filter(
                        (post) => post.path !== selectedPath && !post.deletedAt
                      )
                      .map((post) => (
                        <option key={post.id} value={post.id}>
                          {post.title}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  <span>排序（較小在前）</span>
                  <input
                    type="number"
                    value={form.order}
                    onChange={(event) =>
                      updateForm('order', Number(event.target.value))
                    }
                  />
                </label>
                <label className="wide">
                  <span>筆記摘要</span>
                  <input
                    value={form.description}
                    onChange={(event) =>
                      updateForm('description', event.target.value)
                    }
                  />
                </label>
                <datalist id="cms-categories">
                  {allCategories.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </fieldset>
            </details>

            <fieldset
              className="cms-authorship-settings"
              disabled={Boolean(pageLocked || conflict)}
              aria-describedby="note-authorship-help"
            >
              <legend>寫作宣告</legend>
              <label>
                <input
                  type="checkbox"
                  checked={declaresNotByAi(form.notByAi)}
                  onChange={(event) =>
                    // Declared is the default (no field); opting out writes false.
                    updateForm('notByAi', event.target.checked ? null : false)
                  }
                />
                本文符合 Not By AI 人工作品規則
              </label>
              <p id="note-authorship-help">
                預設所有文章皆為作者親自撰寫：至少 90% 內容由人創作，AI
                未決定核心意義或創作方向。若某篇不符合，取消勾選即可排除。
                儲存只更新私人筆記；重新發布後才更新公開版本的宣告。
                <a
                  href="https://notbyai.fyi/not-by-ai-90-rule"
                  target="_blank"
                  rel="noreferrer"
                >
                  閱讀 Not By AI 規則
                </a>
              </p>
              {form.notByAi != null && typeof form.notByAi !== 'boolean' && (
                <p role="status">
                  此文件使用尚未支援的宣告格式，已保留原值，不視為已確認。
                  勾選後才會改用目前的宣告格式。
                </p>
              )}
            </fieldset>

            <button type="button" onClick={() => openInsights('annotations')}>
              開啟個人批注
            </button>
            <button type="button" onClick={() => openInsights('summary')}>
              編輯對外摘要
            </button>
            {selectedPath && (publishingEnabled || selectedPost?.published) && (
              <PublicationPanel
                key={selectedPath}
                onPublicationState={refreshPublication}
                path={selectedPath}
                revision={revisionRef.current || ''}
                title={form.title}
                description={form.description}
                tags={form.tags}
                markdown={markdown}
                annotations={form.annotations}
                notByAi={declaresNotByAi(form.notByAi)}
                annotationDisabled={Boolean(
                  form.locked ||
                    conflict ||
                    syntaxError ||
                    selectedPost?.deletedAt
                )}
                onAnnotationsChange={(values) =>
                  updateForm('annotations', values)
                }
                summaryReviewRequired={
                  summaryState !== 'empty' && summaryState !== 'current'
                }
                onReviewSummary={() =>
                  updateForm(
                    'aiSummarySource',
                    summaryProvenance(markdown, form.aiSummary ?? '')
                  )
                }
                onEditSummary={() => openInsights('summary')}
                canPublish={publishingEnabled}
                blocked={
                  dirty ||
                  saving ||
                  conflict ||
                  Boolean(syntaxError) ||
                  Boolean(selectedPost?.deletedAt)
                }
                onChanged={loadPosts}
              />
            )}

            <details className="cms-metadata">
              <summary>頁面連結</summary>
              <div className="cms-form">
                <label>
                  <span>插入頁面連結</span>
                  <select
                    aria-label="插入頁面連結"
                    disabled={Boolean(selectedPost?.deletedAt)}
                    value=""
                    onChange={(event) => {
                      const page = allPosts.find(
                        (post) => post.id === event.target.value
                      );
                      if (page) {
                        if (mode === 'visual') {
                          editor.insertBlock('Paragraph', {
                            focus: true,
                            elements: editor.y('paragraph', {
                              children: [
                                editor.y.inline('link', {
                                  props: { url: `page:${page.id}` },
                                  children: [editor.y.text(page.title)],
                                }),
                              ],
                            }),
                          });
                        } else
                          insertSnippet(
                            `[${page.title.replace(/[[\]]/g, '')}](page:${page.id})`
                          );
                      }
                    }}
                  >
                    <option value="">選擇頁面…</option>
                    {allPosts
                      .filter((post) => !post.deletedAt)
                      .map((post) => (
                        <option key={post.id} value={post.id}>
                          {post.title}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </details>
            <div className="cms-settings-actions">
              {' '}
              {selectedPost && !selectedPost.deletedAt && (
                <>
                  <button
                    type="button"
                    disabled={dirty || saving || conflict}
                    onClick={() =>
                      void downloadNotesExport(selectedPost.id, 'mdx')
                    }
                  >
                    匯出 MDX
                  </button>
                  <button
                    type="button"
                    disabled={dirty || saving || conflict}
                    onClick={() => void downloadNotesExport(selectedPost.id)}
                  >
                    匯出頁面與附件 Zip
                  </button>
                  <button
                    type="button"
                    disabled={dirty || saving || conflict}
                    onClick={() =>
                      window.open(
                        `/preview?page=${encodeURIComponent(selectedPost.id)}`,
                        '_blank',
                        'noopener'
                      )
                    }
                  >
                    列印／儲存 PDF
                  </button>
                </>
              )}
              {selectedPath && (
                <button
                  type="button"
                  disabled={dirty || saving || restoreBusy}
                  onClick={async () => {
                    try {
                      if (selectedPost?.deletedAt)
                        await restorePage(selectedPost);
                      else if (selectedPost)
                        await trashSelectedPages([selectedPost]);
                    } catch (err) {
                      setError(errorText(err));
                    }
                  }}
                >
                  {selectedPost?.deletedAt ? '還原為私人筆記' : '移至垃圾桶'}
                </button>
              )}
              <button
                type="button"
                onClick={savePost}
                disabled={!canSave || saving || conflict}
              >
                儲存
              </button>
            </div>
          </div>
          <div
            ref={insightsRef}
            id="note-insights"
            popover="auto"
            role="dialog"
            aria-label="對外摘要"
            className="cms-page-settings cms-insights"
          >
            <div className="cms-settings-heading">
              <strong>對外摘要</strong>
              <button
                type="button"
                aria-label="關閉對外摘要"
                popoverTarget="note-insights"
                popoverTargetAction="hide"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <PublicSummaryPanel
              key={`${form.workspaceId}:${selectedPost?.id ?? selectedPath ?? 'new'}`}
              pageId={selectedPost?.id ?? selectedPath ?? 'new'}
              workspaceId={form.workspaceId}
              path={selectedPath ?? undefined}
              revision={revisionRef.current}
              markdown={markdown}
              blocked={
                dirty || saving || Boolean(conflict) || Boolean(syntaxError)
              }
              disabled={Boolean(
                form.locked || selectedPost?.deletedAt || conflict
              )}
              aiSummary={form.aiSummary ?? ''}
              summarySource={form.aiSummarySource}
              onSummaryChange={(value, kind = 'manual') => {
                setForm((current) => ({
                  ...current,
                  aiSummary: value,
                  aiSummarySource: value.trim()
                    ? summaryProvenance(markdown, value, kind)
                    : null,
                }));
                setDirty(true);
              }}
              onRestoreSummary={(value, source) => {
                setForm((current) => ({
                  ...current,
                  aiSummary: value,
                  aiSummarySource: source ?? null,
                }));
                setDirty(true);
              }}
              onOpenSettings={() => setServerSettingsOpen('ai')}
            />
          </div>
          {selectedPost?.deletedAt && (
            <div className="cms-trash-banner" role="status">
              <span>
                這一頁在垃圾桶中
                {trashedWith(selectedPost)
                  ? `（含 ${trashedWith(selectedPost)} 個子頁面）`
                  : ''}
                ，還原後才能編輯。
              </span>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => void restorePage(selectedPost)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                {restoreBusy ? '正在還原…' : '還原'}
              </button>
              <button
                type="button"
                className="danger"
                disabled={restoreBusy}
                onClick={() => void purgePage(selectedPost)}
              >
                <Trash2 size={14} aria-hidden="true" /> 永久刪除
              </button>
            </div>
          )}
          <fieldset
            className="cms-document-fieldset"
            disabled={Boolean(selectedPost?.deletedAt)}
          >
            {!form.template &&
              !form.locked &&
              !markdown.trim() &&
              availableTemplates.length > 0 && (
                <div
                  className="cms-template-picker"
                  role="group"
                  aria-label="從範本開始"
                >
                  <span>從範本開始：</span>
                  {availableTemplates.map((page) => (
                    <button
                      key={page.id}
                      type="button"
                      onClick={() => void applyTemplate(page)}
                    >
                      {page.icon ? (
                        <span aria-hidden="true">{page.icon}</span>
                      ) : (
                        <FileText size={14} aria-hidden="true" />
                      )}
                      {page.title || '未命名範本'}
                    </button>
                  ))}
                </div>
              )}
            {form.template && (
              <p className="cms-template-notice" role="status">
                這是範本。空白頁面可以從它開始；
                <code>{'<TemplateValue name="date" />'}</code>
                等欄位（輸入「/範本」插入）會在套用時填入。
              </p>
            )}
            {form.locked && !selectedPost?.deletedAt && (
              <p className="cms-locked-notice" role="status">
                此頁已鎖定，避免不小心修改。
                <button
                  type="button"
                  onClick={() => updateForm('locked', false)}
                >
                  解除鎖定
                </button>
              </p>
            )}
            {draftNotice && dirty && (
              <p className="cms-draft-notice" role="status">
                {draftNotice}，目前修改尚未完成儲存確認。
              </p>
            )}
            {draftOffer && (
              <div className="cms-draft-offer" role="alert">
                <p>
                  {draftOffer.comparison ? (
                    <>
                      這台裝置在{' '}
                      {new Date(draftOffer.draft.updatedAt).toLocaleString(
                        'zh-TW'
                      )}{' '}
                      有一份還沒存到伺服器的修改。
                      <span className="cms-draft-offer-summary">
                        草稿：{describeChanges(draftOffer.comparison.yours)}
                        {draftOffer.comparison.theirs &&
                          `；之後伺服器上：${describeChanges(draftOffer.comparison.theirs)}`}
                        {draftOffer.comparison.theirs &&
                          (draftOffer.comparison.merged
                            ? '。兩邊改的是不同地方，可以直接合併。'
                            : '。兩邊改到同一處，請先比較再決定。')}
                      </span>
                    </>
                  ) : (
                    <>
                      此頁有{' '}
                      {new Date(draftOffer.draft.updatedAt).toLocaleString(
                        'zh-TW'
                      )}{' '}
                      的本機草稿可還原或檢查。
                      {draftOffer.draft.retained &&
                        ' 這是採用磁碟版本前保留的內容，只有選擇還原才會載入。'}
                      {draftOffer.stale &&
                        ' 伺服器版本在草稿之後已變更，還原後儲存會先要求處理衝突。'}
                    </>
                  )}
                  {draftOffer.others > 0 &&
                    ` 另有 ${draftOffer.others} 份其他分頁的草稿。`}
                </p>
                {draftOffer.comparison && (
                  <button
                    type="button"
                    onClick={() => setDraftCompareOpen(true)}
                  >
                    比較差異
                  </button>
                )}
                {draftOffer.comparison?.merged && (
                  <button type="button" onClick={mergeOfferedDraft}>
                    合併到最新版本
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (draftOffer.draft.offlineEdit !== undefined) {
                      setRequestedDraftKey(draftOffer.draft.key);
                      setLocalDraftsOpen(true);
                    } else applyDraft(draftOffer.draft, true);
                  }}
                >
                  還原草稿
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      draftOffer.draft.retained &&
                      !window.confirm(
                        '確定捨棄這份保留的本地草稿與待確認請求？已另存的私人筆記不會被刪除。'
                      )
                    )
                      return;
                    if (await drafts.deleteIf(draftOffer.draft))
                      setDraftOffer(null);
                    else
                      setError(
                        '草稿已在其他地方更新，未捨棄；請重新讀取後檢查。'
                      );
                  }}
                >
                  捨棄草稿
                </button>
              </div>
            )}
            {draftOffer?.comparison && draftCompareOpen && (
              <DraftCompareDialog
                comparison={draftOffer.comparison}
                savedAt={draftOffer.draft.updatedAt}
                onClose={() => setDraftCompareOpen(false)}
                onMerge={
                  draftOffer.comparison.merged ? mergeOfferedDraft : undefined
                }
                onRestore={() => {
                  setDraftCompareOpen(false);
                  applyDraft(draftOffer.draft, true);
                }}
                onDiscard={async () => {
                  setDraftCompareOpen(false);
                  if (await drafts.deleteIf(draftOffer.draft))
                    setDraftOffer(null);
                  else
                    setError(
                      '草稿已在其他地方更新，未捨棄；請重新讀取後檢查。'
                    );
                }}
              />
            )}
            {selectedPost?.frontmatter?.database ? (
              <DatabaseView
                databaseId={selectedPost.id}
                version={allPosts}
                onOpenRow={(row) => void selectPost(row.path)}
                coverUrl={(cover, path) => noteImageUrl(cover, path)}
                databases={allPosts
                  .filter(
                    (page) => page.frontmatter?.database && !page.deletedAt
                  )
                  .map((page) => ({
                    id: page.id,
                    title: page.title,
                    workspaceId: page.workspaceId,
                  }))}
                templates={availableTemplates.map((page) => ({
                  id: page.id,
                  title: page.title,
                }))}
              />
            ) : null}
            {(() => {
              const parent = selectedPost?.parentId
                ? allPosts.find((page) => page.id === selectedPost.parentId)
                : undefined;
              return parent?.frontmatter?.database && selectedPost ? (
                <RowProperties
                  databaseId={parent.id}
                  pageId={selectedPost.id}
                  version={allPosts}
                  revision={() => revisionRef.current}
                  beforeWrite={async () => {
                    if (dirty) await saveRef.current();
                  }}
                  onSaved={(next) => {
                    revisionRef.current = next;
                  }}
                />
              ) : null;
            })()}
            {/* Source mode is only the starting state until a note is open;
                an empty source pane must not flash before the visual editor.
                A new, still empty note can use source mode. */}
            <section
              className="cms-editor-panel"
              hidden={
                mode === 'markdown' &&
                (!activeRef.current || selectionLoadingRef.current !== 0) &&
                !selectedPath &&
                !markdown
              }
            >
              <div className="cms-editor-header" hidden={mode !== 'markdown'}>
                <div className="cms-editor-tools" hidden={mode !== 'markdown'}>
                  {mode === 'markdown' && (
                    <div
                      className="cms-view-toggle"
                      role="group"
                      aria-label="Markdown view"
                    >
                      {(['write', 'split', 'preview'] as MarkdownView[]).map(
                        (item) => (
                          <button
                            key={item}
                            type="button"
                            className={markdownView === item ? 'active' : ''}
                            onClick={() => setMarkdownView(item)}
                          >
                            {
                              { write: '編輯', split: '分割', preview: '預覽' }[
                                item
                              ]
                            }
                          </button>
                        )
                      )}
                    </div>
                  )}
                  <details
                    className="cms-source-tools"
                    hidden={markdownView === 'preview'}
                  >
                    <summary>格式與插入</summary>
                    <div className="cms-source-tool-content">
                      <div className="cms-format-bar">
                        <button
                          type="button"
                          onClick={() => wrapSelection('**', '**', 'bold text')}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => wrapSelection('`', '`', 'code')}
                        >
                          Code
                        </button>
                        <button type="button" onClick={insertHeading}>
                          H2
                        </button>
                        <button type="button" onClick={insertLink}>
                          Link
                        </button>
                        <button type="button" onClick={openImagePicker}>
                          <ImageIcon aria-hidden="true" size={14} />
                          Image
                        </button>
                      </div>
                      <div className="cms-snippets">
                        {OK_SNIPPETS.map((snippet) => (
                          <button
                            key={snippet.label}
                            type="button"
                            onClick={() => insertSnippet(snippet.value)}
                          >
                            {snippet.label}
                          </button>
                        ))}
                      </div>{' '}
                    </div>
                  </details>
                </div>
              </div>

              <div className="cms-editor-status">
                {mode === 'markdown' && <span>{markdownView}</span>}
                {selectedPost && (
                  <>
                    <span>
                      建立{' '}
                      {selectedPostDates?.created
                        ? new Date(
                            selectedPostDates.created
                          ).toLocaleDateString('zh-TW')
                        : '—'}
                    </span>
                    <span>
                      最後更新{' '}
                      {new Date(
                        selectedPostDates?.updated ?? selectedPost.modifiedAt
                      ).toLocaleDateString('zh-TW')}
                    </span>
                  </>
                )}
                <span>約 {stats.minutes} 分鐘</span>
                <span>{stats.words} 字</span>
                <span>{stats.chars} 字元</span>
                {selectedStats && (
                  <span role="status">
                    選取 {selectedStats.words} 字・{selectedStats.chars} 字元
                  </span>
                )}
                {mode === 'markdown' && <span>Cmd/Ctrl+S saves</span>}
                {uploadingImages > 0 && <span>Uploading images...</span>}
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept={IMAGE_PICKER_ACCEPT}
                aria-label="上傳圖片"
                multiple
                className="cms-file-input"
                onChange={handleImageInputChange}
              />

              <div
                className={
                  mode === 'visual' ? 'cms-editor visible' : 'cms-editor'
                }
                onKeyDownCapture={handleYooptaKeyDown}
                onCompositionStart={(event) => {
                  const target =
                    event.target instanceof HTMLElement ? event.target : null;
                  if (
                    !target?.closest('.yoopta-slate') ||
                    target.closest('input,textarea,select,.cm-editor')
                  )
                    return;
                  // Yoopta's placeholder only sees committed text; hide it under the IME's.
                  event.currentTarget.toggleAttribute('data-composing', true);
                  ime.current.start();
                  closeYooptaSlash();
                  imeLinkMenu.current.keep(pageLinkMenuRef.current);
                  setLinkMenu(null);
                }}
                onCompositionEnd={(event) => {
                  event.currentTarget.removeAttribute('data-composing');
                  const target =
                    event.target instanceof HTMLElement ? event.target : null;
                  if (
                    !target?.closest('.yoopta-slate') ||
                    target.closest('input,textarea,select,.cm-editor')
                  )
                    return;
                  const version = ime.current.end();
                  // Let Slate commit the final text before reading any triggers.
                  requestAnimationFrame(() => {
                    if (!ime.current.finish(version)) return;
                    const held = imeLinkMenu.current.take();
                    if (!target.isConnected) return;
                    // Chinese typed into an open picker filters it; without
                    // this it would only reopen right after a typed bracket.
                    if (held) pageLinkMenuRef.current = held;
                    syncPageLinkMenuRef.current(true);
                    const before = textBeforeCaret();
                    const slash = before.lastIndexOf('/');
                    if (slash >= 0 && slashOpensAfter(before.slice(0, slash)))
                      openYooptaSlash(
                        target,
                        before.slice(slash + 1).trimStart()
                      );
                  });
                }}
                onBlurCapture={(event) => {
                  if (
                    (ime.current.active || ime.current.settling) &&
                    !event.currentTarget.contains(
                      event.relatedTarget as Node | null
                    )
                  ) {
                    ime.current.cancel();
                    imeLinkMenu.current.take();
                  }
                }}
                onMouseDownCapture={(event) => {
                  // Upstream rectangle selection also starts on right-click.
                  if (event.button !== 0) {
                    event.stopPropagation();
                    return;
                  }
                  const target =
                    event.target instanceof Element ? event.target : null;
                  if (
                    event.button === 0 &&
                    target?.closest('.cms-context-surface') &&
                    !target.closest('.yoopta-editor') &&
                    editor.path.selected?.length
                  )
                    editor.setPath({ current: null, selected: null });
                }}
                onDragOver={handleEditorDragOver}
                onDragLeave={handleEditorDragLeave}
                onDropCapture={handleEditorDrop}
                onPasteCapture={handleEditorPaste}
              >
                {draggingImage && (
                  <div className="cms-drop-overlay">放開以上傳圖片</div>
                )}
                {uploadingImages > 0 && (
                  <p className="cms-image-upload-status" role="status">
                    圖片上傳中…
                  </p>
                )}
                <div className="cms-mobile-edit-actions">
                  <MobileEditHistory
                    editor={editor}
                    disabled={Boolean(
                      form.locked || selectedPost?.deletedAt || conflict
                    )}
                  />
                  <details className="cms-block-tools">
                    <summary aria-label="區塊工具" title="新增區塊與歷史">
                      <Plus size={18} aria-hidden="true" />
                      <span className="cms-mobile-insert-label">新增區塊</span>
                    </summary>
                    <div className="cms-knowledge-insert">
                      <button type="button" onClick={() => editor.undo()}>
                        撤銷
                      </button>
                      <button type="button" onClick={() => editor.redo()}>
                        重做
                      </button>
                      {Object.entries(KNOWLEDGE_SNIPPETS)
                        .filter(
                          ([type]) =>
                            type !== 'ExcerptBoundary' ||
                            !excerptBoundaryPresent
                        )
                        .map(([type, source]) => (
                          <button
                            key={type}
                            type="button"
                            onClick={(event) => {
                              if (
                                type === 'ExcerptBoundary' &&
                                hasExcerptBoundaryBlock(editor.getEditorValue())
                              )
                                return;
                              const block = Object.values(
                                loadMdx(
                                  type === 'ExcerptBoundary'
                                    ? excerptBoundary(
                                        selectedPath?.endsWith('.md')
                                          ? 'md'
                                          : 'mdx'
                                      )
                                    : source,
                                  type === 'ExcerptBoundary' &&
                                    selectedPath?.endsWith('.md')
                                    ? 'md'
                                    : 'mdx'
                                ).value
                              )[0];
                              editor.insertBlock(block.type, {
                                focus: true,
                                blockData: { value: block.value },
                              });
                              event.currentTarget
                                .closest('details')
                                ?.removeAttribute('open');
                            }}
                          >
                            {SNIPPET_ITEMS[type]?.title ?? 'MDX 區塊'}
                          </button>
                        ))}
                    </div>
                  </details>
                </div>
                <FileUploadContext.Provider value={uploadFile}>
                  <ImageUploadContext.Provider value={replaceImageFile}>
                    <ImageBlockFilesContext.Provider value={fillImageBlock}>
                      <PagePathContext.Provider
                        value={
                          selectedPath ||
                          `${workspaceDirectories ? `${form.workspaceId}/` : ''}${form.slug}.mdx`
                        }
                      >
                        <EditorContextMenu
                          key={`${selectedPath}:${mode}`}
                          editor={editor}
                          pages={sourcePageLinks}
                          onAi={openScopedAi}
                          xPostUrl={xPostTargetUrl}
                          onXCard={(scope) => void convertXPostCard(scope)}
                          onAnnotate={(scope) =>
                            annotationController.start(scope)
                          }
                          getBlockSource={(id) => {
                            const block = editor.getEditorValue()[id];
                            if (!block || !mdxSession.current)
                              throw new Error('Block unavailable');
                            return saveMdx(
                              { [id]: block },
                              mdxSession.current,
                              (blocks) =>
                                yooptaMarkdown.serialize(editor, blocks)
                            ).trim();
                          }}
                        >
                          {/* Linked database views inside the page use the app's data. */}
                          <DatabaseHost.Provider value={databaseHost}>
                            {/* Drag a block (or the selected blocks) by its ⋮⋮ handle. */}
                            <BlockDndContext editor={editor} enableMultiDrag>
                              {/* Clicking below the last block starts a line there. */}
                              <div
                                className="cms-editor-surface"
                                spellCheck={preferences.spellcheck}
                                onMouseDown={(event) =>
                                  handleTailClick(
                                    event,
                                    editor,
                                    event.currentTarget
                                  )
                                }
                              >
                                <YooptaEditor
                                  key={`${editorDocumentRef.current}:${pageLocked ? 'readonly' : 'editable'}`}
                                  editor={editor}
                                  // Yoopta focuses the body whenever this turns true (e.g. opening a page),
                                  // which stole focus from the title; like Notion, nothing is focused on open.
                                  autoFocus={false}
                                  renderBlock={({
                                    children,
                                    blockId,
                                  }: {
                                    children: ReactNode;
                                    blockId: string;
                                  }) => (
                                    <SortableBlock id={blockId} useDragHandle>
                                      <div
                                        className="cms-block-interaction"
                                        onPointerDownCapture={(event) => {
                                          editorPointerType.current =
                                            event.pointerType;
                                        }}
                                        onMouseDown={(event) =>
                                          beginEditorTextDrag(
                                            event,
                                            editor,
                                            editorPointerType.current
                                          )
                                        }
                                      >
                                        <TouchBlockMenu blockId={blockId} />
                                        {annotationController.markers.get(
                                          blockId
                                        )?.length ? (
                                          <button
                                            type="button"
                                            className="cms-annotation-badge"
                                            aria-label={`查看此段 ${annotationController.markers.get(blockId)?.length} 則批注`}
                                            onMouseDown={(event) =>
                                              event.stopPropagation()
                                            }
                                            onClick={() =>
                                              annotationController.locate(
                                                annotationController.markers.get(
                                                  blockId
                                                )?.[0] ?? ''
                                              )
                                            }
                                          >
                                            ◌{' '}
                                            {
                                              annotationController.markers.get(
                                                blockId
                                              )?.length
                                            }
                                          </button>
                                        ) : null}
                                        {children}
                                      </div>
                                    </SortableBlock>
                                  )}
                                  placeholder={
                                    spaceTrigger && !pageLocked
                                      ? '按空白鍵使用 AI，或按 / 新增區塊…'
                                      : '輸入文字，或按 / 新增區塊…'
                                  }
                                  onChange={onEditorChange}
                                  // Room to click below the last block without pushing backlinks off-screen.
                                  style={{
                                    width: '100%',
                                    minHeight: 'min(560px, 30dvh)',
                                    paddingBottom: 120,
                                  }}
                                >
                                  <ViewportToolbarRoot>
                                    {({ isOpen }: { isOpen: boolean }) => {
                                      const current = selectedTextRange();
                                      const colorSelection =
                                        captureColorSelection(editor);
                                      const canColor = colorSelection.ok;
                                      const on = (mark: Mark) =>
                                        Boolean(
                                          current &&
                                            isMarkActive(
                                              current.slate,
                                              current.range,
                                              mark
                                            )
                                        );
                                      return (
                                        <ViewportToolbar
                                          isOpen={isOpen}
                                          className="cms-format-toolbar"
                                          hidden={
                                            selectionColors !== null ||
                                            pageLocked
                                          }
                                          onMouseDown={(event: MouseEvent) =>
                                            event.preventDefault()
                                          }
                                        >
                                          <FloatingToolbar.Group>
                                            {annotationController.selection && (
                                              <FloatingToolbar.Button
                                                className="cms-touch-selection-action"
                                                aria-label={
                                                  annotationController.reanchor
                                                    ? '連結到這段原文'
                                                    : '批注選取內容'
                                                }
                                                onClick={() =>
                                                  annotationController.start()
                                                }
                                              >
                                                {annotationController.reanchor
                                                  ? '連結原文'
                                                  : '批注'}
                                              </FloatingToolbar.Button>
                                            )}
                                            <FloatingToolbar.Button
                                              className="cms-touch-selection-action"
                                              aria-label="全選所有區塊"
                                              onClick={() =>
                                                pickAllBlocks(editor)
                                              }
                                            >
                                              全選
                                            </FloatingToolbar.Button>
                                            <FloatingToolbar.Button
                                              className="cms-touch-selection-action"
                                              aria-label="選取整段"
                                              onClick={() =>
                                                extendTouchTextSelection(
                                                  editor,
                                                  true
                                                )
                                              }
                                            >
                                              整段
                                            </FloatingToolbar.Button>
                                            <FloatingToolbar.Button
                                              className="cms-touch-selection-action"
                                              aria-label="延伸到下一段（整段）"
                                              onClick={() =>
                                                extendTouchTextSelection(editor)
                                              }
                                            >
                                              整段延伸
                                            </FloatingToolbar.Button>
                                            {(
                                              [
                                                [
                                                  'bold',
                                                  '粗體',
                                                  <BoldIcon
                                                    key="b"
                                                    size={15}
                                                  />,
                                                ],
                                                [
                                                  'italic',
                                                  '斜體',
                                                  <ItalicIcon
                                                    key="i"
                                                    size={15}
                                                  />,
                                                ],
                                                [
                                                  'strike',
                                                  '刪除線',
                                                  <Strikethrough
                                                    key="s"
                                                    size={15}
                                                  />,
                                                ],
                                                [
                                                  'code',
                                                  '行內程式碼',
                                                  <Code key="c" size={15} />,
                                                ],
                                                [
                                                  'underline',
                                                  '底線',
                                                  <UnderlineIcon
                                                    key="u"
                                                    size={15}
                                                  />,
                                                ],
                                              ] as [Mark, string, ReactNode][]
                                            ).map(([mark, label, icon]) => (
                                              <FloatingToolbar.Button
                                                key={mark}
                                                active={on(mark)}
                                                aria-label={label}
                                                aria-pressed={on(mark)}
                                                title={label}
                                                onClick={() =>
                                                  toggleSelectionMark(mark)
                                                }
                                              >
                                                {icon}
                                              </FloatingToolbar.Button>
                                            ))}
                                            <FloatingToolbar.Button
                                              active={Boolean(
                                                current &&
                                                  linkInRange(
                                                    current.slate,
                                                    current.range
                                                  )
                                              )}
                                              aria-label="設定連結"
                                              title="連結（⌘K）"
                                              onClick={() =>
                                                window.dispatchEvent(
                                                  new Event(EDIT_LINK_EVENT)
                                                )
                                              }
                                            >
                                              <Link2 size={15} />
                                            </FloatingToolbar.Button>
                                            <FloatingToolbar.Button
                                              aria-label="文字顏色與背景"
                                              title={
                                                canColor
                                                  ? '文字顏色與背景'
                                                  : colorSelection.reason
                                              }
                                              disabled={
                                                !canColor ||
                                                pageLocked ||
                                                conflict
                                              }
                                              onClick={(
                                                event: MouseEvent<HTMLButtonElement>
                                              ) =>
                                                openSelectionColors(
                                                  event.currentTarget
                                                )
                                              }
                                            >
                                              <span
                                                className="cms-color-trigger"
                                                aria-hidden="true"
                                              >
                                                A
                                              </span>
                                            </FloatingToolbar.Button>
                                          </FloatingToolbar.Group>
                                          <FloatingToolbar.Separator />
                                          <FloatingToolbar.Button
                                            onClick={openSelectionAi}
                                            aria-label="問 AI"
                                          >
                                            ✦ 問 AI
                                          </FloatingToolbar.Button>
                                        </ViewportToolbar>
                                      );
                                    }}
                                  </ViewportToolbarRoot>
                                  <BlockDeletionControls
                                    onAddBelow={addBlockBelow}
                                    getSource={blocksSource}
                                    onAi={openBlocksAi}
                                    onMoveToPage={moveBlocksToPage}
                                  />
                                </YooptaEditor>
                              </div>
                            </BlockDndContext>
                          </DatabaseHost.Provider>
                        </EditorContextMenu>
                      </PagePathContext.Provider>
                    </ImageBlockFilesContext.Provider>
                  </ImageUploadContext.Provider>
                </FileUploadContext.Provider>
                {subPage && (
                  <form
                    className="cms-slash-menu cms-subpage-form"
                    aria-label="建立子頁面"
                    style={{ left: subPage.x, top: subPage.y }}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void createSubPage();
                    }}
                  >
                    <label>
                      子頁面標題
                      <input
                        // biome-ignore lint/a11y/noAutofocus: Opened by choosing the command.
                        autoFocus
                        value={subPage.title}
                        placeholder="未命名頁面"
                        disabled={subPage.busy}
                        onChange={(event) =>
                          setSubPage({ ...subPage, title: event.target.value })
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelSubPage();
                          }
                        }}
                      />
                    </label>
                    <div className="cms-subpage-actions">
                      <button type="submit" disabled={subPage.busy}>
                        {subPage.busy ? '建立中…' : '建立'}
                      </button>
                      <button type="button" onClick={cancelSubPage}>
                        取消
                      </button>
                    </div>
                  </form>
                )}
                {find && (
                  <FindBar
                    // A new query from ⌘F restarts the bar.
                    key={find.query}
                    editor={editor}
                    root={visualEditorRoot}
                    initialQuery={find.query}
                    replaceOpen={find.replace}
                    onClose={() => setFind(null)}
                  />
                )}
                {pageLinkMenu &&
                  !(
                    pageLinkMenu.opener !== 'link' &&
                    pageLinkMenu.query.trim() &&
                    !linkChoices.length
                  ) && (
                    <div
                      className="cms-slash-menu cms-page-link-menu"
                      role="listbox"
                      aria-label={
                        {
                          mention: '提及',
                          emoji: 'Emoji',
                          link: '連結到頁面',
                        }[pageLinkMenu.opener]
                      }
                      style={menuStyle(pageLinkMenu)}
                      onMouseDown={(event) => event.preventDefault()}
                    >
                      <div className="cms-slash-search">
                        {
                          {
                            mention: '提及日期或頁面',
                            emoji: 'Emoji',
                            link: '連結到頁面',
                          }[pageLinkMenu.opener]
                        }
                        {pageLinkMenu.query && `：${pageLinkMenu.query}`}
                      </div>
                      <div className="cms-slash-list">
                        {linkChoices.map((choice, index) => (
                          <button
                            key={
                              choice.kind === 'date'
                                ? `date-${choice.value}`
                                : choice.kind === 'emoji'
                                  ? `emoji-${choice.entry.emoji}`
                                  : `${choice.page.id}#${choice.heading?.slug ?? ''}`
                            }
                            type="button"
                            role="option"
                            aria-selected={index === pageLinkMenu.selected}
                            className={
                              index === pageLinkMenu.selected ? 'selected' : ''
                            }
                            onMouseEnter={() =>
                              setLinkMenu({
                                ...pageLinkMenu,
                                selected: index,
                              })
                            }
                            onClick={() => chooseLink(choice)}
                          >
                            <span className="cms-slash-icon">
                              {choice.kind === 'date' ? (
                                <CalendarDays size={16} aria-hidden="true" />
                              ) : choice.kind === 'emoji' ? (
                                <span className="cms-emoji-choice">
                                  {choice.entry.emoji}
                                </span>
                              ) : choice.page.icon ? (
                                <span aria-hidden="true">
                                  {choice.page.icon}
                                </span>
                              ) : (
                                <FileText size={16} aria-hidden="true" />
                              )}
                            </span>
                            {choice.kind === 'date' ? (
                              <span>
                                <strong>{choice.label}</strong>
                                <small>{choice.value}</small>
                              </span>
                            ) : choice.kind === 'emoji' ? (
                              <span>
                                <strong>{choice.entry.label}</strong>
                                <small>
                                  {choice.entry.code
                                    ? `:${choice.entry.code}:`
                                    : '　'}
                                </small>
                              </span>
                            ) : choice.heading ? (
                              <span>
                                <strong>{choice.heading.text}</strong>
                                <small>
                                  {`${choice.page.title || '未命名筆記'} · H${choice.heading.depth}`}
                                </small>
                              </span>
                            ) : (
                              <span>
                                <strong>
                                  {choice.page.title || '未命名筆記'}
                                </strong>
                                <small>
                                  {[
                                    choice.page.workspaceId !== workspaceId
                                      ? workspaceLabel(choice.page.workspaceId)
                                      : '',
                                    ...breadcrumb(choice.page, allPosts),
                                  ]
                                    .filter(Boolean)
                                    .join(' / ') || '　'}
                                </small>
                              </span>
                            )}
                          </button>
                        ))}
                        {linkChoices.length === 0 && (
                          <div className="cms-slash-empty">
                            找不到符合的頁面
                          </div>
                        )}
                      </div>
                      <div className="cms-slash-footer">
                        <span>↑↓ 選擇</span>
                        <span>↵ 插入連結</span>
                        <span>Esc 保留文字</span>
                      </div>
                    </div>
                  )}
                {yooptaSlash.open && (
                  <div
                    className="cms-slash-menu"
                    style={menuStyle(yooptaSlash)}
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <div className="cms-slash-search">
                      /{yooptaSlash.search}
                      {slashGhost && (
                        <span className="cms-slash-ghost" aria-hidden="true">
                          {slashGhost}
                        </span>
                      )}
                      {slashGhost && (
                        <kbd className="cms-slash-tab-hint">Tab</kbd>
                      )}
                    </div>
                    {slashGhost &&
                      ghostPlace &&
                      createPortal(
                        <span
                          className="cms-slash-inline-ghost"
                          aria-hidden="true"
                          style={{
                            left: ghostPlace.left,
                            top: ghostPlace.top,
                            height: ghostPlace.height,
                            ...ghostPlace.font,
                            lineHeight: `${ghostPlace.height}px`,
                            color: ghostPlace.color,
                          }}
                        >
                          {slashGhost}
                        </span>,
                        document.body
                      )}
                    <div className="cms-slash-list">
                      {yooptaSlashEntries.map(({ item, section }, index) => [
                        index === 0 ||
                        section !== yooptaSlashEntries[index - 1].section ? (
                          <div
                            key={`section-${section}`}
                            className="cms-slash-group"
                          >
                            {section}
                          </div>
                        ) : null,
                        <button
                          key={item.id}
                          type="button"
                          className={
                            index === yooptaSlash.selected ? 'selected' : ''
                          }
                          onMouseEnter={() =>
                            setYooptaSlash((current) => ({
                              ...current,
                              selected: index,
                            }))
                          }
                          onClick={() => applyYooptaSlashItem(item)}
                        >
                          <span className="cms-slash-icon">{item.icon}</span>
                          <span>
                            <strong>{item.title}</strong>
                            <small>{item.description}</small>
                          </span>
                          {(() => {
                            // The name to type it directly next time.
                            const alias = slashAlias(
                              item,
                              yooptaSlash.search,
                              YOOPTA_SLASH_ITEMS,
                              YOOPTA_SLASH_ALIASES
                            );
                            return alias ? (
                              <kbd className="cms-slash-alias">/{alias}</kbd>
                            ) : null;
                          })()}
                        </button>,
                      ])}
                      {filteredYooptaSlashItems.length === 0 && (
                        <div className="cms-slash-empty">找不到符合的區塊</div>
                      )}
                      {hiddenSlashFeatures.map((feature) => (
                        <div key={feature} className="cms-slash-hidden">
                          <span>
                            「{featureLabel(feature)}」功能未在此工作區開啟
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              closeYooptaSlash();
                              setWorkspaceSettingsOpen('features');
                            }}
                          >
                            工作區設定…
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="cms-slash-footer">
                      <span>↑↓ 選擇</span>
                      <span>Tab 補完</span>
                      <span>↵ 插入</span>
                      <span>Esc 關閉</span>
                    </div>
                  </div>
                )}
              </div>
              {mode === 'visual' && selectedPath && (
                <PageBacklinks
                  path={selectedPath}
                  refreshKey={backlinkKey}
                  workspaceId={workspaceId}
                  workspaceName={workspaceLabel}
                  onOpen={(path, text) => openFromSearch({ path }, text)}
                />
              )}

              <div
                className={
                  mode === 'markdown' ? 'cms-markdown visible' : 'cms-markdown'
                }
                onDragOver={handleEditorDragOver}
                onDragLeave={handleEditorDragLeave}
                onDrop={handleEditorDrop}
              >
                {draggingImage && (
                  <div className="cms-drop-overlay">
                    Drop images to upload into this post
                  </div>
                )}
                <div
                  className="cms-media-shelf"
                  onDragOver={handleEditorDragOver}
                  onDragLeave={handleEditorDragLeave}
                  onDrop={handleEditorDrop}
                >
                  <button
                    type="button"
                    className="cms-media-drop"
                    onClick={openImagePicker}
                    disabled={uploadingImages > 0}
                  >
                    <ImageIcon aria-hidden="true" size={16} />
                    <span>Image</span>
                  </button>
                  {recentUploads.length > 0 && (
                    <div className="cms-recent-uploads">
                      {recentUploads.map((image) => (
                        <span key={image.path}>{image.url}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div className={`cms-markdown-grid ${markdownView}`}>
                  <div
                    className="cms-source-host"
                    onPasteCapture={handleEditorPaste}
                  >
                    <Suspense fallback={null}>
                      <MdxSourceEditor
                        key={editorDocumentRef.current}
                        ref={textareaRef}
                        value={markdown}
                        format={selectedPath.endsWith('.md') ? 'md' : 'mdx'}
                        readOnly={Boolean(
                          selectedPost?.deletedAt || form.locked
                        )}
                        onChange={updateMarkdown}
                        onSave={() => void savePost()}
                        pageLinks={sourcePageLinks}
                      />
                    </Suspense>
                  </div>
                  <div className="cms-preview">
                    {previewUrl ? (
                      <>
                        {dirty && <p>預覽顯示最後儲存版本，正在等待儲存。</p>}
                        {/* Remount instead of navigating, so preview refreshes never add Back entries. */}
                        <iframe
                          key={previewUrl}
                          title="筆記內容預覽"
                          src={previewUrl}
                          className="cms-site-preview"
                        />
                      </>
                    ) : (
                      <p>先建立筆記，儲存後會顯示筆記內容預覽。</p>
                    )}
                  </div>
                </div>
                <div className="cms-ok-help">
                  <strong>MDX 語法</strong>
                  <span>Callout: {`> [!NOTE]`}</span>
                  <span>
                    Accordion:{' '}
                    {`<details><summary>Title</summary>...</details>`}
                  </span>
                  <span>
                    Mermaid: fenced <code>{'```mermaid'}</code>
                  </span>
                  <span>
                    HTML preview: fenced <code>{'```html preview'}</code>
                  </span>
                  <span>Tabs: {`<Tabs><Tab label="...">...</Tab></Tabs>`}</span>
                </div>
              </div>
            </section>
          </fieldset>
        </div>
      </main>
    </div>
  );
}
