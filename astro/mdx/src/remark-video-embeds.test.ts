import { compile } from '@mdx-js/mdx';
import { expect, test } from 'vitest';
import { parseKnowledge } from '../../../src/lib/knowledge-syntax';
import { remarkVideoEmbeds } from './remark-video-embeds';

test('known static legacy iframes compile through VideoEmbed without rewriting the source', async () => {
  const source =
    '<iframe src="https://www.youtube.com/embed/NWnbgwFU1Xg" title="Talk" allowFullScreen />';
  const compiled = String(
    await compile(source, { remarkPlugins: [remarkVideoEmbeds] })
  );
  expect(compiled).toContain('VideoEmbed');
  expect(compiled).not.toContain('_jsx("iframe"');
});
test.each([
  '<iframe src="https://example.com/" title="Other" />',
  '<iframe src={video} />',
  '<div data-keep="yes">\n<iframe src="https://www.youtube.com/embed/NWnbgwFU1Xg" />\n</div>',
  '<iframe src="https://www.youtube.com/embed/NWnbgwFU1Xg" srcDoc="Keep" />',
  'import Custom from "./custom"\n\n<iframe src="https://www.youtube.com/embed/NWnbgwFU1Xg" />',
])('unknown attributes, dynamic values and ESM documents stay untouched: %s', (source) => {
  const tree = parseKnowledge(source);
  const before = JSON.stringify(tree);
  remarkVideoEmbeds()(tree);
  expect(JSON.stringify(tree)).toBe(before);
});
