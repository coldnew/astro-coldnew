import matter from 'gray-matter';
import { expect, test } from 'vitest';
import { readableYaml, stringifyNote } from './note-paths.mjs';

test('emoji stay readable in frontmatter and round-trip', () => {
  const data = {
    title: '筆記 📘',
    icon: '🧪',
    note: 'literal \\U0001F4D8 text',
    mixed: '👩‍💻 dev',
  };
  const text = stringifyNote('Body\n', data);
  expect(text).toContain('icon: "🧪"');
  expect(text).toContain('📘');
  expect(text).not.toMatch(/(^|[^\\])\\U0001F9EA/);
  expect(matter(text).data).toEqual(data);
  expect(matter(text).content).toBe('Body\n');
});

test('only unescaped \\U sequences are rewritten', () => {
  expect(readableYaml('a: "\\U0001F600"\n')).toBe('a: "😀"\n');
  expect(readableYaml('a: "\\\\U0001F600"\n')).toBe('a: "\\\\U0001F600"\n');
  expect(readableYaml('a: "\\\\\\U0001F600"\n')).toBe('a: "\\\\😀"\n');
  expect(readableYaml('plain: text\n')).toBe('plain: text\n');
});
