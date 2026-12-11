import { expect, test } from 'vitest';
import {
  actionPrompt,
  INLINE_AI_ACTIONS,
  inlineAiActions,
  isEmptyParagraph,
  isInlineAiShortcut,
  readSpaceTrigger,
  writeSpaceTrigger,
} from './inline-ai';

const key = (overrides: Partial<Parameters<typeof isInlineAiShortcut>[0]>) => ({
  key: 'j',
  code: 'KeyJ',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

test('⌘J on macOS and Ctrl+J elsewhere open inline AI, never while composing', () => {
  expect(isInlineAiShortcut(key({ metaKey: true }), true)).toBe(true);
  expect(isInlineAiShortcut(key({ ctrlKey: true }), true)).toBe(false);
  expect(isInlineAiShortcut(key({ ctrlKey: true }), false)).toBe(true);
  expect(isInlineAiShortcut(key({ metaKey: true }), false)).toBe(false);
  expect(isInlineAiShortcut(key({ metaKey: true, shiftKey: true }), true)).toBe(
    false
  );
  expect(
    isInlineAiShortcut(key({ metaKey: true, isComposing: true }), true)
  ).toBe(false);
  expect(isInlineAiShortcut(key({ metaKey: true, keyCode: 229 }), true)).toBe(
    false
  );
  // Other keyboard layouts still report the physical J key.
  expect(isInlineAiShortcut(key({ metaKey: true, key: 'ㄨ' }), true)).toBe(
    true
  );
});

test('only a truly empty paragraph counts as an empty line', () => {
  const paragraph = (children: unknown[]) => [{ type: 'paragraph', children }];
  expect(isEmptyParagraph('Paragraph', paragraph([{ text: '' }]))).toBe(true);
  expect(isEmptyParagraph('Paragraph', paragraph([{ text: ' ' }]))).toBe(false);
  expect(isEmptyParagraph('Code', paragraph([{ text: '' }]))).toBe(false);
  expect(isEmptyParagraph('HeadingOne', paragraph([{ text: '' }]))).toBe(false);
  // A mention or link is content even though it has no plain text.
  expect(
    isEmptyParagraph(
      'Paragraph',
      paragraph([
        { text: '' },
        { type: 'mention', children: [{ text: '' }] },
        { text: '' },
      ])
    )
  ).toBe(false);
  expect(isEmptyParagraph('Paragraph', [])).toBe(false);
  expect(isEmptyParagraph('Paragraph', undefined)).toBe(false);
});

test('actions filter by what is typed and fit the target', () => {
  expect(inlineAiActions('selection', '').map((action) => action.id)).toEqual(
    INLINE_AI_ACTIONS.filter((action) =>
      action.kinds.includes('selection')
    ).map((action) => action.id)
  );
  // Whole-article actions are offered only for the document.
  expect(inlineAiActions('document', '').map((action) => action.id)).toEqual(
    expect.arrayContaining(['article-draft', 'article-review'])
  );
  expect(
    inlineAiActions('selection', '').map((action) => action.id)
  ).not.toContain('article-draft');
  expect(inlineAiActions('empty', '').map((action) => action.id)).toEqual([
    'summary',
    'continue',
  ]);
  expect(inlineAiActions('block', '翻').map((action) => action.id)).toEqual([
    'translate',
  ]);
  expect(inlineAiActions('block', 'TONE').map((action) => action.id)).toEqual([
    'tone',
  ]);
  expect(inlineAiActions('block', '請幫我寫一首詩')).toEqual([]);
});

test('an option adds its own instruction to the action prompt', () => {
  const translate = INLINE_AI_ACTIONS.find(
    (action) => action.id === 'translate'
  );
  if (!translate) throw new Error('missing translate');
  expect(actionPrompt(translate, 'en')).toContain('英文');
  expect(actionPrompt(translate)).toBe(translate.prompt);
});

test('the empty-line Space trigger is on unless turned off', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
    removeItem: (name: string) => void values.delete(name),
  };
  expect(readSpaceTrigger(storage)).toBe(true);
  writeSpaceTrigger(storage, false);
  expect(readSpaceTrigger(storage)).toBe(false);
  writeSpaceTrigger(storage, true);
  expect(readSpaceTrigger(storage)).toBe(true);
  expect(
    readSpaceTrigger({
      getItem: () => {
        throw new Error('blocked');
      },
    })
  ).toBe(true);
});
