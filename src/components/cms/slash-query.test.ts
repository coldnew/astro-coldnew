import { createEditor, Node } from 'slate';
import { describe, expect, it } from 'vitest';
import { deleteSlashQuery } from './slash-query';

const editorWith = (children: any[]) => {
  const slate = createEditor();
  slate.children = [{ type: 'paragraph', children } as any];
  return slate;
};

describe('deleteSlashQuery', () => {
  it('drops the last "/query" and keeps the text before it', () => {
    const slate = editorWith([
      { text: 'a/b keep ' },
      { text: '/ima', bold: true },
    ]);
    deleteSlashQuery(slate);
    expect(Node.string(slate)).toBe('a/b keep ');
  });
  it('leaves a block without a slash alone', () => {
    const slate = editorWith([{ text: 'plain' }]);
    deleteSlashQuery(slate);
    expect(Node.string(slate)).toBe('plain');
  });
});
