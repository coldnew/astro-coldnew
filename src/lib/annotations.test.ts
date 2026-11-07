import { expect, test } from 'vitest';
import {
  createAnnotation,
  readAnnotations,
  reviseAnnotation,
} from './annotations.mjs';

test('legacy notes are page memos without modifying their raw fields or public choices', () => {
  const values = [
    { id: 'one', text: 'Legacy', export: true, custom: { keep: true } },
    'unknown',
    { id: 'future', version: 99, text: 'Future' },
  ];
  const before = JSON.stringify(values);
  const notes = readAnnotations(values);
  expect(notes[0]).toMatchObject({
    supported: true,
    target: { type: 'page' },
    exported: true,
  });
  expect(notes[1].supported).toBe(false);
  expect(notes[2].supported).toBe(false);
  expect(JSON.stringify(values)).toBe(before);
});
test('new comments are private and empty composers cannot create file entries', () => {
  expect(() => createAnnotation({ id: 'one', text: ' ' })).toThrow('空白');
  expect(
    createAnnotation({ id: 'one', text: ' Thought ', now: 'time' })
  ).toMatchObject({
    id: 'one',
    text: 'Thought',
    status: 'open',
    export: false,
    target: { type: 'page' },
  });
});
test('resolve and reopen preserve export, unknown fields and unsupported siblings', () => {
  const values = [
    { id: 'one', text: 'Thought', export: true, custom: { keep: true } },
    { strange: 'preserve' },
  ];
  const resolved = reviseAnnotation(
    values,
    'one',
    { status: 'resolved' },
    'time'
  );
  expect(resolved[0]).toMatchObject({
    export: true,
    custom: { keep: true },
    status: 'resolved',
  });
  expect(resolved[1]).toBe(values[1]);
  expect(values[0]).not.toHaveProperty('status');
  expect(
    reviseAnnotation(resolved, 'one', { status: 'open' })[0]
  ).toMatchObject({ id: 'one', export: true, status: 'open' });
});
test('duplicate IDs and future targets remain visible but cannot be silently overwritten', () => {
  const duplicate = [
    { id: 'one', text: 'A' },
    { id: 'one', text: 'B' },
  ];
  expect(readAnnotations(duplicate).every((entry) => !entry.supported)).toBe(
    true
  );
  expect(() =>
    reviseAnnotation(duplicate, 'one', { text: 'overwrite' })
  ).toThrow('安全修改');
  const future = [
    { id: 'future', text: 'keep', target: { type: 'image', future: true } },
  ];
  expect(readAnnotations(future)[0]).toMatchObject({
    supported: false,
    text: 'keep',
  });
  expect(() =>
    reviseAnnotation(future, 'future', { target: { type: 'page' } })
  ).toThrow();
});
