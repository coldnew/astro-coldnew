import { extraGrammars } from './code-grammars';

export const languageLoaders = {
  latex: () => import('shiki/langs/latex.mjs'),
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
  qml: () => import('shiki/langs/qml.mjs'),
  verilog: () => import('shiki/langs/verilog.mjs'),
  tcl: () => import('shiki/langs/tcl.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  shellsession: () => import('shiki/langs/shellsession.mjs'),
  'common-lisp': () => import('shiki/langs/lisp.mjs'),
  newlisp: async () => {
    const { default: grammars } = await import('shiki/langs/lisp.mjs');
    const base = grammars[0];
    return [
      {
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
      },
    ];
  },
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
  'js-jsx': 'jsx',
  conf: 'ini',
  lisp: 'common-lisp',
  console: 'shellsession',
  terminal: 'shellsession',
  repl: 'clojure',
  'clojure-repl': 'clojure',
};

export function normalizeCodeLanguage(language: string) {
  const key = language.toLowerCase();
  return aliases[key] ?? key;
}
export function customGrammar(language: string) {
  return extraGrammars.find((grammar) => grammar.name === language);
}
