import { expect, test } from 'vitest';
import { textFingerprint } from '../../lib/editor-draft.mjs';
import { planEditorProposal } from './chat-editor-proposal';
import {
  describeQuestion,
  PAGE_TASKS,
  replyInsertion,
  taskQuestion,
} from './chat-reply';

const [draftTask] = PAGE_TASKS;

test('a task sends its prompt and shows only its name', () => {
  const plain = taskQuestion(draftTask.prompt, '  ');
  expect(plain).toBe(draftTask.prompt);
  expect(describeQuestion(plain)).toEqual({ task: '續寫草稿', extra: '' });
  const more = taskQuestion(draftTask.prompt, ' 寫成條列 ');
  expect(describeQuestion(more)).toEqual({
    task: '續寫草稿',
    extra: '寫成條列',
  });
  expect(describeQuestion('自己問的問題')).toEqual({
    task: '',
    extra: '自己問的問題',
  });
});

test('a reply goes at the end of the note, or after the selected paragraph', () => {
  const markdown = '第一段。\n\n第二段。\n\n第三段。\n';
  const end = replyInsertion(
    { revision: 'r1', markdown },
    '\n新段落。\n',
    'p',
    'x'
  );
  expect(end.markdown).toBe('第一段。\n\n第二段。\n\n第三段。\n\n新段落。\n');
  const middle = replyInsertion(
    { revision: 'r1', markdown, selection: { start: 7, end: 9 } },
    '新段落。',
    'p',
    'x'
  );
  expect(middle.markdown).toBe(
    '第一段。\n\n第二段。\n\n新段落。\n\n第三段。\n'
  );
  expect(
    replyInsertion({ revision: 'r1', markdown: '' }, '新段落。', 'p', 'x')
      .markdown
  ).toBe('新段落。\n');
});

test('the editor accepts the insertion only on the text it was made from', () => {
  const markdown = '原文。\n';
  const proposal = replyInsertion(
    { revision: 'r1', markdown },
    '新段落。',
    'p',
    'x'
  );
  expect(proposal).toMatchObject({
    kind: 'edit',
    base: 'editor',
    baseFingerprint: textFingerprint(markdown),
  });
  const state = {
    pageId: 'p',
    revision: 'r1',
    markdown,
    locked: false,
    conflict: false,
    form: { title: '', description: '', tags: '' },
  };
  const plan = planEditorProposal(proposal, state);
  expect('error' in plan).toBe(false);
  expect(
    planEditorProposal(proposal, { ...state, markdown: '已改過。\n' })
  ).toEqual({ error: '編輯器內容在 AI 提出建議後已變更，請重新請 AI 修改' });
});
