/**
 * 建議分類: a small, stable two-level set for a Taiwanese household. Stores
 * are payees, not categories; card payments and transfers between your own
 * accounts are transfers; buying stocks is a trade. Fixed costs (居住、保險)
 * sit apart from daily ones so budgets and reports stay comparable.
 */
export type TemplateCategory = {
  kind: 'expense' | 'income';
  name: string;
  icon: string;
  children: string[];
};

export const SUGGESTED_CATEGORIES: TemplateCategory[] = [
  {
    kind: 'expense',
    name: '飲食',
    icon: '🍱',
    children: ['早餐', '午餐', '晚餐', '飲料點心', '食材', '聚餐'],
  },
  {
    kind: 'expense',
    name: '居住',
    icon: '🏠',
    children: ['房租房貸', '管理費', '水電瓦斯', '網路電話', '家具修繕'],
  },
  {
    kind: 'expense',
    name: '交通',
    icon: '🚇',
    children: ['大眾運輸', '計程車', '油錢', '停車過路', '汽機車保養'],
  },
  {
    kind: 'expense',
    name: '日常',
    icon: '🧴',
    children: ['日用品', '衣物', '美容理髮'],
  },
  {
    kind: 'expense',
    name: '購物',
    icon: '🛍️',
    children: ['3C 家電', '其他購物'],
  },
  { kind: 'expense', name: '醫療', icon: '💊', children: ['看診', '藥品保健'] },
  {
    kind: 'expense',
    name: '娛樂',
    icon: '🎮',
    children: ['訂閱', '休閒', '運動', '旅遊'],
  },
  { kind: 'expense', name: '學習', icon: '📚', children: ['書籍', '課程'] },
  {
    kind: 'expense',
    name: '人情',
    icon: '🧧',
    children: ['禮金紅包', '請客送禮', '捐款'],
  },
  {
    kind: 'expense',
    name: '家庭',
    icon: '👪',
    children: ['孝親', '子女', '寵物'],
  },
  {
    kind: 'expense',
    name: '保險稅費',
    icon: '🧾',
    children: ['保險', '稅', '手續費'],
  },
  { kind: 'expense', name: '其他支出', icon: '📦', children: [] },
  { kind: 'income', name: '薪資', icon: '💼', children: ['薪水', '獎金'] },
  { kind: 'income', name: '投資收入', icon: '📈', children: ['股利', '利息'] },
  {
    kind: 'income',
    name: '其他收入',
    icon: '💰',
    children: ['退款', '紅包', '其他'],
  },
];

/**
 * The template categories a workspace lacks, parents first; `existing`
 * holds `kind:path` keys such as `expense:飲食/午餐`.
 */
export function missingCategories(existing: Set<string>) {
  return SUGGESTED_CATEGORIES.flatMap((group) => [
    ...(existing.has(`${group.kind}:${group.name}`)
      ? []
      : [{ ...group, child: '' }]),
    ...group.children
      .filter((child) => !existing.has(`${group.kind}:${group.name}/${child}`))
      .map((child) => ({ ...group, child })),
  ]);
}

/**
 * Creates the template categories `categories` lacks, parents before their
 * children; returns how many were added. `call` is a finance API call.
 */
export async function addMissingCategories(
  call: (route: string, payload: Record<string, unknown>) => Promise<unknown>,
  categories: {
    id: string;
    kind: string;
    name: string;
    path: string;
    parentId: string | null;
  }[],
  newId: () => string
) {
  const missing = missingCategories(
    new Set(categories.map((item) => `${item.kind}:${item.path}`))
  );
  const ids = new Map(
    categories
      .filter((item) => !item.parentId)
      .map((item) => [`${item.kind}:${item.name}`, item.id])
  );
  for (const item of missing) {
    const key = `${item.kind}:${item.name}`;
    const id = newId();
    await call('/categories', {
      id,
      kind: item.kind,
      name: item.child || item.name,
      icon: item.child ? '' : item.icon,
      parentId: item.child ? ids.get(key) : null,
    });
    if (!item.child) ids.set(key, id);
  }
  return missing.length;
}
