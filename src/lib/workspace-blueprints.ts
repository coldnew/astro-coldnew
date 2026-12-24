import type { Property, View } from './database-model';
import { FEATURE_TEMPLATES, templateKey } from './feature-templates';
import { type WorkspaceFeature, workspaceFeatures } from './workspace-features';

function generateUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes =
    globalThis.crypto?.getRandomValues(new Uint8Array(16)) ??
    new Uint8Array(16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type BlueprintDatabase = {
  key: string;
  title: string;
  icon?: string;
  rowTemplateKey?: string;
  properties: Property[];
  views: View[];
  defaults?: Record<string, unknown>;
};

export type BlueprintTemplate = {
  key: string;
  /** Offered only where this feature pack is on (`templateFeature`). */
  feature?: WorkspaceFeature;
  title: string;
  templateTitle?: string;
  icon?: string;
  properties?: Record<string, unknown>;
  markdown: string;
};

export type BlueprintPage = {
  key: string;
  title: string;
  icon?: string;
  parentKey?: string;
  markdown: string;
};

export type BlueprintImporter = {
  id: string;
  label: string;
  targetDatabaseKey: string;
  rowTemplateKey?: string;
};

export type WorkspaceBlueprint = {
  id: string;
  version: 1;
  name: string;
  icon: string;
  description: string;
  home: {
    mode: 'dashboard' | 'page';
    pageKey?: string;
    pinnedKeys?: string[];
  };
  databases?: BlueprintDatabase[];
  templates?: BlueprintTemplate[];
  pages?: BlueprintPage[];
  importers?: BlueprintImporter[];
  /** Feature packs the new workspace starts with (its / commands). */
  features?: WorkspaceFeature[];
};

export type PlannedItem = {
  id: string;
  key: string;
  kind: 'database' | 'template' | 'page';
  title: string;
  icon?: string;
  parentKey?: string;
  parentId?: string;
  path?: string;
  database?: {
    properties: Property[];
    views: View[];
    defaults?: Record<string, unknown>;
    rowTemplateId?: string;
  };
  template?: {
    templateTitle?: string;
    properties?: Record<string, unknown>;
  };
  frontmatter: Record<string, unknown>;
  markdown: string;
};

export type BlueprintPlan = {
  blueprintId: string;
  blueprintName: string;
  workspaceId: string;
  workspaceName: string;
  keyMap: Record<string, string>;
  items: PlannedItem[];
  home: {
    mode: 'dashboard' | 'page';
    pageId?: string;
    pinned?: string[];
  };
  defaultTemplates: {
    database?: Record<string, string>;
  };
  features: WorkspaceFeature[];
};

/**
 * Blank workspace blueprint.
 */
export const BLANK_BLUEPRINT: WorkspaceBlueprint = {
  id: 'blank',
  version: 1,
  name: '空白工作區',
  icon: '📝',
  description: '乾淨的空白筆記工作區，適合自由組織日常記事。',
  home: {
    mode: 'dashboard',
  },
  databases: [],
  templates: [],
  pages: [],
};

/**
 * LeetCode practice workspace blueprint.
 */
export const LEETCODE_BLUEPRINT: WorkspaceBlueprint = {
  id: 'leetcode',
  version: 1,
  name: 'LeetCode 刷題與複習',
  features: ['leetcode'],
  icon: '🎯',
  description:
    '專為演算法練習設計，包含題庫資料庫、狀態看板、解題範本與間隔複習。',
  home: {
    mode: 'page',
    pageKey: 'leetcode-home',
  },
  databases: [
    {
      key: 'problems-db',
      title: 'LeetCode 題庫',
      icon: '📚',
      rowTemplateKey: 'problem-solution-tpl',
      properties: [
        { name: '題號', type: 'text' },
        { name: '難度', type: 'select', options: ['Easy', 'Medium', 'Hard'] },
        {
          name: '狀態',
          type: 'status',
          options: ['未開始', '練習中', '已掌握', '需重刷'],
        },
        {
          name: '分類',
          type: 'multi_select',
          options: [
            'Array',
            'String',
            'Hash Table',
            'Two Pointers',
            'Binary Search',
            'Sliding Window',
            'Monotonic Stack',
            'Backtracking',
            'Dynamic Programming',
            'Greedy',
            'Tree',
            'Graph',
            'Prefix Sum',
            'Bit Manipulation',
            'Heap',
            'Trie',
            'Design',
          ],
        },
        {
          name: '語言',
          type: 'multi_select',
          options: ['C++', 'Python3', 'Rust', 'Go', 'Java', 'TypeScript'],
        },
        { name: '網址', type: 'url' },
        { name: '上次練習', type: 'date' },
        { name: '下次複習', type: 'date' },
      ],
      views: [
        {
          name: '全部題目',
          type: 'table',
          sort: [{ property: '題號', direction: 'asc' }],
        },
        {
          name: '刷題狀態看板',
          type: 'board',
          groupBy: '狀態',
        },
        {
          name: '演算法分類看板',
          type: 'board',
          groupBy: '分類',
        },
        {
          name: '今日待複習',
          type: 'table',
          filter: [{ property: '狀態', op: 'is_not', value: '未開始' }],
          sort: [{ property: '下次複習', direction: 'asc' }],
        },
      ],
    },
  ],
  templates: FEATURE_TEMPLATES.leetcode,
  pages: [
    {
      key: 'leetcode-home',
      title: 'LeetCode 刷題首頁',
      icon: '🎯',
      markdown: `# 🎯 LeetCode 刷題與演算法複習

歡迎使用 LeetCode 刷題工作台。本工作區整合題目自動擷取、多語言解題記錄與艾賓浩斯間隔複習。

<LeetCodeStats database="$key:problems-db" />

## 📌 今日待複習題目

<DatabaseView database="$key:problems-db" view="今日待複習" />

## 📊 刷題狀態看板

<DatabaseView database="$key:problems-db" view="刷題狀態看板" />

## 📚 全部題庫

<DatabaseView database="$key:problems-db" view="全部題目" />
`,
    },
  ],
  importers: [
    {
      id: 'leetcode-problem',
      label: '匯入 LeetCode 題目',
      targetDatabaseKey: 'problems-db',
      rowTemplateKey: 'problem-solution-tpl',
    },
  ],
};

/**
 * Technical RFC and knowledge base workspace blueprint.
 */
export const KNOWLEDGE_BASE_BLUEPRINT: WorkspaceBlueprint = {
  id: 'knowledge-base',
  version: 1,
  name: '技術研究與知識庫',
  icon: '📖',
  description: '技術主題、RFC 提案與讀書筆記的結構化知識庫。',
  home: {
    mode: 'page',
    pageKey: 'kb-home',
  },
  databases: [
    {
      key: 'rfcs-db',
      title: 'RFC 與技術提案',
      icon: '📑',
      rowTemplateKey: 'rfc-tpl',
      properties: [
        {
          name: '狀態',
          type: 'status',
          options: ['草稿', '審查中', '已採納', '已封存'],
        },
        { name: '負責人', type: 'text' },
        {
          name: '領域',
          type: 'multi_select',
          options: ['架構', '效能', '安全', '前端', '後端'],
        },
        { name: '目標日期', type: 'date' },
      ],
      views: [
        { name: '全部提案', type: 'table' },
        {
          name: '提案進度看板',
          type: 'board',
          groupBy: '狀態',
        },
      ],
    },
  ],
  templates: [
    {
      key: 'rfc-tpl',
      title: 'RFC 提案範本',
      templateTitle: 'RFC: {title}',
      icon: '📝',
      markdown: `## 摘要

簡短描述本提案的背景與目標。

## 動機與問題陳述

我們試圖解決什麼痛點？

## 設計方案

詳細架構與技術選型。

## 風險與替代方案

- **風險**：
- **替代方案**：
`,
    },
  ],
  pages: [
    {
      key: 'kb-home',
      title: '知識庫首頁',
      icon: '📖',
      markdown: `# 📖 技術研究與知識庫

本工作區集中管理架構設計提案、技術研究與學習筆記。

## 📑 提案總覽

<DatabaseView database="$key:rfcs-db" view="全部提案" />
`,
    },
  ],
};

export const READING_BLUEPRINT: WorkspaceBlueprint = {
  id: 'reading-notes',
  version: 1,
  name: '讀書筆記與書單管理',
  icon: '📖',
  description: '個人閱讀書單、閱讀進度追蹤、精華書摘與個人實踐行動清單。',
  home: {
    mode: 'page',
    pageKey: 'reading-home',
  },
  databases: [
    {
      key: 'books-db',
      title: '個人書庫',
      icon: '📚',
      rowTemplateKey: 'book-note-tpl',
      properties: [
        { name: '書名', type: 'text' },
        { name: '作者', type: 'text' },
        {
          name: '閱讀狀態',
          type: 'status',
          options: ['想讀', '在讀中', '已完讀', '已擱置'],
        },
        {
          name: '評分',
          type: 'select',
          options: [
            '★★★★★ (力推)',
            '★★★★☆ (推薦)',
            '★★★☆☆ (普普通通)',
            '★★☆☆☆ (略過)',
          ],
        },
        {
          name: '分類',
          type: 'multi_select',
          options: [
            '電腦科學',
            '軟體架構',
            '產品思維',
            '商業經營',
            '心理學',
            '個人成長',
            '科學科普',
            '哲學歷史',
          ],
        },
        { name: '目前進度', type: 'text' },
        { name: '開始日期', type: 'date' },
        { name: '完讀日期', type: 'date' },
        { name: '封面網址', type: 'url' },
      ],
      views: [
        {
          name: '閱讀狀態看板',
          type: 'board',
          groupBy: '閱讀狀態',
        },
        {
          name: '正在閱讀中',
          type: 'table',
          filter: [{ property: '閱讀狀態', op: 'is', value: '在讀中' }],
        },
        {
          name: '已完讀推薦書單',
          type: 'table',
          filter: [{ property: '閱讀狀態', op: 'is', value: '已完讀' }],
          sort: [{ property: '完讀日期', direction: 'desc' }],
        },
        {
          name: '全部藏書',
          type: 'table',
        },
      ],
    },
  ],
  templates: [
    {
      key: 'book-note-tpl',
      title: '精讀筆記範本',
      templateTitle: '《{title}》讀書筆記',
      icon: '📝',
      markdown: `## 📖 書籍基本資訊

- **作者**：
- **核心一句話**：本書最想傳達的根本洞察是什麼？

## 💡 精華書摘與關鍵概念

> [!NOTE] 重點精華
> 記錄對你最有啟發的章節或文字段落。

## 🧠 個人觀點與心智模型

- **對應既有知識**：這與我過去知道的哪些概念相通或衝突？
- **新的思維模型**：

## 🚀 行動與實踐清單

- [ ] 將書中方法應用於本週專案
- [ ] 撰寫公開總結與心得分享
`,
    },
  ],
  pages: [
    {
      key: 'reading-home',
      title: '閱讀管理首頁',
      icon: '📖',
      markdown: `# 📖 個人閱讀工作台

歡迎來到閱讀工作台。記錄每本書的閱讀旅程、深度書摘與實踐心得。

## 📌 目前在讀中的書籍

<DatabaseView database="$key:books-db" view="正在閱讀中" />

## 📊 閱讀狀態進度看板

<DatabaseView database="$key:books-db" view="閱讀狀態看板" />

## 🏆 完讀推薦書單

<DatabaseView database="$key:books-db" view="已完讀推薦書單" />
`,
    },
  ],
};

export const PROJECT_PLANNER_BLUEPRINT: WorkspaceBlueprint = {
  id: 'project-planner',
  version: 1,
  name: '專案與 Sprint 任務追蹤',
  icon: '🚀',
  description: '敏捷專案管理、Sprint 看板、優先級矩陣與任務追蹤。',
  home: {
    mode: 'page',
    pageKey: 'project-home',
  },
  databases: [
    {
      key: 'tasks-db',
      title: '專案任務池',
      icon: '📋',
      rowTemplateKey: 'task-detail-tpl',
      properties: [
        { name: '任務名稱', type: 'text' },
        {
          name: '狀態',
          type: 'status',
          options: [
            '待辦 (Backlog)',
            '進行中 (In Progress)',
            '待審查 (In Review)',
            '已完成 (Done)',
          ],
        },
        {
          name: '優先級',
          type: 'select',
          options: ['P0 (緊急阻塞)', 'P1 (高優先)', 'P2 (一般)', 'P3 (低優先)'],
        },
        {
          name: '類型',
          type: 'select',
          options: [
            'Feature 新功能',
            'Bug 錯誤修復',
            'Refactor 重構',
            'Doc 文件',
            'Research 研究',
          ],
        },
        { name: '負責人', type: 'text' },
        { name: '截止日期', type: 'date' },
        { name: '預估工時 (h)', type: 'number' },
      ],
      views: [
        {
          name: 'Sprint 看板',
          type: 'board',
          groupBy: '狀態',
        },
        {
          name: '優先級看板',
          type: 'board',
          groupBy: '優先級',
        },
        {
          name: '未完成任務清單',
          type: 'table',
          filter: [{ property: '狀態', op: 'is_not', value: '已完成 (Done)' }],
          sort: [{ property: '截止日期', direction: 'asc' }],
        },
        {
          name: '全部任務',
          type: 'table',
        },
      ],
    },
  ],
  templates: [
    {
      key: 'task-detail-tpl',
      title: '任務規格範本',
      templateTitle: '[{type}] {title}',
      icon: '📝',
      markdown: `## 🎯 任務目標與驗收標準 (Acceptance Criteria)

- **目標**：
- **驗收標準**：
  - [ ] 核心功能正常運作
  - [ ] 單元測試通過
  - [ ] 雙瀏覽器與手機排版驗證

## 🛠️ 技術方案與實作細節

- **變更範圍**：
- **關鍵架構考量**：

## 🔗 相關資源與 PR 連結

- 相關 Issue / 討論：
- 產物快照或測試報告：
`,
    },
  ],
  pages: [
    {
      key: 'project-home',
      title: '專案管理總覽',
      icon: '🚀',
      markdown: `# 🚀 專案總覽與 Sprint 工作台

追蹤專案進度、Sprint 看板與跨優先級任務規劃。

## 📊 Sprint 進行狀態看板

<DatabaseView database="$key:tasks-db" view="Sprint 看板" />

## ⚡ 待處理高優先級任務

<DatabaseView database="$key:tasks-db" view="未完成任務清單" />

## 🎯 優先級矩陣

<DatabaseView database="$key:tasks-db" view="優先級看板" />
`,
    },
  ],
};

/**
 * Personal finance workspace: research notes for the stocks followed,
 * a monthly review and a decision log. The ledger itself stays private.
 */
export const FINANCE_BLUEPRINT: WorkspaceBlueprint = {
  id: 'finance',
  version: 1,
  name: '個人理財',
  icon: '💰',
  description:
    '帳戶、預算與淨資產總覽，加上個股研究資料庫、每月財務回顧與投資決策紀錄範本。',
  features: ['finance'],
  home: {
    mode: 'page',
    pageKey: 'finance-home',
  },
  databases: [
    {
      key: 'stocks-db',
      title: '投資標的',
      icon: '📈',
      rowTemplateKey: 'stock-research-tpl',
      properties: [
        { name: '代號', type: 'text' },
        { name: '市場', type: 'select', options: ['台股', '美股', 'ETF'] },
        {
          name: '狀態',
          type: 'status',
          options: ['觀察中', '研究中', '持有', '已出場'],
        },
        {
          name: '產業',
          type: 'multi_select',
          options: ['半導體', '電子', '金融', '軟體', '消費', '醫療', '能源'],
        },
        { name: '合理價', type: 'number' },
        { name: '下次檢視', type: 'date' },
      ],
      views: [
        {
          name: '全部標的',
          type: 'table',
          sort: [{ property: '代號', direction: 'asc' }],
        },
        { name: '研究看板', type: 'board', groupBy: '狀態' },
        {
          name: '待檢視',
          type: 'table',
          filter: [{ property: '狀態', op: 'is_not', value: '已出場' }],
          sort: [{ property: '下次檢視', direction: 'asc' }],
        },
      ],
    },
  ],
  templates: FEATURE_TEMPLATES.finance,
  pages: [
    {
      key: 'finance-home',
      title: '理財首頁',
      icon: '💰',
      markdown: `# 💰 個人理財

帳戶與帳單資料只在這台筆記伺服器上，不會公開。

## 帳戶餘額

<FinanceAccounts />

## 即將到期的帳單

<FinanceUpcoming />

## 本月預算

<FinanceBudget />

## 淨資產

<FinanceNetWorth />

## 投資標的

<DatabaseView database="$key:stocks-db" view="研究看板" />
`,
    },
  ],
};

/** A diary: one daily page per day; the 日記 app stacks the same date across years. */
export const DIARY_BLUEPRINT: WorkspaceBlueprint = {
  id: 'diary',
  version: 1,
  name: '日記',
  icon: '📔',
  description:
    '每天一頁的私人日記；在日記 App 裡，往年的同一天會疊在一起，一年一圈。',
  features: ['diary'],
  home: { mode: 'dashboard' },
  databases: [],
  templates: [],
  pages: [],
};

export const BUILTIN_BLUEPRINTS: WorkspaceBlueprint[] = [
  BLANK_BLUEPRINT,
  LEETCODE_BLUEPRINT,
  FINANCE_BLUEPRINT,
  DIARY_BLUEPRINT,
  READING_BLUEPRINT,
  PROJECT_PLANNER_BLUEPRINT,
  KNOWLEDGE_BASE_BLUEPRINT,
];

export function listBuiltinBlueprints(): WorkspaceBlueprint[] {
  return structuredClone(BUILTIN_BLUEPRINTS);
}

export function getBuiltinBlueprint(
  id: string
): WorkspaceBlueprint | undefined {
  const found = BUILTIN_BLUEPRINTS.find((b) => b.id === id);
  return found ? structuredClone(found) : undefined;
}

/**
 * Validates the schema and internal integrity of a blueprint.
 */
export function validateBlueprint(raw: unknown): WorkspaceBlueprint {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid blueprint: must be an object');
  }
  const bp = raw as WorkspaceBlueprint;
  if (typeof bp.id !== 'string' || !/^[a-z0-9-]{1,60}$/.test(bp.id)) {
    throw new Error(
      'Invalid blueprint id: must be 1-60 lowercase alphanumeric chars or hyphens'
    );
  }
  if (bp.version !== 1) {
    throw new Error('Unsupported blueprint version: expected 1');
  }
  if (typeof bp.name !== 'string' || !bp.name.trim()) {
    throw new Error('Blueprint name is required');
  }
  if (typeof bp.icon !== 'string' || !bp.icon.trim()) {
    throw new Error('Blueprint icon is required');
  }
  if (!bp.home || typeof bp.home !== 'object') {
    throw new Error('Blueprint home configuration is required');
  }

  const allKeys = new Set<string>();
  const dbKeys = new Set<string>();
  const tplKeys = new Set<string>();
  const pageKeys = new Set<string>();

  for (const db of bp.databases || []) {
    if (allKeys.has(db.key))
      throw new Error(`Duplicate blueprint key: ${db.key}`);
    allKeys.add(db.key);
    dbKeys.add(db.key);
  }

  for (const tpl of bp.templates || []) {
    if (allKeys.has(tpl.key))
      throw new Error(`Duplicate blueprint key: ${tpl.key}`);
    allKeys.add(tpl.key);
    tplKeys.add(tpl.key);
  }

  for (const page of bp.pages || []) {
    if (allKeys.has(page.key))
      throw new Error(`Duplicate blueprint key: ${page.key}`);
    allKeys.add(page.key);
    pageKeys.add(page.key);
  }

  // Cross-reference checks
  for (const db of bp.databases || []) {
    if (db.rowTemplateKey && !tplKeys.has(db.rowTemplateKey)) {
      throw new Error(
        `Database "${db.key}" references undefined rowTemplateKey: "${db.rowTemplateKey}"`
      );
    }
  }

  for (const page of bp.pages || []) {
    if (
      page.parentKey &&
      !pageKeys.has(page.parentKey) &&
      !dbKeys.has(page.parentKey)
    ) {
      throw new Error(
        `Page "${page.key}" references undefined parentKey: "${page.parentKey}"`
      );
    }
  }

  if (bp.home.pageKey && !pageKeys.has(bp.home.pageKey)) {
    throw new Error(`Home references undefined pageKey: "${bp.home.pageKey}"`);
  }

  if (
    bp.features !== undefined &&
    (!Array.isArray(bp.features) ||
      workspaceFeatures(bp.features).length !== bp.features.length)
  )
    throw new Error('Blueprint features must be known feature ids');

  for (const imp of bp.importers || []) {
    if (!dbKeys.has(imp.targetDatabaseKey)) {
      throw new Error(
        `Importer "${imp.id}" references undefined targetDatabaseKey: "${imp.targetDatabaseKey}"`
      );
    }
    if (imp.rowTemplateKey && !tplKeys.has(imp.rowTemplateKey)) {
      throw new Error(
        `Importer "${imp.id}" references undefined rowTemplateKey: "${imp.rowTemplateKey}"`
      );
    }
  }

  return bp;
}

/**
 * Remaps symbolic keys ($key:...) in Markdown to concrete UUIDs.
 */
export function remapBlueprintMarkdown(
  markdown: string,
  keyMap: Record<string, string>
): string {
  if (!markdown) return '';
  return markdown.replace(/\$key:([a-zA-Z0-9_-]+)/g, (match, key) => {
    return keyMap[key] || match;
  });
}

/**
 * Plans a blueprint instantiation: assigns UUIDs to all components and
 * prepares rewritten items ready for saving.
 */
export function planBlueprint(
  blueprint: WorkspaceBlueprint,
  options: {
    workspaceName: string;
    workspaceId?: string;
    generateId?: () => string;
  }
): BlueprintPlan {
  validateBlueprint(blueprint);
  const generateId = options.generateId || generateUuid;
  const workspaceId = options.workspaceId || generateId();
  const workspaceName = options.workspaceName.trim();
  if (!workspaceName) throw new Error('Workspace name must not be empty');

  const keyMap: Record<string, string> = {};

  // Step 1: assign UUIDs to all databases, templates, and pages
  for (const db of blueprint.databases || []) {
    keyMap[db.key] = generateId();
  }
  for (const tpl of blueprint.templates || []) {
    keyMap[tpl.key] = generateId();
  }
  for (const page of blueprint.pages || []) {
    keyMap[page.key] = generateId();
  }

  const items: PlannedItem[] = [];
  const defaultDatabaseTemplates: Record<string, string> = {};

  // Step 2: Plan templates
  for (const tpl of blueprint.templates || []) {
    const id = keyMap[tpl.key];
    const markdown = remapBlueprintMarkdown(tpl.markdown, keyMap);
    const frontmatter: Record<string, unknown> = {
      title: tpl.title,
      template: true,
      published: false,
      workspaceId,
      ...(tpl.icon ? { icon: tpl.icon } : {}),
      ...(tpl.templateTitle ? { templateTitle: tpl.templateTitle } : {}),
      ...(tpl.feature
        ? { templateFeature: tpl.feature, templateKey: templateKey(tpl) }
        : {}),
      ...(tpl.properties ? { properties: { ...tpl.properties } } : {}),
    };
    items.push({
      id,
      key: tpl.key,
      kind: 'template',
      title: tpl.title,
      icon: tpl.icon,
      frontmatter,
      markdown,
      template: {
        templateTitle: tpl.templateTitle,
        properties: tpl.properties,
      },
    });
  }

  // Step 3: Plan databases
  for (const db of blueprint.databases || []) {
    const id = keyMap[db.key];
    const rowTemplateId = db.rowTemplateKey
      ? keyMap[db.rowTemplateKey]
      : undefined;
    if (rowTemplateId) {
      defaultDatabaseTemplates[id] = rowTemplateId;
    }
    const frontmatter: Record<string, unknown> = {
      title: db.title,
      published: false,
      workspaceId,
      ...(db.icon ? { icon: db.icon } : {}),
      database: {
        properties: db.properties.map((p) => ({ ...p })),
        views: db.views.map((v) => ({ ...v })),
        ...(db.defaults ? { defaults: { ...db.defaults } } : {}),
        ...(rowTemplateId ? { rowTemplate: rowTemplateId } : {}),
      },
    };
    items.push({
      id,
      key: db.key,
      kind: 'database',
      title: db.title,
      icon: db.icon,
      frontmatter,
      markdown: '',
      database: {
        properties: db.properties,
        views: db.views,
        defaults: db.defaults,
        rowTemplateId,
      },
    });
  }

  // Step 4: Plan pages
  for (const page of blueprint.pages || []) {
    const id = keyMap[page.key];
    const parentId = page.parentKey ? keyMap[page.parentKey] : undefined;
    const markdown = remapBlueprintMarkdown(page.markdown, keyMap);
    const frontmatter: Record<string, unknown> = {
      title: page.title,
      published: false,
      workspaceId,
      ...(page.icon ? { icon: page.icon } : {}),
      ...(parentId ? { parentId } : {}),
    };
    items.push({
      id,
      key: page.key,
      kind: 'page',
      title: page.title,
      icon: page.icon,
      parentKey: page.parentKey,
      parentId,
      frontmatter,
      markdown,
    });
  }

  const homePageId = blueprint.home.pageKey
    ? keyMap[blueprint.home.pageKey]
    : undefined;
  const pinnedIds = (blueprint.home.pinnedKeys || [])
    .map((k) => keyMap[k])
    .filter(Boolean);

  return {
    blueprintId: blueprint.id,
    blueprintName: blueprint.name,
    workspaceId,
    workspaceName,
    keyMap,
    items,
    home: {
      mode: blueprint.home.mode,
      ...(homePageId ? { pageId: homePageId } : {}),
      ...(pinnedIds.length ? { pinned: pinnedIds } : {}),
    },
    defaultTemplates: {
      ...(Object.keys(defaultDatabaseTemplates).length
        ? { database: defaultDatabaseTemplates }
        : {}),
    },
    features: workspaceFeatures(blueprint.features),
  };
}
