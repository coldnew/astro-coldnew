import type { Property, View } from './database-model';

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
            'Dynamic Programming',
            'Tree',
            'Graph',
            'Backtracking',
            'Stack',
            'Heap',
            'Trie',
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
          name: '今日待複習',
          type: 'table',
          filter: [{ property: '狀態', op: 'is_not', value: '未開始' }],
          sort: [{ property: '下次複習', direction: 'asc' }],
        },
      ],
    },
  ],
  templates: [
    {
      key: 'problem-solution-tpl',
      title: 'LeetCode 解題範本',
      templateTitle: 'LC-{lcId} {title}',
      icon: '💡',
      markdown: `## 題目描述

<TemplateValue name="content" />

## 解題思路

- **核心概念**：
- **邊界條件**：

## 複雜度分析

- 時間複雜度：$O(n)$
- 空間複雜度：$O(1)$

## 程式碼實作

<CodeBlockTabs defaultValue="optimal">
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

## 測試案例驗證

<TestCaseRunner />
`,
    },
  ],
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

export const BUILTIN_BLUEPRINTS: WorkspaceBlueprint[] = [
  BLANK_BLUEPRINT,
  LEETCODE_BLUEPRINT,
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
  };
}
