import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import { blogCalendarDate, blogYear } from './blog-date';

test('blog calendar dates use Taipei across UTC midnight and year boundaries', () => {
  expect(blogCalendarDate('2017-05-11T16:29:00.000Z')).toBe('2017-05-12');
  expect(blogCalendarDate('2017-05-11T15:43:00.000Z')).toBe('2017-05-11');
  expect(blogYear('2020-12-31T16:00:00Z')).toBe('2021');
  expect(blogCalendarDate('invalid')).toBe('');
});
test('build host timezone cannot change the displayed blog date', () => {
  for (const TZ of ['UTC', 'America/Los_Angeles', 'Asia/Taipei']) {
    const result = execFileSync(
      'rtk',
      [
        'proxy',
        process.execPath,
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        "import { blogCalendarDate } from './src/lib/blog-date.ts'; process.stdout.write(blogCalendarDate('2017-05-11T16:29:00Z'));",
      ],
      { encoding: 'utf8', env: { ...process.env, TZ } }
    );
    expect(result).toBe('2017-05-12');
  }
});
