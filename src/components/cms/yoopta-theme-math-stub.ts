// Stand-in for the math UI inside `@yoopta/themes-shadcn` (its dist/math.js,
// ~300 KB with a full copy of KaTeX). The theme's index imports it for
// `applyTheme`, but the notes editor never passes a MathBlock/MathInline
// plugin to `applyTheme`: our math block lives in KnowledgePlugins and loads
// `katex` on demand. These exports only keep the index loadable.
export const MathBlockUI = {};
export const MathInlineUI = {};
