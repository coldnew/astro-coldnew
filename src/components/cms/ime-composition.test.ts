import { expect, test } from 'vitest';
import { ImeComposition } from './ime-composition';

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
  const version = ime.end();
  expect(ime.blocks({ key: 'Enter', isComposing: false })).toBe(true);
  expect(ime.trailingEnter({ key: 'Enter', isComposing: false })).toBe(true);
  expect(ime.trailingEnter({ key: 'Enter', keyCode: 229 })).toBe(false);
  expect(ime.blocks({ key: 'a' })).toBe(true);
  expect(ime.finish(version)).toBe(true);
  expect(ime.blocks({ key: 'Enter' })).toBe(false);
  expect(ime.blocks({ key: 'a' })).toBe(false);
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
