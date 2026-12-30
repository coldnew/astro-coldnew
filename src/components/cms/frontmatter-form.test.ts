import { describe, expect, it } from 'vitest';
import {
  buildFrontmatter,
  draftSignature,
  EMPTY_FORM,
  type FormState,
  getFormState,
  newPageForm,
} from './frontmatter-form';

const BASE: FormState = {
  workspaceId: 'blog',
  title: 'Title',
  description: 'About',
  date: '2020-01-02',
  updatedDate: '',
  tags: '',
  category: '',
  published: false,
  slug: 'title',
  parentId: '',
  order: 0,
};

const page = (frontmatter: Record<string, unknown>, path = 'notes/a.mdx') => ({
  workspaceId: 'personal',
  path,
  frontmatter,
});

describe('EMPTY_FORM', () => {
  it('is a private, untitled page dated today in the personal workspace', () => {
    const { date, ...rest } = EMPTY_FORM;
    expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rest).toStrictEqual({
      workspaceId: 'personal',
      title: '',
      description: '',
      updatedDate: '',
      tags: '',
      category: '',
      published: false,
      slug: '',
      parentId: '',
      order: 0,
    });
  });
});

describe('getFormState', () => {
  it('reads a full frontmatter', () => {
    const annotations = [{ id: 'n1' }];
    const source = { revision: 'abc' };
    expect(
      getFormState(
        page({
          title: 'Hello',
          description: 'World',
          date: '2017-05-11T08:30:00.000Z',
          updatedDate: '2018-01-02',
          tags: ['a', 'b'],
          category: 'Notes',
          published: true,
          parentId: 'p1',
          order: 3,
          icon: '📘',
          cover: '/cover.png',
          fullWidth: true,
          smallText: true,
          font: 'serif',
          locked: true,
          template: true,
          dailyTemplate: true,
          annotations,
          aiSummary: 'Short',
          aiSummarySource: source,
          notByAi: true,
        })
      )
    ).toStrictEqual({
      workspaceId: 'personal',
      title: 'Hello',
      description: 'World',
      date: '2017-05-11',
      updatedDate: '2018-01-02',
      tags: 'a, b',
      category: 'Notes',
      published: true,
      parentId: 'p1',
      order: 3,
      slug: 'notes/a',
      icon: '📘',
      cover: '/cover.png',
      fullWidth: true,
      smallText: true,
      font: 'serif',
      locked: true,
      template: true,
      dailyTemplate: true,
      annotations,
      aiSummary: 'Short',
      aiSummarySource: source,
      notByAi: true,
    });
  });

  it('fills defaults for an empty frontmatter', () => {
    expect(getFormState(page({}))).toStrictEqual({
      workspaceId: 'personal',
      title: '',
      description: '',
      date: '',
      updatedDate: '',
      tags: '',
      category: '',
      // Only an explicit `published: false` is private.
      published: true,
      parentId: '',
      order: 0,
      slug: 'notes/a',
      icon: '',
      cover: '',
      fullWidth: false,
      smallText: false,
      font: '',
      locked: false,
      template: false,
      dailyTemplate: false,
      annotations: undefined,
      aiSummary: undefined,
      aiSummarySource: undefined,
      notByAi: undefined,
    });
  });

  it('treats only `published: false` as unpublished', () => {
    expect(getFormState(page({ published: false })).published).toBe(false);
    expect(getFormState(page({ published: 'false' })).published).toBe(true);
    expect(getFormState(page({ published: null })).published).toBe(true);
    expect(getFormState(page({ published: 0 })).published).toBe(true);
  });

  it('falls back to the legacy `updated` key', () => {
    expect(
      getFormState(page({ updated: '2019-09-09T00:00:00Z' }))
    ).toMatchObject({ updatedDate: '2019-09-09' });
    expect(
      getFormState(page({ updatedDate: '2020-02-02', updated: '2019-09-09' }))
        .updatedDate
    ).toBe('2020-02-02');
    // A present but non-string `updatedDate` still wins over `updated`.
    expect(
      getFormState(page({ updatedDate: 5, updated: '2019-09-09' })).updatedDate
    ).toBe('');
  });

  it('ignores values of the wrong type', () => {
    expect(
      getFormState(
        page({
          title: 5,
          description: ['x'],
          date: new Date('2020-01-02'),
          tags: 7,
          category: { a: 1 },
          parentId: 9,
          order: '3',
          icon: 1,
          cover: null,
          fullWidth: 'true',
          smallText: 1,
          font: 'comic',
          locked: 'yes',
          template: 'true',
          dailyTemplate: 1,
          annotations: 'none',
          aiSummary: 4,
        })
      )
    ).toMatchObject({
      title: '',
      description: '',
      date: '',
      tags: '',
      category: '',
      parentId: '',
      order: 0,
      icon: '',
      cover: '',
      fullWidth: false,
      smallText: false,
      font: '',
      locked: false,
      template: false,
      dailyTemplate: false,
      annotations: undefined,
      aiSummary: undefined,
    });
  });

  it('keeps list strings and unknown declaration formats as written', () => {
    const form = getFormState(
      page({ tags: 'a; b', category: ['x', 'y'], notByAi: 'handwritten' })
    );
    expect(form.tags).toBe('a; b');
    expect(form.category).toBe('x, y');
    expect(form.notByAi).toBe('handwritten');
    expect(getFormState(page({ font: 'mono' })).font).toBe('mono');
  });

  it('takes the slug from the path without its extension', () => {
    expect(getFormState(page({}, 'a/b.MDX')).slug).toBe('a/b');
    expect(getFormState(page({}, 'post.md')).slug).toBe('post');
    expect(getFormState(page({}, 'post.md.mdx')).slug).toBe('post.md');
    expect(getFormState(page({}, 'post.org')).slug).toBe('post.org');
  });

  it('assumes the blog workspace when none is given', () => {
    expect(
      getFormState({
        ...page({}),
        workspaceId: undefined as unknown as string,
      }).workspaceId
    ).toBe('blog');
    expect(getFormState({ ...page({}), workspaceId: '' }).workspaceId).toBe('');
  });

  it('does not keep keys it does not know', () => {
    expect(getFormState(page({ series: 'x', draft: true }))).not.toHaveProperty(
      'series'
    );
  });
});

describe('buildFrontmatter', () => {
  it('writes the required fields and clears the empty ones', () => {
    expect(buildFrontmatter(BASE)).toStrictEqual({
      workspaceId: 'blog',
      tags: null,
      category: null,
      updatedDate: null,
      parentId: null,
      order: 0,
      title: 'Title',
      description: 'About',
      date: '2020-01-02',
    });
  });

  it('never writes `published` or `slug`', () => {
    const data = buildFrontmatter({ ...BASE, published: true, slug: 'x' });
    expect(data).not.toHaveProperty('published');
    expect(data).not.toHaveProperty('slug');
  });

  it('trims the title and description but not the date', () => {
    expect(
      buildFrontmatter({
        ...BASE,
        title: '  T  ',
        description: '\n D ',
        date: ' 2020-01-02 ',
      })
    ).toMatchObject({ title: 'T', description: 'D', date: ' 2020-01-02 ' });
    expect(
      buildFrontmatter({ ...BASE, title: '   ', description: '', date: '' })
    ).toMatchObject({ title: '', description: '', date: '' });
  });

  it('splits tags into a list', () => {
    expect(buildFrontmatter({ ...BASE, tags: 'a, b;c' }).tags).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(buildFrontmatter({ ...BASE, tags: 'one' }).tags).toEqual(['one']);
    expect(buildFrontmatter({ ...BASE, tags: ' , ' }).tags).toBeNull();
  });

  it('writes one category as a string and several as a list', () => {
    expect(buildFrontmatter({ ...BASE, category: ' Notes ' }).category).toBe(
      'Notes'
    );
    expect(buildFrontmatter({ ...BASE, category: 'a, b' }).category).toEqual([
      'a',
      'b',
    ]);
    expect(buildFrontmatter({ ...BASE, category: ';' }).category).toBeNull();
  });

  it('writes the parent, order and updated date when set', () => {
    expect(
      buildFrontmatter({
        ...BASE,
        parentId: 'p1',
        order: 4,
        updatedDate: '2021-03-04',
      })
    ).toMatchObject({ parentId: 'p1', order: 4, updatedDate: '2021-03-04' });
  });

  it('clears optional fields that are present but empty', () => {
    expect(
      buildFrontmatter({
        ...BASE,
        icon: '',
        cover: '',
        fullWidth: false,
        smallText: false,
        font: '',
        locked: false,
        template: false,
        dailyTemplate: false,
        annotations: [],
        aiSummary: '   ',
      })
    ).toMatchObject({
      icon: null,
      cover: null,
      fullWidth: null,
      smallText: null,
      font: null,
      locked: null,
      template: null,
      dailyTemplate: null,
      annotations: null,
      aiSummary: null,
    });
  });

  it('writes optional fields that are set', () => {
    const annotations = [{ id: 'n1' }];
    const data = buildFrontmatter({
      ...BASE,
      icon: '📘',
      cover: '/c.png',
      fullWidth: true,
      smallText: true,
      font: 'mono',
      locked: true,
      template: true,
      dailyTemplate: true,
      annotations,
      aiSummary: '  Short  ',
    });
    expect(data).toMatchObject({
      icon: '📘',
      cover: '/c.png',
      fullWidth: true,
      smallText: true,
      font: 'mono',
      locked: true,
      template: true,
      dailyTemplate: true,
      aiSummary: 'Short',
    });
    expect(data.annotations).toBe(annotations);
  });

  it('keeps a daily template only on a template', () => {
    expect(
      buildFrontmatter({ ...BASE, template: false, dailyTemplate: true })
        .dailyTemplate
    ).toBeNull();
    expect(
      buildFrontmatter({ ...BASE, dailyTemplate: true }).dailyTemplate
    ).toBeNull();
    expect(buildFrontmatter({ ...BASE, template: true })).not.toHaveProperty(
      'dailyTemplate'
    );
  });

  it('passes the authorship declaration and summary source through', () => {
    expect(buildFrontmatter({ ...BASE, notByAi: false }).notByAi).toBe(false);
    expect(buildFrontmatter({ ...BASE, notByAi: 'handwritten' }).notByAi).toBe(
      'handwritten'
    );
    expect(buildFrontmatter({ ...BASE, notByAi: null }).notByAi).toBeNull();
    const source = { revision: 'abc' };
    expect(
      buildFrontmatter({ ...BASE, aiSummarySource: source }).aiSummarySource
    ).toBe(source);
    expect(
      buildFrontmatter({ ...BASE, aiSummarySource: null }).aiSummarySource
    ).toBeNull();
  });

  it('carries no key the form does not model', () => {
    const form = getFormState(
      page({ title: 'T', date: '2020-01-02', series: 'x', layout: 'wide' })
    );
    expect(buildFrontmatter(form)).toStrictEqual({
      workspaceId: 'personal',
      tags: null,
      category: null,
      updatedDate: null,
      parentId: null,
      order: 0,
      title: 'T',
      description: '',
      date: '2020-01-02',
      icon: null,
      cover: null,
      fullWidth: null,
      smallText: null,
      font: null,
      locked: null,
      template: null,
      dailyTemplate: null,
    });
  });
});

describe('draftSignature', () => {
  it('joins the markdown and the serialized form with a NUL', () => {
    expect(draftSignature('# Hi', { a: 1 })).toBe('# Hi\u0000{"a":1}');
    expect(draftSignature('', undefined)).toBe('\u0000undefined');
  });

  it('depends on key order', () => {
    expect(draftSignature('', { a: 1, b: 2 })).not.toBe(
      draftSignature('', { b: 2, a: 1 })
    );
  });
});

describe('newPageForm', () => {
  const base = {
    workspaceId: 'w',
    layout: {},
    touch: false,
    directories: false,
    id: 'x1',
  };
  it('starts untitled with the layout defaults; empty on touch screens', () => {
    const form = newPageForm({
      ...base,
      layout: { fullWidth: true, font: 'serif' },
    });
    expect(form).toMatchObject({
      title: '未命名筆記',
      slug: 'note-x1',
      fullWidth: true,
      font: 'serif',
      parentId: '',
    });
    expect(newPageForm({ ...base, touch: true }).title).toBe('');
  });
  it('a diary day is titled, dated and named after its date', () => {
    const form = newPageForm({
      ...base,
      daily: '2026-12-30',
      directories: true,
      parentId: 'p',
      touch: true,
    });
    expect(form).toMatchObject({
      title: '2026-12-30',
      daily: '2026-12-30',
      date: '2026-12-30',
      slug: '2026-12-30',
      parentId: 'p',
    });
  });
});
