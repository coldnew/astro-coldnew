// Stand-in for `@yoopta/code`. Only the code and code-group themes inside
// `@yoopta/themes-shadcn` import it, and the notes editor never registers
// those blocks (code is our own CodeMirror block), yet the real package is a
// single prebuilt 12.8 MB file (Prettier, a Babel parser and every Shiki
// grammar) that would otherwise ship in the app bundle. These exports only
// keep those two themes loadable; they must never render.
export const CodeCommands = {};
export const CodeGroupCommands = {};
export const SHIKI_CODE_LANGUAGES = {};
export const SHIKI_CODE_THEMES = {};
export const isLanguageSupported = () => false;
export const HighlightedCodeOverlay = () => null;
