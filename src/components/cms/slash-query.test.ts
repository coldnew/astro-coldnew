import { createEditor, Node } from 'slate';
import { describe, expect, it } from 'vitest';
import { deleteSlashQuery, onlySlashQuery } from './slash-query';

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

describe('onlySlashQuery', () => {
  it('is true for a block holding only the command', () => {
    expect(onlySlashQuery(editorWith([{ text: '  /ima' }]))).toBe(true);
    expect(onlySlashQuery(editorWith([{ text: '' }]))).toBe(true);
    expect(onlySlashQuery(undefined)).toBe(true);
  });
  it('is false when text comes before the command', () => {
    expect(onlySlashQuery(editorWith([{ text: 'keep /ima' }]))).toBe(false);
    expect(onlySlashQuery(editorWith([{ text: 'no slash' }]))).toBe(false);
  });
});
