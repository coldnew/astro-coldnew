import type { QuickCommand } from './QuickSwitcher';

/** What decides which ⌘K commands show and how they read. */
export type QuickCommandState = {
  templates: { id: string; title: string }[];
  finance: boolean;
  pageOpen: boolean;
  visual: boolean;
  fullWidth: boolean;
  locked: boolean;
  dark: boolean;
};

/** What each ⌘K command does. */
export type QuickCommandActions = {
  newFromTemplate: (id: string) => void;
  newPage: () => void;
  leetcode: () => void;
  notion: () => void;
  exportBlueprint: () => void;
  today: () => void;
  capture: () => void;
  financeEntry: () => void;
  finance: () => void;
  chat: () => void;
  library: () => void;
  tasks: () => void;
  database: () => void;
  inlineAi: () => void;
  aiPanel: () => void;
  annotations: () => void;
  summary: () => void;
  find: () => void;
  toggleMode: () => void;
  toggleWidth: () => void;
  toggleLock: () => void;
  toggleTheme: () => void;
  shortcuts: () => void;
  settings: () => void;
};

/** The ⌘K command list: page commands only with a page open. */
export function quickCommandList(
  state: QuickCommandState,
  run: QuickCommandActions
): QuickCommand[] {
  return [
    {
      id: 'new-page',
      label: '新增頁面',
      keywords: ['new', 'page', '筆記'],
      run: run.newPage,
    },
    ...state.templates.map((template) => ({
      id: `template:${template.id}`,
      label: `從範本新增：${template.title || '未命名範本'}`,
      keywords: ['template', 'new', '範本', '新增', template.title],
      run: () => run.newFromTemplate(template.id),
    })),
    {
      id: 'leetcode-import',
      label: '匯入 LeetCode 題目',
      keywords: ['leetcode', 'algorithm', 'problem', '刷題', '題目', '演算法'],
      run: run.leetcode,
    },
    {
      id: 'notion-import',
      label: '匯入 Notion 匯出 Zip',
      keywords: ['notion', 'import', 'zip', 'markdown', '匯入'],
      run: run.notion,
    },
    {
      id: 'export-blueprint',
      label: '匯出工作區為藍圖',
      keywords: ['blueprint', 'export', 'template', '藍圖', '匯出', '範本'],
      run: run.exportBlueprint,
    },
    {
      id: 'today',
      label: '今天的每日筆記',
      keywords: ['daily', 'today', '日記'],
      shortcut: '⌘⇧D',
      run: run.today,
    },
    {
      id: 'capture',
      label: '快速記錄到收件匣',
      keywords: ['inbox', 'capture', '收件匣'],
      shortcut: '⌥⌘N',
      run: run.capture,
    },
    // 理財 is a workspace feature pack (⋯ › 工作區設定… › 功能).
    ...(state.finance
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
            run: run.financeEntry,
          },
          {
            id: 'finance',
            label: '開啟理財',
            keywords: ['finance', 'money', 'budget', '理財', '帳戶', '記帳'],
            run: run.finance,
          },
        ]
      : []),
    {
      id: 'chat',
      label: '✦ AI 新對話',
      keywords: ['ai', 'chat', '對話', '新對話'],
      run: run.chat,
    },
    {
      id: 'library',
      label: '開啟頁面庫',
      keywords: ['library', '全部'],
      run: run.library,
    },
    {
      id: 'tasks',
      label: '開啟待辦',
      keywords: ['tasks', 'todo'],
      run: run.tasks,
    },
    {
      id: 'database',
      label: '新增資料庫',
      keywords: ['database', 'table', '表格'],
      run: run.database,
    },
    ...(state.pageOpen
      ? [
          ...(state.visual
            ? [
                {
                  id: 'inline-ai',
                  label: '✦ AI：在此頁撰寫或改寫',
                  keywords: ['ai', 'inline', 'write', '寫作', '改寫', '問 AI'],
                  shortcut: '⌘J',
                  run: run.inlineAi,
                },
              ]
            : []),
          {
            id: 'ai-panel',
            label: '✦ AI：開啟對話面板',
            keywords: ['ai', 'chat', 'panel', '對話', '面板'],
            run: run.aiPanel,
          },
          {
            id: 'annotations',
            label: '個人批注',
            keywords: ['annotation', 'comment', '批注'],
            run: run.annotations,
          },
          {
            id: 'public-summary',
            label: '對外摘要（RSS／列表）',
            keywords: ['ai', 'summary', '摘要'],
            run: run.summary,
          },
          {
            id: 'find',
            label: '在此頁尋找',
            keywords: ['find', 'search', '取代'],
            shortcut: '⌘F',
            run: run.find,
          },
          {
            id: 'mode',
            label: state.visual ? '切換到 MDX 原始碼' : '切換到視覺編輯',
            keywords: ['source', 'mdx', 'markdown', 'visual', '原始碼'],
            run: run.toggleMode,
          },
          {
            id: 'width',
            label: state.fullWidth ? '取消全寬' : '全寬',
            keywords: ['width', 'full'],
            run: run.toggleWidth,
          },
          {
            id: 'lock',
            label: state.locked ? '解除鎖定此頁' : '鎖定此頁',
            keywords: ['lock', 'readonly'],
            run: run.toggleLock,
          },
        ]
      : []),
    {
      id: 'theme',
      label: state.dark ? '切換到淺色' : '切換到深色',
      keywords: ['dark', 'light', 'theme', '外觀', '深色', '淺色'],
      run: run.toggleTheme,
    },
    {
      id: 'shortcuts',
      label: '鍵盤快捷鍵',
      keywords: ['shortcut', 'keyboard', 'help', '說明'],
      shortcut: '⌘?',
      run: run.shortcuts,
    },
    {
      id: 'settings',
      label: '設定',
      keywords: ['settings', 'preferences', 'ai', '設定', '偏好設定'],
      run: run.settings,
    },
  ];
}
