import type { LanguageRegistration } from 'shiki';

export const orgLanguage: LanguageRegistration = {
  name: 'org',
  scopeName: 'text.org',
  patterns: [
    {
      match: '^(\\*{1,6})\\s+(.*)$',
      captures: {
        '1': { name: 'markup.heading.marker.org' },
        '2': {
          patterns: [
            {
              match: '(\\s+)(:[\\w@]+:)+$',
              captures: {
                '1': { name: 'meta.whitespace.org' },
                '2': { name: 'entity.name.tag.org' },
              },
            },
            { name: 'markup.heading.entity.org' },
          ],
        },
      },
    },
    {
      match: '^#\\s+.*$',
      name: 'comment.line.org',
    },
    {
      match: '^(#\\+[A-Za-z0-9_-]+)(:)(.*)$',
      captures: {
        '1': { name: 'keyword.control.directive.org' },
        '2': { name: 'punctuation.separator.org' },
        '3': { name: 'string.unquoted.org' },
      },
    },
    {
      begin: '^(#\\+begin_src)(\\s+[\\w-]+)?(\\s+.*)?$',
      beginCaptures: {
        '1': { name: 'keyword.control.block.org' },
        '2': { name: 'entity.name.function.org' },
        '3': { name: 'variable.parameter.org' },
      },
      end: '^#\\+end_src\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.block.org' },
      },
      contentName: 'meta.code-block.org',
    },
    {
      begin: '^(#\\+begin_example)\\s*$',
      beginCaptures: {
        '1': { name: 'keyword.control.block.org' },
      },
      end: '^#\\+end_example\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.block.org' },
      },
      contentName: 'markup.quote.org',
    },
    {
      begin: '^(#\\+begin_quote)\\s*$',
      beginCaptures: {
        '1': { name: 'keyword.control.block.org' },
      },
      end: '^#\\+end_quote\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.block.org' },
      },
      contentName: 'markup.quote.org',
    },
    {
      begin: '^(#\\+begin_export)(\\s+\\w+)?\\s*$',
      beginCaptures: {
        '1': { name: 'keyword.control.block.org' },
        '2': { name: 'entity.name.function.org' },
      },
      end: '^#\\+end_export\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.block.org' },
      },
      contentName: 'markup.raw.org',
    },
    {
      begin: '^:PROPERTIES:\\s*$',
      beginCaptures: {
        '0': { name: 'keyword.control.drawer.org' },
      },
      end: '^:END:\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.drawer.org' },
      },
      contentName: 'meta.properties.org',
      patterns: [
        {
          match: '^(:[A-Za-z_-]+:)(\\s+.*)$',
          captures: {
            '1': { name: 'variable.parameter.org' },
            '2': { name: 'string.unquoted.org' },
          },
        },
      ],
    },
    {
      begin: '^:[A-Za-z_-]+:\\s*$',
      beginCaptures: {
        '0': { name: 'keyword.control.drawer.org' },
      },
      end: '^:END:\\s*$',
      endCaptures: {
        '0': { name: 'keyword.control.drawer.org' },
      },
      contentName: 'meta.drawer.org',
    },
    {
      match: '(\\[\\[)([^\\]]*)(\\])(?:\\[([^\\]]*)\\])?(\\]\\])',
      captures: {
        '1': { name: 'punctuation.definition.link.org' },
        '2': { name: 'markup.underline.link.org' },
        '3': { name: 'punctuation.definition.link.org' },
        '4': { name: 'string.other.link.org' },
        '5': { name: 'punctuation.definition.link.org' },
      },
    },
    {
      match: '(?<=[ \\t])(:[A-Za-z][A-Za-z0-9_-]*:)(?=[ \\t]|$)',
      name: 'entity.name.tag.org',
    },
    {
      match: '(^|[ \\t])(:[A-Za-z0-9_-]+:)+(?=[ \\t]|$)',
      name: 'entity.name.tag.org',
    },
    {
      match: '(\\*[^*\\s][^*]*\\*)',
      name: 'markup.bold.org',
    },
    {
      match: '(/[^/\\s][^/]*/)',
      name: 'markup.italic.org',
    },
    {
      match: '(_[^_\\s][^_]*_)',
      name: 'markup.underline.org',
    },
    {
      match: '(\\+[^+\\s][^+]*\\+)',
      name: 'markup.strikethrough.org',
    },
    {
      match: '(=[^=\\s][^=]*=)',
      name: 'markup.inline.code.org',
    },
    {
      match: '(~[^~\\s][^~]*~)',
      name: 'markup.inline.verbatim.org',
    },
    {
      match: '^(\\s*)([-+])(\\s+)',
      captures: {
        '1': { name: 'punctuation.whitespace.org' },
        '2': { name: 'markup.list.bullet.org' },
        '3': { name: 'punctuation.whitespace.org' },
      },
    },
    {
      match: '^(\\s*)(\\d+\\.)(\\s+)',
      captures: {
        '1': { name: 'punctuation.whitespace.org' },
        '2': { name: 'markup.list.numbered.org' },
        '3': { name: 'punctuation.whitespace.org' },
      },
    },
    {
      match: '^(\\s*)(\\[)([ Xx])(\\])(\\s+)',
      captures: {
        '1': { name: 'punctuation.whitespace.org' },
        '2': { name: 'punctuation.definition.checkbox.org' },
        '3': { name: 'variable.language.checkbox.org' },
        '4': { name: 'punctuation.definition.checkbox.org' },
        '5': { name: 'punctuation.whitespace.org' },
      },
    },
    {
      match: '(<\\d{4}-\\d{2}-\\d{2}(?:[^>]*?)>)',
      name: 'constant.other.timestamp.org',
    },
    {
      match:
        '(<\\d{4}-\\d{2}-\\d{2}\\s+\\w+(?:\\s+\\d{1,2}:\\d{2})?(?:-\\d{1,2}:\\d{2})?(?:\\s+\\+.*)?(?:\\s+--\\s+\\d{4}-\\d{2}-\\d{2}(?:\\s+\\w+)?(?:\\s+\\d{1,2}:\\d{2})?(?:-\\d{1,2}:\\d{2})?)?[^>]*>)',
      name: 'constant.other.timestamp.org',
    },
    {
      match: '(\\[\\d{4}-\\d{2}-\\d{2}(?:[^\\]]*?)\\])',
      name: 'constant.other.timestamp.inactive.org',
    },
    {
      match: '(<<[^>]+>>)',
      name: 'constant.other.target.org',
    },
  ],
  repository: {},
};
