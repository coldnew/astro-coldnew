import type { BlueprintTemplate } from './workspace-blueprints';
import type { WorkspaceFeature } from './workspace-features';

/**
 * Templates that come with a feature pack. A blueprint copies them into a
 * new workspace, and a workspace that turns the feature on later can add
 * them from its 功能 settings. Each copy keeps `templateFeature` (so it is
 * offered only where the feature is on) and `templateKey` (so it is added
 * once).
 */
export const FEATURE_TEMPLATES: Record<WorkspaceFeature, BlueprintTemplate[]> =
  {
    leetcode: [
      {
        key: 'problem-solution-tpl',
        feature: 'leetcode',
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
      {
        key: 'pattern-solution-tpl',
        feature: 'leetcode',
        title: '演算法模式與思維模板',
        templateTitle: 'Pattern: {title}',
        icon: '🧩',
        markdown: `## 🎯 模式核心思想 (Core Concept)

- **適用特徵**：何時識別並使用此模式？
- **時間複雜度優勢**：相較暴力解（Brute Force）如何優化？
- **常見邊界陷阱**：例如空陣列、重複元素、指針越界、溢位。

## 🛠️ 通用程式碼骨架 (Code Boilerplate)

<CodeBlockTabs defaultValue="cpp">
  <CodeBlockTabsList>
    <CodeBlockTabsTrigger value="cpp">C++ 模板</CodeBlockTabsTrigger>
    <CodeBlockTabsTrigger value="python">Python 3 模板</CodeBlockTabsTrigger>
    <CodeBlockTabsTrigger value="ts">TypeScript 模板</CodeBlockTabsTrigger>
  </CodeBlockTabsList>
  <CodeBlockTab value="cpp">

\`\`\`cpp
// 通用骨架範例
\`\`\`

  </CodeBlockTab>
  <CodeBlockTab value="python">

\`\`\`python
# 通用骨架範例
\`\`\`

  </CodeBlockTab>
  <CodeBlockTab value="ts">

\`\`\`typescript
// 通用骨架範例
\`\`\`

  </CodeBlockTab>
</CodeBlockTabs>

## 📌 經典代表題目 (Representative Problems)

- [ ] LC-1 Two Sum (Hash Table / Two Pointers)
- [ ] LC-3 Longest Substring Without Repeating Characters (Sliding Window)
- [ ] LC-11 Container With Most Water (Two Pointers)
- [ ] LC-739 Daily Temperatures (Monotonic Stack)
`,
      },
    ],
    finance: [
      {
        key: 'monthly-review-tpl',
        feature: 'finance',
        title: '每月財務回顧',
        templateTitle: '財務回顧 {month}',
        icon: '📊',
        markdown: `## 本月概況

- 收入：
- 支出：
- 儲蓄率：

## 淨資產

<FinanceNetWorth months="12" month="{month}" />

## 預算執行

<FinanceBudget month="{month}" />

## 即將到期的帳單

<FinanceUpcoming days="30" />

## 儲蓄目標

<FinanceGoals />

## 本月檢討

- **做得好的地方**：
- **超出預期的支出**：
- **需要調整的預算**：

## 下個月計畫

- [ ] 檢查訂閱與固定支出
- [ ] 調整預算分類
- [ ] 確認帳單自動扣款
`,
      },
      {
        key: 'stock-research-tpl',
        feature: 'finance',
        title: '個股研究',
        templateTitle: '個股研究 {date}',
        icon: '🔍',
        markdown: `> 研究日期：<TemplateValue name="date" />。輸入「/股價」插入收盤價走勢，資料存進頁面。

## 公司概要

- **代號與市場**：
- **主要產品與營收組成**：
- **產業地位與競爭對手**：

## 商業模式與護城河

- **怎麼賺錢**：
- **護城河**：品牌、成本、轉換成本、網路效應或規模？
- **管理層與資本配置**：

## 財務指標

| 指標 | 近一年 | 三年前 | 備註 |
| --- | --- | --- | --- |
| 營收成長 |  |  |  |
| 毛利率 |  |  |  |
| 營業利益率 |  |  |  |
| ROE |  |  |  |
| 自由現金流 |  |  |  |
| 負債比 |  |  |  |

## 估值

- **目前本益比／股價淨值比**：
- **合理價位區間**：
- **安全邊際**：

## 風險

- **最壞情況**：
- **會讓我改變看法的事**：

## 買入前檢查

- [ ] 我能用一句話說明為什麼買
- [ ] 看過至少三年的財報
- [ ] 估值有安全邊際
- [ ] 部位大小符合配置計畫
`,
      },
      {
        key: 'investment-decision-tpl',
        feature: 'finance',
        title: '投資決策紀錄',
        templateTitle: '投資決策 {date}',
        icon: '🧭',
        markdown: `## 決策

- **日期**：<TemplateValue name="date" />
- **標的**：
- **動作**：買進／加碼／減碼／賣出
- **價格與數量**：
- **部位占比（決策後）**：

## 理由

為什麼是現在？這筆決策依據哪份研究或哪個事實？

## 預期

- **預期報酬與時間**：
- **出場條件**：
- **停損或重新檢討的條件**：

## 當下的情緒

- [ ] 沒有因為短期漲跌而急著行動
- [ ] 已考慮過反方意見

## 事後檢討

> 三到六個月後回來填寫：結果如何？理由是否成立？下次會怎麼做？
`,
      },
      {
        key: 'annual-review-tpl',
        feature: 'finance',
        title: '年度財務回顧',
        templateTitle: '年度財務回顧 {year}',
        icon: '🗓️',
        markdown: `> <TemplateValue name="year" /> 年的全年回顧。數字區塊讀取這個工作區的帳本，只在這裡顯示，不會公開。

## 一年的淨資產

<FinanceNetWorth months="12" month="{year}-12" />

## 年度數字

| 項目 | 今年 | 去年 | 變化 |
| --- | --- | --- | --- |
| 總收入 |  |  |  |
| 總支出 |  |  |  |
| 儲蓄率 |  |  |  |
| 投資報酬率 |  |  |  |
| 負債 |  |  |  |

## 儲蓄目標

<FinanceGoals />

## 回顧

- **今年最好的財務決定**：
- **最想重來的決定**：
- **支出中最值得與最不值得的**：

## 明年的方向

- [ ] 設定年度儲蓄率目標
- [ ] 檢查保險與緊急預備金
- [ ] 重新檢視資產配置
- [ ] 準備報稅資料
`,
      },
      {
        key: 'portfolio-rebalance-tpl',
        feature: 'finance',
        title: '投資組合再平衡',
        templateTitle: '投資組合檢視 {date}',
        icon: '⚖️',
        markdown: `> 檢視日期：<TemplateValue name="date" />。先看目前配置偏離目標多少，再決定要不要動。

## 帳戶

<FinanceAccounts />

## 配置與目標

| 類別 | 目標占比 | 目前占比 | 偏離 | 動作 |
| --- | --- | --- | --- | --- |
| 股票 |  |  |  |  |
| 債券 |  |  |  |  |
| 現金 |  |  |  |  |
| 其他 |  |  |  |  |

偏離超過幾個百分點才調整：

## 持股檢查

- **論點仍然成立的部位**：
- **需要重新研究的部位**：
- **單一持股占比過高**：

## 調整計畫

- [ ] 先用新資金或股利補足偏低的類別
- [ ] 考慮賣出的稅負與手續費
- [ ] 每筆買賣另外寫一頁「投資決策紀錄」
`,
      },
      {
        key: 'big-purchase-tpl',
        feature: 'finance',
        title: '大額支出評估',
        templateTitle: '支出評估 {date}',
        icon: '🛒',
        markdown: `## 想買什麼

- **品項**：
- **價格**：
- **付款方式**：一次付清／分期
- **評估日期**：<TemplateValue name="date" />

## 需要還是想要

- 它解決什麼問題？
- 現在不買會怎樣？
- 有沒有更便宜或租借的選擇？

## 對預算的影響

<FinanceBudget />

- **占這個月可支配金額**：
- **需要動用的儲蓄**：

## 冷靜期

- [ ] 等待 72 小時再決定
- [ ] 比較至少三個選項
- [ ] 確認不影響緊急預備金與儲蓄目標

## 決定

- **買／不買／延後到**：
- **理由**：
`,
      },
    ],
    // Daily entries start empty; a page marked dailyTemplate fills them if wanted.
    diary: [],
  };

/** `leetcode/problem-solution-tpl`: one per feature template. */
export function templateKey(template: BlueprintTemplate) {
  return `${template.feature ?? 'blueprint'}/${template.key}`;
}

/** The page a feature template becomes in one workspace. */
export function featureTemplatePage(
  template: BlueprintTemplate,
  workspaceId: string
) {
  return {
    frontmatter: {
      title: template.title,
      template: true,
      published: false,
      workspaceId,
      ...(template.icon ? { icon: template.icon } : {}),
      ...(template.templateTitle
        ? { templateTitle: template.templateTitle }
        : {}),
      ...(template.feature ? { templateFeature: template.feature } : {}),
      templateKey: templateKey(template),
    },
    markdown: template.markdown,
  };
}

type ExistingPage = {
  workspaceId?: string;
  deletedAt?: string;
  frontmatter?: Record<string, unknown>;
};

/** The feature's templates this workspace does not have yet. */
export function missingFeatureTemplates(
  feature: WorkspaceFeature,
  workspaceId: string,
  pages: ExistingPage[]
) {
  const have = new Set(
    pages
      .filter((page) => page.workspaceId === workspaceId && !page.deletedAt)
      .map((page) => page.frontmatter?.templateKey)
  );
  return FEATURE_TEMPLATES[feature].filter(
    (template) => !have.has(templateKey(template))
  );
}
