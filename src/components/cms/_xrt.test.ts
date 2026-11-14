import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { expect, it } from 'vitest';
import { loadMdx } from './mdx-adapter';
import {
  readXPostCard,
  writeXPostCard,
  type XPostSnapshot,
} from './x-post-model';

it('loads a serialized X post as an editable card', () => {
  const snapshot: XPostSnapshot = {
    author: 'iPad 測試',
    handle: '@ipad_test',
    timestamp: '2026-11-14',
    sourceUrl: 'https://x.com/ipad_test/status/2113601333588857307',
    fetchedAt: '2026-11-14T08:00:00.000Z',
    text: '在 iPad 上跑完整的 Alpine Linux 桌面。',
  };
  const mdx = writeXPostCard(snapshot);
  const tree = unified().use(remarkParse).use(remarkMdx).parse(mdx);
  const post = readXPostCard(tree.children[0]);
  expect(post).toMatchObject(snapshot);

  const { value } = loadMdx(mdx);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'XPostCard',
  ]);
});
