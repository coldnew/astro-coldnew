// @ts-check
/**
 * FIN-REV02: a month's or year's 回顧 (finance.review) as a private note's
 * Markdown, with room left for the reader's own thoughts.
 */

/** Minor units as `TWD 1,234.00` (JPY has no minor unit). @param {number} amount @param {string} currency */
const money = (amount, currency) => {
  const digits = currency === 'JPY' ? 0 : 2;
  return `${currency} ${(amount / 10 ** digits).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
};

/** `2026-11` → `2026 年 11 月`, `2026` → `2026 年`. @param {string} at */
export const reviewTitle = (at) =>
  at.length === 4
    ? `${at} 年理財回顧`
    : `${at.slice(0, 4)} 年 ${Number(at.slice(5))} 月理財回顧`;

/**
 * @param {{ period: string, at: string, currency: string, total: number, previous: number, income: number,
 *   categories: { category: string, amount: number, share: number, previous: number }[],
 *   checks: { message: string, payees: { payee: string, amount: number }[] }[] }} review
 */
export function reviewMarkdown(review) {
  const { currency } = review;
  const before = review.period === 'year' ? '去年' : '上個月';
  const diff = review.total - review.previous;
  const change = review.previous
    ? `，${diff >= 0 ? '多' : '少'} ${Math.abs(Math.round((diff / review.previous) * 100))}%`
    : '';
  const cell = (/** @type {string} */ text) => text.replace(/\|/g, '\\|');
  const lines = [
    `支出 **${money(review.total, currency)}**（${before} ${money(review.previous, currency)}${change}）；收入 ${money(review.income, currency)}。`,
    '',
    '## 錢花在哪',
    '',
  ];
  if (review.categories.length) {
    lines.push(
      `| 分類 | 金額 | 占比 | ${before} |`,
      '| --- | ---: | ---: | ---: |'
    );
    for (const item of review.categories)
      lines.push(
        `| ${cell(item.category)} | ${money(item.amount, currency)} | ${item.share}% | ${money(item.previous, currency)} |`
      );
  } else lines.push('這段期間沒有支出。');
  lines.push('', '## 分類健檢', '');
  if (review.checks.length)
    for (const check of review.checks) {
      lines.push(`- ${check.message}`);
      if (check.payees.length)
        lines.push(
          `  - 主要對象：${check.payees
            .map((item) => `${item.payee} ${money(item.amount, currency)}`)
            .join('、')}`
        );
    }
  else lines.push('分類看起來清楚，沒有要調整的地方。');
  lines.push('', '## 我的想法', '', '');
  return lines.join('\n');
}
