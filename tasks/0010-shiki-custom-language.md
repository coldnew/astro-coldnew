# Add Custom Shiki Language Support

## Problem

Shiki threw an error when encountering the `u` language in code blocks:

```
[ERROR] Language `u` is not included in this bundle. You may want to load it from external source.
```

## Solution

Created a custom Shiki language definition for the `u` language and registered it in the Astro config.

### Language Definition

Based on the Emacs generic mode:
- Comments: `//` line comments and `/* */` block comments
- Keywords: `Name`, `Tel`, `Password`

## Files Changed

- `src/shiki/u.ts` - Custom language definition
- `astro.config.mjs` - Register language in rehypeCode options

## Testing

Build completes successfully with the new language registered.
