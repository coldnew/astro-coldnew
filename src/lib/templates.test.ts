import { expect, test } from 'vitest';
import { instantiateTemplate, templateTitle } from './templates';

const now = new Date(2026, 10, 7, 9, 5);

test('placeholders become a date mention, weekday and time', () => {
  expect(
    instantiateTemplate(
      '# 會議 <TemplateValue name="date" />\n\n<TemplateValue name="weekday" /> <TemplateValue name="time" /> 開始\n\n<TemplateValue name="date" />\n',
      now
    )
  ).toBe(
    '# 會議 <Date value="2026-11-07" />\n\n週六 09:05 開始\n\n<Date value="2026-11-07" />\n'
  );
});

test('code, unknown names and invalid MDX are left alone', () => {
  const code = '```mdx\n<TemplateValue name="date" />\n```\n';
  expect(instantiateTemplate(code, now)).toBe(code);
  const unknown = '<TemplateValue name="nope" /> x\n';
  expect(instantiateTemplate(unknown, now)).toBe(unknown);
  expect(instantiateTemplate('<Broken', now)).toBe('<Broken');
});

test('titles fill {date}, {weekday} and {time}', () => {
  expect(templateTitle('日記 {date}（{weekday}）', now)).toBe(
    '日記 2026-11-07（週六）'
  );
  expect(templateTitle('No tokens {x}', now)).toBe('No tokens {x}');
});

test('quoted block settings take placeholders as plain text', () => {
  const now = new Date(2026, 11, 12, 9, 5);
  expect(
    instantiateTemplate(
      '<FinanceBudget month="{month}" />\n\n<Callout title="{date} {weekday}">\n\n{month} stays\n\n</Callout>\n\n`{month}`\n',
      now
    )
  ).toBe(
    '<FinanceBudget month="2026-12" />\n\n<Callout title="2026-12-12 週六">\n\n{month} stays\n\n</Callout>\n\n`{month}`\n'
  );
});
