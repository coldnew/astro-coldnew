import type { LanguageRegistration } from 'shiki';

// Display grammars for historical code fences, never document loaders/converters.
const common = [
  {
    name: 'string.quoted.double',
    begin: '"',
    end: '"',
    patterns: [{ name: 'constant.character.escape', match: '\\\\.' }],
  },
  {
    name: 'constant.numeric',
    match: '\\b(?:0x[0-9a-fA-F]+|[0-9]+(?:\\.[0-9]+)?)\\b',
  },
];
export const extraGrammars: LanguageRegistration[] = [
  {
    name: 'u',
    repository: {},
    scopeName: 'source.u',
    patterns: [
      { name: 'comment.line.double-slash', match: '//.*$' },
      { name: 'comment.block', begin: '/\\*', end: '\\*/' },
      { name: 'keyword.control', match: '\\b(?:Name|Tel|Password)\\b' },
      ...common,
    ],
  },
  {
    name: 'org',
    repository: {},
    scopeName: 'text.org-example',
    patterns: [
      { name: 'markup.heading', match: '^\\*+\\s+.*$' },
      { name: 'keyword.control', match: '(?i)^\\s*#\\+[A-Z_]+:' },
      { name: 'keyword.control', match: '(?i)^\\s*#\\+(?:BEGIN|END)_[A-Z_]+' },
      { name: 'markup.underline.link', match: '\\[\\[[^\\n]+?\\]\\]' },
      { name: 'string.other', match: '[=~][^=~\\n]+[=~]' },
      ...common,
    ],
  },
  {
    name: 'snippet',
    repository: {},
    scopeName: 'source.yasnippet',
    patterns: [
      {
        name: 'keyword.control',
        match: '^#\\s*(?:name|key|group|condition|expand-env):|^# --$',
      },
      { name: 'comment.line', match: '^#.*$' },
      {
        name: 'variable.other',
        match: '\\$\\{[0-9]+(?::[^}]*)?\\}|\\$[0-9]+|\\$[A-Z_][A-Z_0-9]*',
      },
      ...common,
    ],
  },
  {
    name: 'mail',
    repository: {},
    scopeName: 'text.mail',
    patterns: [
      { name: 'entity.name.tag', match: '^[A-Za-z][A-Za-z0-9-]*(?=:)' },
      { name: 'markup.quote', match: '^>.*$' },
      {
        name: 'markup.underline.link',
        match: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
      },
      ...common,
    ],
  },
];

export function newlispGrammar(
  base: LanguageRegistration
): LanguageRegistration {
  return {
    ...base,
    name: 'newlisp',
    aliases: [],
    scopeName: 'source.newlisp',
    patterns: [
      {
        name: 'keyword.control',
        match: '\\b(?:define|println|load|import|set|let|fn|lambda)\\b',
      },
      ...base.patterns,
    ],
  };
}
