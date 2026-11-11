import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LeetCodeStats } from './LeetCodeStats';

describe('LeetCodeStats Component', () => {
  it('renders static stats correctly with difficulty and status counts', () => {
    const stats = {
      total: 10,
      byDifficulty: { Easy: 5, Medium: 3, Hard: 2 },
      byStatus: { 未開始: 2, 練習中: 4, 已掌握: 3, 需重刷: 1 },
      dueCount: 3,
      masteredPercentage: 30,
    };

    const html = renderToStaticMarkup(<LeetCodeStats stats={stats} />);

    expect(html).toContain('LeetCode 刷題統計與進度');
    expect(html).toContain('題庫總數');
    expect(html).toContain('10');
    expect(html).toContain('今日待複習');
    expect(html).toContain('3');
    expect(html).toContain('掌握率');
    expect(html).toContain('30%');
    expect(html).toContain('進行中 / 需重刷');
    expect(html).toContain('5'); // 4 + 1

    expect(html).toContain('Easy: <strong>5</strong>');
    expect(html).toContain('Medium: <strong>3</strong>');
    expect(html).toContain('Hard: <strong>2</strong>');

    expect(html).toContain('需重刷: 1');
  });

  it('renders empty stats without crashing', () => {
    const html = renderToStaticMarkup(<LeetCodeStats />);
    expect(html).toContain('題庫總數');
    expect(html).toContain('0');
  });
});
