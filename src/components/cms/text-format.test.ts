import { createEditor, type Descendant, Editor, type Range } from 'slate';
import { describe, expect, it } from 'vitest';
import {
  clearMarks,
  isMarkActive,
  linkInRange,
  normalizeLinkTarget,
  rangeColor,
  removeLink,
  setColor,
  setLink,
  toggleMark,
} from './text-format';

const make = (children: Descendant[]) => {
  const editor = createEditor();
  editor.isInline = (element) => (element as { type?: string }).type === 'link';
  editor.children = [{ type: 'paragraph', children } as Descendant];
  return editor;
};
const range = (path: number[], from: number, to: number): Range => ({
  anchor: { path, offset: from },
  focus: { path, offset: to },
});
const link = (url: string) =>
  ({ type: 'link', props: { url, nodeType: 'inline' }, children: [] }) as never;

describe('marks', () => {
  it('toggles bold over part of a text and back', () => {
    const editor = make([{ text: 'Hello world' }]);
    toggleMark(editor, range([0, 0], 6, 11), 'bold');
    expect(editor.children[0]).toMatchObject({
      children: [{ text: 'Hello ' }, { text: 'world', bold: true }],
    });
    const bold = range([0, 1], 0, 5);
    expect(isMarkActive(editor, bold, 'bold')).toBe(true);
    toggleMark(editor, bold, 'bold');
    Editor.normalize(editor, { force: true });
    expect(editor.children[0]).toMatchObject({
      children: [{ text: 'Hello world' }],
    });
  });

  it('adds a mark everywhere when only some text has it', () => {
    const editor = make([
      { text: 'ab', italic: true } as never,
      { text: 'cd' },
    ]);
    const all: Range = {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 1], offset: 2 },
    };
    expect(isMarkActive(editor, all, 'italic')).toBe(false);
    toggleMark(editor, all, 'italic');
    expect(isMarkActive(editor, all, 'italic')).toBe(true);
  });

  it('clears every mark in the range', () => {
    const editor = make([
      { text: 'x', bold: true, code: true, strike: true } as never,
    ]);
    clearMarks(editor, range([0, 0], 0, 1));
    expect(editor.children[0]).toMatchObject({ children: [{ text: 'x' }] });
    expect(Object.keys((editor.children[0] as any).children[0])).toEqual([
      'text',
    ]);
  });
});

describe('links', () => {
  it('wraps the selection and edits the URL inside an existing link', () => {
    const editor = make([{ text: 'see the docs here' }]);
    setLink(editor, range([0, 0], 8, 12), 'https://a.example', link);
    const paragraph = editor.children[0] as any;
    expect(paragraph.children[1]).toMatchObject({
      type: 'link',
      props: { url: 'https://a.example' },
      children: [{ text: 'docs' }],
    });
    const inside = range([0, 1, 0], 1, 3);
    expect(linkInRange(editor, inside)?.url).toBe('https://a.example');
    setLink(editor, inside, 'page:abc', link);
    expect((editor.children[0] as any).children[1].props.url).toBe('page:abc');
    expect((editor.children[0] as any).children[1].children[0].text).toBe(
      'docs'
    );
  });

  it('replaces overlapping links with one link over the selection', () => {
    const editor = make([
      { text: 'a ' },
      link('https://old.example'),
      { text: ' b' },
    ]);
    (editor.children[0] as any).children[1].children = [{ text: 'old' }];
    const across: Range = {
      anchor: { path: [0, 0], offset: 0 },
      focus: { path: [0, 2], offset: 2 },
    };
    setLink(editor, across, 'https://new.example', link);
    Editor.normalize(editor, { force: true });
    const links = (editor.children[0] as any).children.filter(
      (node: any) => node.type === 'link'
    );
    expect(links).toHaveLength(1);
    expect(links[0].props.url).toBe('https://new.example');
    expect(Editor.string(editor, [0])).toBe('a old b');
  });

  it('removes a link and keeps its text', () => {
    const editor = make([
      { text: 'x ' },
      link('https://a.example'),
      { text: '' },
    ]);
    (editor.children[0] as any).children[1].children = [{ text: 'site' }];
    removeLink(editor, range([0, 1, 0], 0, 4));
    expect(Editor.string(editor, [0])).toBe('x site');
    expect(linkInRange(editor, range([0, 0], 0, 1))).toBeNull();
  });

  it('accepts safe link targets only', () => {
    expect(normalizeLinkTarget('example.com/docs')).toBe(
      'https://example.com/docs'
    );
    expect(normalizeLinkTarget(' https://a.b ')).toBe('https://a.b');
    expect(normalizeLinkTarget('page:123')).toBe('page:123');
    expect(normalizeLinkTarget('mailto:me@a.b')).toBe('mailto:me@a.b');
    expect(normalizeLinkTarget('#section')).toBe('#section');
    expect(normalizeLinkTarget('./img.png')).toBe('./img.png');
    expect(normalizeLinkTarget('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkTarget('ftp:x')).toBeNull();
    expect(normalizeLinkTarget('not a url')).toBeNull();
    expect(normalizeLinkTarget('rust')).toBeNull();
  });
});

describe('colors', () => {
  it('sets, reads and removes text and background colors', () => {
    const editor = make([{ text: 'Hello world' }]);
    setColor(editor, range([0, 0], 0, 5), 'color', 'red');
    setColor(editor, range([0, 0], 0, 5), 'bg', 'yellow');
    expect(editor.children[0]).toMatchObject({
      children: [
        { text: 'Hello', color: 'red', bg: 'yellow' },
        { text: ' world' },
      ],
    });
    expect(rangeColor(editor, range([0, 0], 0, 5), 'color')).toBe('red');
    // Mixed ranges report no single color.
    expect(
      rangeColor(
        editor,
        {
          anchor: { path: [0, 0], offset: 0 },
          focus: { path: [0, 1], offset: 3 },
        },
        'color'
      )
    ).toBeNull();
    setColor(editor, range([0, 0], 0, 5), 'color', '');
    expect(rangeColor(editor, range([0, 0], 0, 5), 'color')).toBe('');
    expect(
      (editor.children[0] as never as { children: object[] }).children[0]
    ).toEqual({
      text: 'Hello',
      bg: 'yellow',
    });
  });

  it('clear formatting also removes underline and colors', () => {
    const editor = make([
      {
        text: 'Hi',
        underline: true,
        color: 'red',
        bg: 'gray',
        bold: true,
      } as never,
    ]);
    clearMarks(editor, range([0, 0], 0, 2));
    expect(editor.children[0]).toMatchObject({ children: [{ text: 'Hi' }] });
    expect(
      Object.keys(
        (editor.children[0] as never as { children: object[] }).children[0]
      )
    ).toEqual(['text']);
  });
});
