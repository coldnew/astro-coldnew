import { expect, test } from 'vitest';
import { ImeComposition, ImeHeld } from './ime-composition';

test('composition state protects all keys even when Safari omits the flag', () => {
  const ime = new ImeComposition();
  ime.start();
  for (const key of [
    'Enter',
    'Backspace',
    'Delete',
    '/',
    '@',
    '[',
    ':',
    ' ',
    'Tab',
  ]) {
    expect(ime.blocks({ key, isComposing: false })).toBe(true);
    expect(ime.trailingEnter({ key, isComposing: false })).toBe(false);
  }
});

test('native composition and legacy 229 are protected independently of state', () => {
  const ime = new ImeComposition();
  expect(ime.blocks({ key: 'Enter', isComposing: true })).toBe(true);
  expect(ime.blocks({ key: 'Enter', keyCode: 229 })).toBe(true);
  expect(ime.blocks({ key: 'Enter', keyCode: 13 })).toBe(false);
});

test('end-before-confirm Enter is consumed for the commit frame only', () => {
  const ime = new ImeComposition();
  ime.start();
  ime.press({ key: 'a', keyCode: 229 });
  const version = ime.end();
  expect(ime.blocks({ key: 'Enter', isComposing: false })).toBe(true);
  expect(ime.trailingEnter({ key: 'Enter', isComposing: false })).toBe(true);
  expect(ime.trailingEnter({ key: 'Enter', keyCode: 229 })).toBe(false);
  expect(ime.blocks({ key: 'a' })).toBe(true);
  expect(ime.finish(version)).toBe(true);
  expect(ime.blocks({ key: 'Enter' })).toBe(false);
  expect(ime.blocks({ key: 'a' })).toBe(false);
});

test('the commit frame protects keys only after a key-driven composition', () => {
  // Text inserted as a composition with no IME key (dictation, handwriting
  // picked by tap, Firefox automation) has no confirming Enter to wait for.
  const inserted = new ImeComposition();
  inserted.start();
  inserted.end();
  expect(inserted.blocks({ key: 'Enter', keyCode: 13 })).toBe(false);
  expect(inserted.trailingEnter({ key: 'Enter', keyCode: 13 })).toBe(false);
  expect(inserted.blocks({ key: 'a' })).toBe(false);
  // Safari's first IME key (229) arrives before compositionstart.
  const typed = new ImeComposition();
  typed.press({ key: 'Process', keyCode: 229 });
  typed.start();
  typed.end();
  expect(typed.trailingEnter({ key: 'Enter', keyCode: 13 })).toBe(true);
  // A key while composing counts as well, flag or not.
  const pressed = new ImeComposition();
  pressed.start();
  pressed.press({ key: 'a', isComposing: false });
  pressed.end();
  expect(pressed.trailingEnter({ key: 'Enter', keyCode: 13 })).toBe(true);
  // Ordinary keys before the composition do not.
  const plain = new ImeComposition();
  plain.press({ key: 'a', keyCode: 65 });
  plain.start();
  plain.end();
  expect(plain.blocks({ key: 'Enter', keyCode: 13 })).toBe(false);
  // The next composition starts over.
  typed.start();
  typed.end();
  expect(typed.trailingEnter({ key: 'Enter', keyCode: 13 })).toBe(false);
});

test('a new composition or a page change invalidates old commit callbacks', () => {
  const ime = new ImeComposition();
  ime.start();
  const old = ime.end();
  ime.start();
  expect(ime.finish(old)).toBe(false);
  expect(ime.active).toBe(true);
  const current = ime.end();
  ime.cancel();
  expect(ime.finish(current)).toBe(false);
  expect(ime.blocks({ key: 'Enter' })).toBe(false);
});

test('a picker closed by composition is handed back once, after it settles', () => {
  const held = new ImeHeld<{ query: string }>();
  expect(held.take()).toBeNull();
  held.keep({ query: '' });
  // A second composition starts with the picker already closed.
  held.keep(null);
  expect(held.take()).toEqual({ query: '' });
  expect(held.take()).toBeNull();
});
