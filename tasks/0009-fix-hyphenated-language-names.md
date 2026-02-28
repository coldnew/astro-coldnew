# Fix Hyphenated Language Names in Org-mode Code Blocks

## Problem

Org-mode code blocks with hyphenated language names (e.g., `emacs-lisp`, `typescript`) were being incorrectly parsed. The language name was truncated at the first hyphen, so `emacs-lisp` became `emacs`.

Example:
```org
#+begin_src emacs-lisp
(setq foo 'bar)
#+end_src
```

Was converted to:
```markdown
```emacs
(setq foo 'bar)
```
```

Instead of:
```markdown
```emacs-lisp
(setq foo 'bar)
```
```

## Root Cause

The regex pattern `(\w+)` used to capture the language name only matched word characters (`[a-zA-Z0-9_]`), which doesn't include hyphens.

## Solution

Updated the regex pattern to `([\w-]+)` in two locations:

1. `astro/org/src/core/constants.ts:23` - Main code block pattern
2. `astro/org/src/core/blocks/code-blocks.ts:204` - Code block restoration pattern

## Files Changed

- `astro/org/src/core/constants.ts` - Updated `PATTERNS.CODE_BLOCK` regex
- `astro/org/src/core/blocks/code-blocks.ts` - Updated restore regex
- `astro/org/src/core/blocks/code-blocks.test.ts` - Added test for hyphenated languages

## Testing

- Added test case for `emacs-lisp` language name
- Verified all 26 tests pass
- Verified `emacs-lisp` blocks now convert correctly
