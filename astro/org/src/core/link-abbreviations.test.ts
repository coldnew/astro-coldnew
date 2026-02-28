import { describe, expect, it } from 'vitest';
import {
  expandLinkAbbreviation,
  extractLinkAbbreviations,
} from './link-abbreviations';

describe('extractLinkAbbreviations', () => {
  it('should extract single link abbreviation', () => {
    const content = '#+LINK: kiro https://kiro.dev/';
    const result = extractLinkAbbreviations(content);

    expect(result).toEqual({
      kiro: 'https://kiro.dev/',
    });
  });

  it('should extract multiple link abbreviations', () => {
    const content = `#+LINK: kiro https://kiro.dev/
#+LINK: kiro-cli https://kiro.dev/cli/
#+LINK: opencode https://opencode.ai/`;

    const result = extractLinkAbbreviations(content);

    expect(result).toEqual({
      kiro: 'https://kiro.dev/',
      'kiro-cli': 'https://kiro.dev/cli/',
      opencode: 'https://opencode.ai/',
    });
  });

  it('should handle case-insensitive keys', () => {
    const content = '#+LINK: KIRO https://kiro.dev/';
    const result = extractLinkAbbreviations(content);

    expect(result).toEqual({
      kiro: 'https://kiro.dev/',
    });
  });

  it('should ignore non-link keywords', () => {
    const content = `#+TITLE: Test
#+LINK: kiro https://kiro.dev/
#+AUTHOR: Test Author`;

    const result = extractLinkAbbreviations(content);

    expect(result).toEqual({
      kiro: 'https://kiro.dev/',
    });
  });

  it('should return empty object when no link abbreviations', () => {
    const content = `#+TITLE: Test
#+AUTHOR: Test Author`;

    const result = extractLinkAbbreviations(content);

    expect(result).toEqual({});
  });
});

describe('expandLinkAbbreviation', () => {
  const abbreviations = {
    kiro: 'https://kiro.dev/',
    'kiro-cli': 'https://kiro.dev/cli/',
    opencode: 'https://opencode.ai/',
  };

  it('should expand abbreviation without colon', () => {
    const result = expandLinkAbbreviation('kiro', abbreviations);
    expect(result).toBe('https://kiro.dev/');
  });

  it('should expand abbreviation with path suffix', () => {
    const result = expandLinkAbbreviation('kiro:docs', abbreviations);
    expect(result).toBe('https://kiro.dev/docs');
  });

  it('should expand abbreviation with nested path', () => {
    const result = expandLinkAbbreviation('kiro:docs/guide', abbreviations);
    expect(result).toBe('https://kiro.dev/docs/guide');
  });

  it('should handle hyphenated abbreviations', () => {
    const result = expandLinkAbbreviation('kiro-cli', abbreviations);
    expect(result).toBe('https://kiro.dev/cli/');
  });

  it('should handle hyphenated abbreviations with path', () => {
    const result = expandLinkAbbreviation('kiro-cli:install', abbreviations);
    expect(result).toBe('https://kiro.dev/cli/install');
  });

  it('should return original link if not an abbreviation', () => {
    const result = expandLinkAbbreviation('https://example.com', abbreviations);
    expect(result).toBe('https://example.com');
  });

  it('should return original link if abbreviation not found', () => {
    const result = expandLinkAbbreviation('unknown:path', abbreviations);
    expect(result).toBe('unknown:path');
  });

  it('should handle case-insensitive abbreviation keys', () => {
    const result = expandLinkAbbreviation('KIRO', abbreviations);
    expect(result).toBe('https://kiro.dev/');
  });

  it('should handle case-insensitive abbreviation keys with path', () => {
    const result = expandLinkAbbreviation('KIRO:docs', abbreviations);
    expect(result).toBe('https://kiro.dev/docs');
  });
});
