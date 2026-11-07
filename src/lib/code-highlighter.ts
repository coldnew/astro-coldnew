import { createHighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import { decorateCodeTokens } from './code-decoration';
import {
  customGrammar,
  languageLoaders,
  normalizeCodeLanguage,
} from './code-languages';

let highlighter: ReturnType<typeof createHighlighterCore> | undefined;
const loaded = new Map<string, Promise<void>>();
export async function highlightCode(code: string, language: string, meta = '') {
  const semantic = normalizeCodeLanguage(language || 'text');
  const lang = ['tree', 'eix'].includes(semantic) ? 'text' : semantic;
  const grammar = customGrammar(lang);
  const loader = languageLoaders[lang as keyof typeof languageLoaders];
  if (code.length > 100000 || (!grammar && !loader && lang !== 'text'))
    return null;
  highlighter ??= createHighlighterCore({
    themes: [
      import('shiki/themes/github-light.mjs'),
      import('shiki/themes/github-dark.mjs'),
    ],
    langs: [],
    engine: createOnigurumaEngine(import('shiki/wasm')),
  });
  const engine = await highlighter;
  if (lang !== 'text') {
    if (!loaded.has(lang))
      loaded.set(
        lang,
        grammar ? engine.loadLanguage(grammar) : engine.loadLanguage(loader())
      );
    await loaded.get(lang);
  }
  // Both themes in one pass: `color` is light, htmlStyle['--shiki-dark'] dark.
  const lines = engine.codeToTokens(code, {
    lang,
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: 'light',
    includeExplanation: 'scopeName',
  }).tokens;
  for (const line of lines)
    for (const token of line)
      token.color ??= (
        token.htmlStyle as Record<string, string> | undefined
      )?.color;
  return decorateCodeTokens(lines, semantic, meta);
}
