/**
 * Optional feature packs a workspace turns on in its own settings. Core
 * blocks are always offered; a pack's / commands (and its menu actions)
 * only appear where it is on. Turning a pack off never hides or breaks
 * blocks already in notes; they keep showing and editing as before.
 */
export const WORKSPACE_FEATURES = [
  {
    id: 'leetcode',
    label: '刷題',
    description: 'LeetCode 題目匯入、刷題統計看板與測試案例驗證器',
  },
  {
    id: 'finance',
    label: '理財',
    description:
      '這個工作區出現在帳本 App；財務資料、帳戶餘額、即將到期的帳單、淨資產與預算區塊',
  },
  {
    id: 'diary',
    label: '日記',
    description: '這個工作區出現在日記 App；每天一頁，往年的同一天疊在一起看',
  },
] as const;

export type WorkspaceFeature = (typeof WORKSPACE_FEATURES)[number]['id'];

/** Features whose workspace is always private: a ledger and a diary never publish. */
export const PRIVATE_FEATURES: readonly WorkspaceFeature[] = [
  'finance',
  'diary',
];

/** The first private feature among these, for messages; undefined when none. */
export function privateFeature(value: unknown) {
  const on = workspaceFeatures(value);
  return WORKSPACE_FEATURES.find(
    (feature) =>
      PRIVATE_FEATURES.includes(feature.id) && on.includes(feature.id)
  );
}

const KNOWN = new Set<string>(WORKSPACE_FEATURES.map((feature) => feature.id));

/** Known feature ids only, each once, in the order above. */
export function workspaceFeatures(value: unknown): WorkspaceFeature[] {
  const given = new Set(Array.isArray(value) ? value : []);
  return WORKSPACE_FEATURES.map((feature) => feature.id).filter(
    (id) => given.has(id) && KNOWN.has(id)
  );
}

/**
 * A private workspace never publishes: export-blog refuses any published note
 * now inside one, and AI chats outside it never see it. 理財 and 日記 are always private.
 */
export function isPrivateWorkspace(
  workspace?: { private?: unknown; features?: unknown } | null
) {
  return Boolean(
    workspace &&
      (workspace.private === true || privateFeature(workspace.features))
  );
}

export function featureLabel(id: string) {
  return WORKSPACE_FEATURES.find((feature) => feature.id === id)?.label ?? id;
}
