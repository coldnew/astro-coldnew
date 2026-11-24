import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { ChatMarkdown, parseAiNoteImage } from './ChatMarkdown';

const proposal = `<NoteImage
  src="將-nintendo-switch-遊戲變成原生-ios-app/hwfly.jpg"
  alt="HWFLY 改機晶片實物照片"
  caption="HWFLY 改機晶片實物照片。"
  credit="wejn.org"
  creditUrl="https://wejn.org/assets/2022-switch/hwfly.jpg"
  width="100"
/>`;

test('previews a literal AI NoteImage as an inert, private image suggestion', () => {
  const parsed = parseAiNoteImage(
    proposal,
    'personal/將-nintendo-switch-遊戲變成原生-ios-app.mdx'
  );
  expect(parsed?.props.width).toBe(100);
  expect(parsed?.local).toContain('/api/workspace/assets?path=');
  const html = renderToStaticMarkup(
    <ChatMarkdown
      text={`${proposal}\n\n參考連結：<https://wejn.org/assets/2022-switch/hwfly.jpg>`}
      onOpenPage={() => {}}
      pagePath="personal/將-nintendo-switch-遊戲變成原生-ios-app.mdx"
    />
  );
  expect(html).toContain('AI 圖片建議 · 尚未加入文章');
  expect(html).toContain('<img');
  expect(html).toContain('圖片來源：');
  expect(html).not.toContain('src="https://wejn.org/');
});

test('does not render arbitrary JSX or executable image attributes', () => {
  expect(parseAiNoteImage('<NoteImage src={danger()} />')).toBeNull();
  expect(
    parseAiNoteImage('<NoteImage src="x.jpg" onLoad="danger" />')
  ).toBeNull();
  expect(parseAiNoteImage('<Other src="x.jpg" />')).toBeNull();
  const html = renderToStaticMarkup(
    <ChatMarkdown text={'<Other src="x.jpg" />'} onOpenPage={() => {}} />
  );
  expect(html).toContain('&lt;Other');
  expect(html).not.toContain('<Other');
});
