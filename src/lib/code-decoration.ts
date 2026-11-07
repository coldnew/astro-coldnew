import type { ShikiTransformer, ThemedToken } from 'shiki';

type Range = {
  start: number;
  end: number;
  kind: string;
  light: string;
  dark: string;
  bold?: boolean;
};
const colors = {
  blue: ['#0550ae', '#aaccff'],
  green: ['#116329', '#aaffaa'],
  red: ['#b42318', '#ff8888'],
  cyan: ['#096b72', '#aadddd'],
  yellow: ['#825000', '#fff59d'],
  violet: ['#6639ba', '#ccaaff'],
} as const;
const rainbow = ['cyan', 'blue', 'violet', 'green', 'yellow', 'red'] as const;

export function treeHints(code: string) {
  if (!/[├└│]/.test(code) || !/<(?:b|g|r|lb|lw)>/.test(code)) return;
  const rows: Record<string, number[]> = {
    blue: [],
    green: [],
    red: [],
    'link-blue': [],
    'link-plain': [],
  };
  const mapping = {
    b: 'blue',
    g: 'green',
    r: 'red',
    lb: 'link-blue',
    lw: 'link-plain',
  } as const;
  let valid = true;
  const clean = code
    .split('\n')
    .map((line, index) => {
      const matches = [...line.matchAll(/<(b|g|r|lb|lw)>/g)];
      if (!matches.length) return line;
      if (matches.length !== 1 || !/<(?:b|g|r|lb|lw)>\s*$/.test(line)) {
        valid = false;
        return line;
      }
      const match = matches[0];
      rows[mapping[match[1] as keyof typeof mapping]].push(index + 1);
      return line.slice(0, match.index).trimEnd();
    })
    .join('\n');
  if (!valid) return;
  return {
    code: clean,
    meta: Object.entries(rows)
      .filter(([, lines]) => lines.length)
      .map(([kind, lines]) => `${kind}="${lines.join(',')}"`)
      .join(' '),
  };
}

function hasLine(meta: string, kind: string, line: number) {
  const value = new RegExp(`(?:^|\\s)${kind}="([0-9, -]+)"`).exec(meta)?.[1];
  return Boolean(
    value?.split(',').some((part) => {
      const [start, end = start] = part.trim().split('-').map(Number);
      return line >= start && line <= end;
    })
  );
}
function literalMask(tokens: ThemedToken[], length: number) {
  const mask = new Uint8Array(length);
  let offset = 0;
  for (const token of tokens) {
    let at = 0;
    for (const explanation of token.explanation || []) {
      const start = token.content.indexOf(explanation.content, at);
      if (start < 0) continue;
      if (
        explanation.scopes.some((scope) =>
          /(?:^|\.)(?:string|comment|regexp)(?:\.|$)/.test(scope.scopeName)
        )
      )
        mask.fill(
          1,
          offset + start,
          offset + start + explanation.content.length
        );
      at = start + explanation.content.length;
    }
    offset += token.content.length;
  }
  return mask;
}

/** Shared semantic paint. Never changes token text or evaluates embedded markup. */
export function decorateCodeTokens(
  lines: ThemedToken[][],
  language: string,
  meta = ''
) {
  const stack: { char: string; depth: number }[] = [];
  const brackets = ![
    'text',
    'eix',
    'tree',
    'mail',
    'markdown',
    'org',
    'diff',
    'ini',
  ].includes(language);
  return lines.map((tokens, row) => {
    const text = tokens.map((token) => token.content).join('');
    const ranges: Range[] = [];
    const add = (
      start: number,
      end: number,
      kind: string,
      color: keyof typeof colors,
      bold = false
    ) => {
      const [light, dark] = colors[color];
      ranges.push({ start, end, kind, light, dark, bold });
    };
    if (language === 'eix') {
      const header = /^(\s*)(\[[^\]\n]+\]|\*)\s+([\w+.-]+\/[\w+.-]+)/.exec(
        text
      );
      if (header) {
        add(
          header[1].length,
          header[1].length + header[2].length,
          'eix-status',
          'green',
          true
        );
        const start = text.indexOf(
          header[3],
          header[1].length + header[2].length
        );
        add(start, start + header[3].length, 'eix-package', 'green', true);
      }
      const field =
        /^(\s*)(Available versions|Installed versions|Homepage|Description):/.exec(
          text
        );
      if (field) {
        add(field[1].length, field[0].length, 'eix-field', 'cyan', true);
        if (field[2].endsWith('versions')) {
          const offset = field[0].length,
            value = text.slice(offset);
          for (const match of value.matchAll(
            /\b\d+(?:\.\d+)*(?:[-_][a-z0-9]+)*/gi
          ))
            add(
              offset + match.index,
              offset + match.index + match[0].length,
              'eix-version',
              'blue',
              true
            );
          for (const match of value.matchAll(/\{[^}]*\}|\([^)]*\)/g)) {
            const date = /^\(\d{1,2}(?:[:時])/.test(match[0]);
            add(
              offset + match.index,
              offset + match.index + match[0].length,
              date ? 'eix-date' : 'eix-flags',
              date ? 'yellow' : 'violet'
            );
          }
        }
      }
    }
    if (language === 'tree') {
      const start = /^[\s│├└─]*/.exec(text)?.[0].length ?? 0;
      for (const kind of ['blue', 'green', 'red'] as const)
        if (hasLine(meta, kind, row + 1))
          add(start, text.trimEnd().length, `tree-${kind}`, kind);
      const arrow = text.indexOf(' -> ');
      for (const kind of ['link-blue', 'link-plain'])
        if (arrow >= 0 && hasLine(meta, kind, row + 1)) {
          add(start, arrow, 'tree-link', 'cyan');
          if (kind === 'link-blue')
            add(arrow + 4, text.trimEnd().length, 'tree-target', 'blue');
        }
      if (!ranges.length && text.trimEnd().endsWith('/'))
        add(start, text.trimEnd().length, 'tree-directory', 'blue');
    }
    if (['text', 'shellscript', 'shellsession', 'clojure'].includes(language)) {
      const shell =
        /^((?:[\w.-]+@[\w.-]+|[\w.-]+))([ :\t]+[^\n]*?)([$#])\s/.exec(text);
      if (shell && (shell[1].includes('@') || shell[3] === '#')) {
        add(
          0,
          shell[1].length,
          'prompt-user',
          shell[3] === '#' ? 'red' : 'green'
        );
        add(shell[1].length, shell[0].length, 'prompt-path', 'blue');
      }
      const repl = /^(?:[\w.*+!/?-]+(?:=>|>)|\s+#_=>)\s+/.exec(text);
      if (repl && /(?:^user>|=>)/.test(repl[0]))
        add(0, repl[0].length, 'prompt-repl', 'violet');
    }
    if (brackets) {
      const mask = literalMask(tokens, text.length);
      for (let i = 0; i < text.length; i++) {
        if (mask[i]) continue;
        const char = text[i];
        if ('([{'.includes(char)) {
          const depth = stack.length;
          stack.push({ char, depth });
          add(
            i,
            i + 1,
            `bracket-${depth % rainbow.length}`,
            rainbow[depth % rainbow.length]
          );
        } else if (')]}'.includes(char)) {
          const top = stack.at(-1);
          if (top && '([{'.indexOf(top.char) === ')]}'.indexOf(char)) {
            stack.pop();
            add(
              i,
              i + 1,
              `bracket-${top.depth % rainbow.length}`,
              rainbow[top.depth % rainbow.length]
            );
          } else add(i, i + 1, 'bracket-unmatched', 'red', true);
        }
      }
    }
    if (!['text', 'tree', 'eix'].includes(language))
      for (const match of text.matchAll(
        /\b(FIXME|FIX|BUG|HACK|NOTE|TODO|DONE):/g
      ))
        add(
          match.index,
          match.index + match[0].length,
          'annotation',
          match[1] === 'DONE' ? 'green' : match[1] === 'NOTE' ? 'blue' : 'red',
          true
        );
    const paint = new Array<Range | undefined>(text.length);
    for (const range of ranges)
      for (let i = range.start; i < range.end; i++) paint[i] = range;
    const result: ThemedToken[] = [];
    let offset = 0;
    for (const token of tokens) {
      for (let start = 0; start < token.content.length; ) {
        const range = paint[offset + start];
        let end = start + 1;
        while (end < token.content.length && paint[offset + end] === range)
          end++;
        const part = {
          ...token,
          content: token.content.slice(start, end),
          offset: token.offset + start,
        };
        if (range) {
          part.color = range.light;
          if (token.htmlStyle)
            part.htmlStyle = {
              ...token.htmlStyle,
              '--shiki-light': range.light,
              '--shiki-dark': range.dark,
            };
          part.htmlAttrs = { ...token.htmlAttrs, 'data-code-kind': range.kind };
          if (range.bold) {
            part.fontStyle = (token.fontStyle || 0) | 2;
            if (part.htmlStyle) part.htmlStyle['font-weight'] = '600';
          }
        }
        result.push(part);
        start = end;
      }
      offset += token.content.length;
    }
    return result;
  });
}
export const codeTransformer = (
  language: string,
  meta = ''
): ShikiTransformer => ({
  name: 'notebook-semantic-highlighting',
  tokens: (tokens) => decorateCodeTokens(tokens, language, meta),
});
