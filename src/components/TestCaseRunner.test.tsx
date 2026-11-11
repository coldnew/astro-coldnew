import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TestCaseRunner } from './TestCaseRunner';

describe('TestCaseRunner', () => {
  it('renders test cases passed as props', () => {
    const cases = [
      {
        id: 'c1',
        name: '範例 1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0,1]',
        actual: '[0,1]',
      },
      {
        id: 'c2',
        name: '範例 2',
        input: 'nums = [3,2,4], target = 6',
        expected: '[1,2]',
        actual: '[0,2]',
      },
    ];

    const html = renderToStaticMarkup(<TestCaseRunner cases={cases} />);

    expect(html).toContain('測試案例驗證');
    expect(html).toContain('範例 1');
    expect(html).toContain('範例 2');
    expect(html).toContain('nums = [2,7,11,15], target = 9');
    expect(html).toContain('[0,1]');
    // c1 is passed
    expect(html).toContain('✓ 通過');
    // c2 is failed
    expect(html).toContain('✗ 不符');
    // Summary
    expect(html).toContain('1 / 2 通過');
  });

  it('renders test cases passed as JSON data string', () => {
    const data = JSON.stringify([
      {
        name: '邊界條件',
        input: 'nums = [3,3], target = 6',
        expected: '[0,1]',
      },
    ]);

    const html = renderToStaticMarkup(
      <TestCaseRunner data={data} title="自訂測試" />
    );

    expect(html).toContain('自訂測試');
    expect(html).toContain('邊界條件');
    expect(html).toContain('nums = [3,3], target = 6');
    expect(html).toContain('待比對');
  });

  it('renders code runner trigger button', () => {
    const html = renderToStaticMarkup(<TestCaseRunner />);
    expect(html).toContain('執行測試');
  });
});
