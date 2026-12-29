import { describe, expect, it } from 'vitest';
import { copyFrontmatter } from './page-duplicate';

describe('copyFrontmatter', () => {
  it('drops id, trash and publication state and marks the title', () => {
    expect(
      copyFrontmatter({
        id: 'a',
        deletedAt: 'x',
        published: true,
        title: '筆記',
        tags: ['t'],
      })
    ).toEqual({ title: '筆記 的副本', tags: ['t'] });
    expect(copyFrontmatter({}).title).toBe('未命名筆記 的副本');
  });
});
