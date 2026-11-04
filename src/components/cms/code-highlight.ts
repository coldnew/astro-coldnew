import { createHighlighterCore } from 'shiki/core';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';

const loaders = {
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsonc: () => import('shiki/langs/jsonc.mjs'),
  clojure: () => import('shiki/langs/clojure.mjs'),
  'emacs-lisp': () => import('shiki/langs/emacs-lisp.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  cmake: () => import('shiki/langs/cmake.mjs'),
  makefile: () => import('shiki/langs/makefile.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
};
const aliases: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  sh: 'shellscript',
  bash: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
  elisp: 'emacs-lisp',
  clj: 'clojure',
  clojurescript: 'clojure',
  cljs: 'clojure',
  'c++': 'cpp',
  py: 'python',
  yml: 'yaml',
  nxml: 'xml',
  md: 'markdown',
};
let highlighter: ReturnType<typeof createHighlighterCore> | undefined;
const loaded = new Map<string, Promise<void>>();
export async function highlightCode(code: string, language: string) {
  const lang = aliases[language] || language;
  if (!(lang in loaders) || code.length > 100000) return null;
  highlighter ??= createHighlighterCore({
    themes: [import('shiki/themes/github-light.mjs')],
    langs: [],
    engine: createOnigurumaEngine(import('shiki/wasm')),
  });
  const engine = await highlighter;
  if (!loaded.has(lang))
    loaded.set(
      lang,
      engine.loadLanguage(loaders[lang as keyof typeof loaders]())
    );
  await loaded.get(lang);
  return engine.codeToTokens(code, { lang, theme: 'github-light' }).tokens;
}

/** A language change must not reprint the body, closing fence or metadata. */
export function replaceCodeLanguage(source: string, language: string) {
  if (!/^[\w+-]+$/.test(language)) throw new Error('Invalid code language');
  const opening = /^(`{3,}|~{3,})([ \t]*)([^\s\r\n]*)([^\r\n]*)/.exec(source);
  if (!opening) throw new Error('Missing code fence');
  return `${opening[1]}${opening[2]}${language}${opening[4]}${source.slice(opening[0].length)}`;
}
