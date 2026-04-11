import type { LanguageRegistration } from 'shiki';
import clojureGrammar from 'shiki/langs/clojure.mjs';

const [base] = clojureGrammar as unknown as LanguageRegistration[];

export const clojurescriptLanguage: LanguageRegistration = {
  ...base,
  name: 'clojurescript',
  displayName: 'ClojureScript',
  aliases: [],
};
