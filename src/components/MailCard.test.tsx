import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { MailCard } from './MailCard';

test('published MDX paragraphs keep the blank lines shown in Yoopta', () => {
  const html = renderToStaticMarkup(
    <MailCard from="Kent" translation="翻譯" lang="en">
      <p>{'From: Kent\nSubject: Hello'}</p>
      <p>
        Reply with <a href="https://example.com">a link</a>.
      </p>
    </MailCard>
  );

  expect(html).toContain('From: Kent\nSubject: Hello\n\nReply with ');
  expect(html).toContain('<a href="https://example.com">a link</a>');
  expect(html).not.toContain('<p>From: Kent');
});

test('Yoopta text remains the source of the original letter', () => {
  const html = renderToStaticMarkup(
    <MailCard from="Kent" text={'line one\n\nline two'}>
      <p>ignored MDX children</p>
    </MailCard>
  );

  expect(html).toContain('line one\n\nline two');
  expect(html).not.toContain('ignored MDX children');
});
