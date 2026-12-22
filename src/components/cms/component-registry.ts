import { cleanUrl } from '../../lib/clean-url';
/**
 * One entry per self-closing MDX component (`<Name prop="…" />`). The MDX
 * adapter, editor plugin, `/` menu, source completions, Blog build and
 * publication snapshot all read this list, so adding a block is one entry
 * plus an editor renderer and a Blog component.
 *
 * Only literal string/boolean props are read. Anything else (expressions,
 * spread, unknown props, children) is left to the adapter's raw-source
 * block, so unknown MDX is never rewritten.
 */
export type PropSpec = {
  type: 'string' | 'url' | 'number' | 'boolean';
  /** Written even when empty. */
  required?: boolean;
  /** Omitted from the source when the value equals this. */
  default?: string;
};

export type ComponentSpec = {
  /** JSX name in MDX. */
  name: string;
  /** Yoopta block type and root element type. */
  block: string;
  element: string;
  props: Record<string, PropSpec>;
  slash: { title: string; description: string; keywords: string[] };
  /** Inserted by the source editor's completion and snippet menu. */
  snippet: string;
  /** Attachment paths a publication snapshot must copy. */
  assets?: (props: ComponentProps) => string[];
};

export type ComponentProps = Record<string, string | boolean>;

export const COMPONENTS: ComponentSpec[] = [
  {
    name: 'LinkButtons',
    block: 'KnowledgeLinkButtons',
    element: 'knowledge-link-buttons',
    props: {
      leftLabel: { type: 'string', required: true },
      leftHref: { type: 'url', required: true },
      rightLabel: { type: 'string', required: true },
      rightHref: { type: 'url', required: true },
    },
    slash: {
      title: '雙連結按鈕',
      description: '左右並排的資源連結，手機自動堆疊',
      keywords: ['buttons', 'links', 'actions', '按鈕', '資源'],
    },
    snippet:
      '<LinkButtons leftLabel="投影片線上看" leftHref="https://example.com/slides" rightLabel="範例程式" rightHref="https://github.com/" />',
  },
  {
    name: 'TableOfContents',
    block: 'KnowledgeTableOfContents',
    element: 'knowledge-toc',
    props: {
      title: { type: 'string', default: '目錄' },
      // Deepest heading level listed (2–4).
      depth: { type: 'number', default: '3' },
    },
    slash: {
      title: '目錄',
      description: '依本頁標題自動產生',
      keywords: ['toc', 'table of contents', 'outline', 'contents', '目錄'],
    },
    snippet: '<TableOfContents />',
  },
  {
    name: 'File',
    block: 'KnowledgeFile',
    element: 'knowledge-file',
    props: {
      // Relative to the page, like images.
      src: { type: 'url', required: true },
      name: { type: 'string' },
      // Bytes.
      size: { type: 'number' },
    },
    slash: {
      title: '檔案',
      description: '上傳任意檔案（最大 50 MB）',
      keywords: ['file', 'attachment', 'upload', 'download', '檔案', '附件'],
    },
    snippet: '<File src="" />',
  },
  {
    name: 'Pdf',
    block: 'KnowledgePdf',
    element: 'knowledge-pdf',
    props: {
      src: { type: 'url', required: true },
      title: { type: 'string' },
    },
    slash: {
      title: 'PDF',
      description: '上傳並在頁面中閱讀 PDF',
      keywords: ['pdf', 'document', 'embed', '文件'],
    },
    snippet: '<Pdf src="" />',
  },
  {
    name: 'Audio',
    block: 'KnowledgeAudio',
    element: 'knowledge-audio',
    props: {
      src: { type: 'url', required: true },
      title: { type: 'string' },
    },
    slash: {
      title: '音訊',
      description: '上傳並播放音訊（MP3、M4A、WAV…）',
      keywords: ['audio', 'sound', 'music', 'podcast', 'mp3', '音訊', '聲音'],
    },
    snippet: '<Audio src="" />',
  },
  {
    name: 'FinanceAccounts',
    block: 'KnowledgeFinanceAccounts',
    element: 'knowledge-finance-accounts',
    props: {},
    slash: {
      title: '帳戶餘額',
      description: '這個工作區所有帳戶的餘額（私人，不會公開）',
      keywords: ['accounts', 'balance', 'finance', '帳戶', '餘額', '理財'],
    },
    snippet: '<FinanceAccounts />',
  },
  {
    name: 'FinanceUpcoming',
    block: 'KnowledgeFinanceUpcoming',
    element: 'knowledge-finance-upcoming',
    props: {
      days: { type: 'number', default: '14' },
    },
    slash: {
      title: '即將到期的帳單',
      description: '逾期與接下來幾天要付的帳單（私人，不會公開）',
      keywords: ['bills', 'upcoming', 'finance', '帳單', '到期', '理財'],
    },
    snippet: '<FinanceUpcoming />',
  },
  {
    name: 'FinanceNetWorth',
    block: 'KnowledgeFinanceNetWorth',
    element: 'knowledge-finance-net-worth',
    props: {
      // How many months, up to `month` (YYYY-MM; this month when empty).
      months: { type: 'number', default: '12' },
      month: { type: 'string' },
      currency: { type: 'string', default: 'TWD' },
    },
    slash: {
      title: '淨資產',
      description: '資產、負債與淨資產的變化（私人，不會公開）',
      keywords: ['net worth', 'finance', 'assets', '淨資產', '資產', '理財'],
    },
    snippet: '<FinanceNetWorth />',
  },
  {
    name: 'FinanceBudget',
    block: 'KnowledgeFinanceBudget',
    element: 'knowledge-finance-budget',
    props: {
      // YYYY-MM; this month when empty.
      month: { type: 'string' },
      currency: { type: 'string', default: 'TWD' },
    },
    slash: {
      title: '預算',
      description: '這個月各分類的預算進度（私人，不會公開）',
      keywords: ['budget', 'finance', 'money', '預算', '理財', '支出'],
    },
    snippet: '<FinanceBudget />',
  },
  {
    name: 'FinanceGoals',
    block: 'KnowledgeFinanceGoals',
    element: 'knowledge-finance-goals',
    props: {},
    slash: {
      title: '儲蓄目標',
      description: '進行中的儲蓄目標與每月需存金額（私人，不會公開）',
      keywords: ['goal', 'savings', 'finance', '目標', '儲蓄', '理財'],
    },
    snippet: '<FinanceGoals />',
  },
  {
    name: 'StockChart',
    block: 'KnowledgeStockChart',
    element: 'knowledge-stock-chart',
    props: {
      symbol: { type: 'string', required: true },
      name: { type: 'string' },
      provider: { type: 'string', default: 'TWSE' },
      // Date of the last close stored.
      asOf: { type: 'string' },
      months: { type: 'number', default: '6' },
      // `YYYY-MM-DD:price` separated by spaces, fetched when written.
      prices: { type: 'string', required: true },
      caption: { type: 'string' },
    },
    slash: {
      title: '股價走勢',
      description: '上市或上櫃股票的收盤價走勢，資料存入頁面，可公開發布',
      keywords: [
        'stock',
        'chart',
        'twse',
        'tpex',
        'price',
        '股價',
        '股票',
        '上櫃',
        '走勢',
      ],
    },
    snippet: '<StockChart symbol="2330" prices="" />',
  },
  {
    name: 'Diagram',
    block: 'KnowledgeDiagram',
    element: 'knowledge-diagram',
    props: {
      // Relative to the page, like images: the interactive HTML version.
      src: { type: 'url', required: true },
      // Preview pictures; darkImage shows in dark mode when present.
      image: { type: 'url', required: true },
      darkImage: { type: 'url' },
      alt: { type: 'string' },
      caption: { type: 'string' },
      // Preview width in % of the column (10–100) and its alignment.
      width: { type: 'number' },
      align: { type: 'string', default: 'center' },
    },
    slash: {
      title: '互動圖',
      description: '流程圖等互動頁面的預覽圖，點擊在頁面內開啟',
      keywords: [
        'diagram',
        'figure',
        'interactive',
        'html',
        '互動',
        '流程圖',
        '圖表',
      ],
    },
    snippet: '<Diagram src="" image="" alt="" />',
    assets: (props) =>
      [props.src, props.image, props.darkImage].filter(Boolean).map(String),
  },
  {
    // Made by ✦ AI with archify (AI13); not offered in the / menu.
    name: 'ArchifyDiagram',
    block: 'KnowledgeArchifyDiagram',
    element: 'knowledge-archify-diagram',
    props: {
      // The interactive HTML, relative to the page; shown in a sandbox.
      src: { type: 'url', required: true },
      // The archify candidate it was rendered from (private, not published).
      candidate: { type: 'url' },
      title: { type: 'string' },
      type: { type: 'string' },
      // Local repositories as ~/…; remote ones as their https URL.
      repo: { type: 'string' },
      commit: { type: 'string' },
      date: { type: 'string' },
      // Frame height in px; the default suits most diagrams.
      height: { type: 'number' },
    },
    slash: {
      title: 'archify 圖表',
      description: '由 ✦ AI 以 archify 產生的互動架構圖',
      keywords: ['archify', 'diagram', 'architecture', '架構圖', '圖表'],
    },
    snippet: '<ArchifyDiagram src="" />',
    assets: (props) => (props.src ? [String(props.src)] : []),
  },
  {
    name: 'Embed',
    block: 'KnowledgeEmbed',
    element: 'knowledge-embed',
    props: {
      url: { type: 'url', required: true },
      title: { type: 'string' },
    },
    slash: {
      title: '嵌入網頁',
      description: 'YouTube、Vimeo、CodePen、Figma、Spotify…（點擊才載入）',
      keywords: [
        'embed',
        'iframe',
        'youtube',
        'vimeo',
        'codepen',
        'figma',
        'spotify',
        '嵌入',
      ],
    },
    snippet: '<Embed url="" />',
  },
  {
    name: 'Bookmark',
    block: 'KnowledgeBookmark',
    element: 'knowledge-bookmark',
    props: {
      url: { type: 'url', required: true },
      // Read from the page's Open Graph tags when the card is made.
      title: { type: 'string' },
      description: { type: 'string' },
      site: { type: 'string' },
      // A content-hashed copy in the notes, never the third-party URL.
      image: { type: 'string' },
    },
    slash: {
      title: '書籤',
      description: '網址的預覽卡片（標題、摘要、圖片）',
      keywords: ['bookmark', 'link', 'url', 'web', '書籤', '連結', '網址'],
    },
    snippet: '<Bookmark url="" />',
  },
  {
    name: 'ThreadsCard',
    block: 'KnowledgeThreadsCard',
    element: 'knowledge-threads-card',
    props: {
      url: { type: 'url', required: true },
      description: { type: 'string' },
      author: { type: 'string' },
      handle: { type: 'string' },
      image: { type: 'string' },
      fetchedAt: { type: 'string' },
      align: { type: 'string', default: 'left' },
      width: { type: 'string', default: 'compact' },
    },
    slash: {
      title: 'Threads 貼文',
      description: 'Threads 貼文的預覽卡片',
      keywords: ['threads', 'post', '貼文', '卡片'],
    },
    snippet: '<ThreadsCard url="" />',
    assets: (props) => (props.image ? [String(props.image)] : []),
  },
  {
    name: 'GitHubCard',
    block: 'KnowledgeGitHubCard',
    element: 'knowledge-github-card',
    props: {
      url: { type: 'url', required: true },
      description: { type: 'string' },
      stars: { type: 'number' },
      forks: { type: 'number' },
      language: { type: 'string' },
      license: { type: 'string' },
      avatar: { type: 'string' },
      fetchedAt: { type: 'string' },
      archived: { type: 'boolean' },
      align: { type: 'string', default: 'left' },
      width: { type: 'string', default: 'compact' },
    },
    slash: {
      title: 'GitHub 卡片',
      description: '公開 repository 的描述、星數、fork 與作者頭像',
      keywords: ['github', 'repo', 'repository', '程式庫', '原始碼', '卡片'],
    },
    snippet: '<GitHubCard url="" />',
    assets: (props) => (props.avatar ? [String(props.avatar)] : []),
  },
  {
    name: 'DatabaseView',
    block: 'KnowledgeDatabaseView',
    element: 'knowledge-database-view',
    props: {
      // The database page's ID.
      database: { type: 'string', required: true },
      // A view by name; the first view when empty.
      view: { type: 'string' },
    },
    slash: {
      title: '資料庫檢視',
      description: '在此頁顯示一個資料庫（可選檢視）',
      keywords: ['database', 'linked', 'view', '資料庫', '連結'],
    },
    snippet: '<DatabaseView database="" />',
  },
  {
    name: 'LeetCodeStats',
    block: 'KnowledgeLeetCodeStats',
    element: 'knowledge-leetcode-stats',
    props: {
      database: { type: 'string', required: true },
    },
    slash: {
      title: '刷題統計看板',
      description: '呈現 LeetCode 題庫總數、解題比例與今日待複習',
      keywords: [
        'leetcode',
        'stats',
        'progress',
        'algorithm',
        '刷題',
        '統計',
        '進度',
        '複習',
      ],
    },
    snippet: '<LeetCodeStats database="" />',
  },
  {
    name: 'TestCaseRunner',
    block: 'KnowledgeTestCaseRunner',
    element: 'knowledge-testcase-runner',
    props: {
      data: { type: 'string' },
    },
    slash: {
      title: '測試案例驗證器',
      description: '離線比對程式碼輸出與測試案例',
      keywords: [
        'testcase',
        'test',
        'cases',
        'runner',
        'assert',
        'leetcode',
        '測試',
        '驗證',
        '案例',
        '範例',
      ],
    },
    snippet: '<TestCaseRunner data="[]" />',
  },
  {
    name: 'CodeSandbox',
    block: 'KnowledgeCodeSandbox',
    element: 'knowledge-code-sandbox',
    props: {
      lang: { type: 'string', default: 'javascript' },
      code: { type: 'string', default: '' },
      stdin: { type: 'string', default: '' },
    },
    slash: {
      title: '程式碼沙盒',
      description: '在筆記中執行 JavaScript/TypeScript/Python 程式碼',
      keywords: [
        'sandbox',
        'code',
        'run',
        'execute',
        'leetcode',
        '程式',
        '沙盒',
        '執行',
      ],
    },
    snippet: '<CodeSandbox lang="javascript" code="" />',
  },
];

const byName = new Map(COMPONENTS.map((spec) => [spec.name, spec]));
const byBlock = new Map(COMPONENTS.map((spec) => [spec.block, spec]));
export const componentByName = (name: string) => byName.get(name);
export const componentByBlock = (block: string) => byBlock.get(block);

function valid(spec: PropSpec, value: string | boolean) {
  if (spec.type === 'boolean') return typeof value === 'boolean';
  if (typeof value !== 'string') return false;
  if (spec.type === 'number')
    return value === '' || Number.isFinite(Number(value));
  if (spec.type === 'url')
    // http(s), or a path (relative to the page or /blog/…) with no scheme;
    // never javascript:, data: and the like.
    return (
      value === '' ||
      /^https?:\/\//i.test(value) ||
      (!/^[a-z][a-z\d+.-]*:/i.test(value) &&
        !/^\/\//.test(value) &&
        !/^\s/.test(value))
    );
  return true;
}

type JsxNode = {
  type: string;
  name?: string | null;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: unknown[];
};

/** Props of a registered component node, or undefined to keep it as source. */
export function readComponent(
  node: JsxNode
): { spec: ComponentSpec; props: ComponentProps } | undefined {
  if (node.type !== 'mdxJsxFlowElement' || !node.name) return;
  const spec = byName.get(node.name);
  if (!spec || node.children?.length) return;
  const props: ComponentProps = {};
  for (const attribute of node.attributes ?? []) {
    if (attribute.type !== 'mdxJsxAttribute' || !attribute.name) return;
    const prop = spec.props[attribute.name];
    if (!prop || attribute.name in props) return;
    const value =
      attribute.value === null || attribute.value === undefined
        ? true
        : attribute.value;
    if (typeof value !== 'string' && value !== true) return;
    if (!valid(prop, value)) return;
    props[attribute.name] = value;
  }
  for (const [name, prop] of Object.entries(spec.props))
    if (prop.required && !(name in props)) return;
  return { spec, props };
}

const quote = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\n/g, '&#10;');

/** Canonical source: props in schema order, defaults and empty optionals left out. */
export function writeComponent(spec: ComponentSpec, props: ComponentProps) {
  const parts = [spec.name];
  for (const [name, prop] of Object.entries(spec.props)) {
    const value = props[name];
    if (prop.type === 'boolean') {
      if (value === true) parts.push(name);
      continue;
    }
    const raw = typeof value === 'string' ? value : '';
    // Addresses lose link tracking (utm_*, ?si=, ?s=20…) when written.
    const text = prop.type === 'url' ? cleanUrl(raw) : raw;
    if (!prop.required && (text === '' || text === prop.default)) continue;
    parts.push(`${name}="${quote(text)}"`);
  }
  return `<${parts.join(' ')} />`;
}

/** Only the schema's props, with defaults filled in, for editors and renderers. */
export function componentProps(
  spec: ComponentSpec,
  props: Record<string, unknown>
): ComponentProps {
  const result: ComponentProps = {};
  for (const [name, prop] of Object.entries(spec.props)) {
    const value = props[name];
    if (prop.type === 'boolean') result[name] = value === true;
    else
      result[name] = typeof value === 'string' ? value : (prop.default ?? '');
  }
  return result;
}

/** Same meaning, so an untouched block can be written back byte-for-byte. */
export function sameProps(
  spec: ComponentSpec,
  a: Record<string, unknown>,
  b: Record<string, unknown>
) {
  const left = componentProps(spec, a);
  const right = componentProps(spec, b);
  return Object.keys(spec.props).every((name) => left[name] === right[name]);
}
