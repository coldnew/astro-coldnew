import type { LanguageRegistration } from 'shiki';

export const uLanguage: LanguageRegistration = {
  name: 'u',
  scopeName: 'source.u',
  patterns: [
    {
      match: '//.*$',
      name: 'comment.line.double-slash.u',
    },
    {
      begin: '/\\*',
      end: '\\*/',
      name: 'comment.block.u',
    },
    {
      match: '\\b(Name|Tel|Password)\\b',
      name: 'keyword.control.u',
    },
  ],
  repository: {},
};
