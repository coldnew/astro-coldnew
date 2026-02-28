# Add Custom Shiki Language Support

## Problem

Shiki threw an error when encountering the `u` language in code blocks:

```
[ERROR] Language `u` is not included in this bundle. You may want to load it from external source.
```

Additionally, code blocks directly following text (without blank line) were not properly separated in markdown output.

## Solution

1. Created a custom Shiki language definition for the `u` language
2. Fixed `restoreCodeBlocks` to ensure blank line before code fence when text immediately precedes it

### Language Definition

Based on the Emacs generic mode:
- Comments: `//` line comments and `/* */` block comments
- Keywords: `Name`, `Tel`, `Password`

### Code Block Spacing Fix

When org content has text directly followed by a code block:
```
text here
#+BEGIN_SRC lang
code
#+END_SRC
```

Now correctly converts to markdown with blank line:
```
text here

```lang
code
```
```

## Files Changed

- `src/shiki/u.ts` - Custom language definition
- `astro.config.mjs` - Register language in rehypeCode options
- `astro/org/src/core/blocks/code-blocks.ts` - Fix spacing before code fences

## Testing

- All 26 tests in code-blocks.test.ts pass
- Code blocks now properly separated from preceding text
