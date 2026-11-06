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
  const lang = semantic === 'tree' ? 'text' : semantic;
  const grammar = customGrammar(lang);
  const loader = languageLoaders[lang as keyof typeof languageLoaders];
  if (code.length > 100000 || (!grammar && !loader && lang !== 'text'))
    return null;
  highlighter ??= createHighlighterCore({
    themes: [import('shiki/themes/github-light.mjs')],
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
  return decorateCodeTokens(
    engine.codeToTokens(code, {
      lang,
      theme: 'github-light',
      includeExplanation: 'scopeName',
    }).tokens,
    semantic,
    meta
  );
}
