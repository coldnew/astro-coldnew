import type { LanguageRegistration } from 'shiki';

// nxml is Emacs's nXML mode identifier for XML — delegate to the bundled xml grammar
export const nxmlLanguage: LanguageRegistration = {
  name: 'nxml',
  scopeName: 'text.xml.nxml',
  patterns: [{ include: 'text.xml' }],
  repository: {},
  embeddedLangs: ['xml'],
};
