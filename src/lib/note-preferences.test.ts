import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  effectivePageDefaults,
  effectiveSidebarHidden,
  mergePreferences,
  normalizePreferences,
  partialPageDefaults,
} from './note-preferences';

describe('note preferences', () => {
  it('fills defaults and drops invalid saved values', () => {
    expect(normalizePreferences(undefined)).toEqual(DEFAULT_PREFERENCES);
    expect(
      normalizePreferences({
        startPage: 'last',
        weekStart: 1,
        spellcheck: true,
        pageDefaults: { fullWidth: true, font: 'comic' },
        sidebarHidden: ['tree', 'nope', 'home', 'tree'],
      })
    ).toEqual({
      startPage: 'last',
      weekStart: 1,
      spellcheck: true,
      pageDefaults: { fullWidth: true, smallText: false, font: '' },
      sidebarHidden: ['home', 'tree'],
    });
  });

  it('merges a valid change and rejects an invalid one', () => {
    const next = mergePreferences(DEFAULT_PREFERENCES, {
      weekStart: 1,
      pageDefaults: { smallText: true },
    });
    expect(next.weekStart).toBe(1);
    expect(next.pageDefaults).toEqual({
      fullWidth: false,
      smallText: true,
      font: '',
    });
    expect(DEFAULT_PREFERENCES.pageDefaults.smallText).toBe(false);
    expect(() => mergePreferences(next, { weekStart: 2 })).toThrow();
    expect(() => mergePreferences(next, { theme: 'dark' })).toThrow();
    expect(() =>
      mergePreferences(next, { pageDefaults: { font: 'comic' } })
    ).toThrow();
    expect(() =>
      mergePreferences(next, { sidebarHidden: ['tree', 'nope'] })
    ).toThrow();
  });

  it('lets a workspace override only what it sets', () => {
    const preferences = mergePreferences(DEFAULT_PREFERENCES, {
      pageDefaults: { fullWidth: true },
      sidebarHidden: ['chats'],
    });
    expect(
      effectivePageDefaults(preferences, { pageDefaults: { font: 'mono' } })
    ).toEqual({ fullWidth: true, smallText: false, font: 'mono' });
    expect(effectiveSidebarHidden(preferences, {})).toEqual(['chats']);
    expect(effectiveSidebarHidden(preferences, { sidebarHidden: [] })).toEqual(
      []
    );
    expect(partialPageDefaults({ fullWidth: 'yes', smallText: true })).toEqual({
      smallText: true,
    });
  });
});
