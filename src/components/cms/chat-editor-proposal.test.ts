import { describe, expect, it } from 'vitest';
import { textFingerprint } from '../../lib/editor-draft.mjs';
import {
  type EditorProposal,
  type EditorState,
  planEditorProposal,
  planEditorRevert,
} from './chat-editor-proposal';

const draft = '# 標題\n\n未儲存的段落\n';
const state: EditorState = {
  pageId: 'p1',
  revision: 'r1',
  markdown: draft,
  locked: false,
  conflict: false,
  form: { title: '舊標題', description: '', tags: 'a' },
};
const proposal: EditorProposal = {
  id: 'x',
  kind: 'edit',
  pageId: 'p1',
  revision: 'r1',
  base: 'editor',
  baseFingerprint: textFingerprint(draft),
  markdown: '# 標題\n\n改寫後的段落\n',
};

describe('editor proposals', () => {
  it('applies on the exact text it was made from', () => {
    expect(planEditorProposal(proposal, state)).toEqual({
      before: { markdown: draft, form: {} },
      after: { markdown: proposal.markdown, form: {} },
    });
  });

  it('refuses when the editor text, revision or page changed', () => {
    const cases: [Partial<EditorState>, string][] = [
      [{ markdown: `${draft}再打字` }, '已變更'],
      [{ revision: 'r2' }, '筆記已更新'],
      [{ pageId: 'p2' }, '開啟'],
      [{ locked: true }, '鎖定'],
      [{ conflict: true }, '衝突'],
    ];
    for (const [change, message] of cases) {
      const result = planEditorProposal(proposal, { ...state, ...change });
      expect(result).toHaveProperty('error');
      expect((result as { error: string }).error).toContain(message);
    }
    expect(
      planEditorProposal({ ...proposal, base: undefined }, state)
    ).toHaveProperty('error');
  });

  it('applies property fields to the form', () => {
    const result = planEditorProposal(
      {
        ...proposal,
        kind: 'properties',
        markdown: undefined,
        frontmatter: { title: '新標題', tags: ['x', 'y'] },
      },
      state
    );
    expect(result).toEqual({
      before: { markdown: draft, form: { title: '舊標題', tags: 'a' } },
      after: { markdown: draft, form: { title: '新標題', tags: 'x, y' } },
    });
  });

  it('reverts only while nothing changed after applying', () => {
    const record = planEditorProposal(proposal, state);
    if ('error' in record) throw new Error(record.error);
    const applied = { ...state, markdown: record.after.markdown };
    expect(planEditorRevert(record, applied)).toEqual(record.before);
    expect(
      planEditorRevert(record, { ...applied, markdown: `${applied.markdown}x` })
    ).toHaveProperty('error');
    expect(planEditorRevert(undefined, applied)).toHaveProperty('error');
  });
});
