# 0004-org-link-abbreviations.md

## What we want to do

Add support for org-mode `#+LINK:` directives to allow link abbreviations in org files, so that `[[kiro]]` expands to `https://kiro.dev/` and `[[kiro:docs]]` expands to `https://kiro.dev/docs`.

## What we did

1. Created `astro/org/src/core/link-abbreviations.ts` with:
   - `extractLinkAbbreviations()` - Extract `#+LINK:` directives from org content
   - `expandLinkAbbreviation()` - Expand abbreviated links to full URLs

2. Created `astro/org/src/core/plugins/link-abbreviations.ts`:
   - `orgExpandLinkAbbreviations` - Unified plugin for org AST transformation
   - Runs at org AST level (before uniorg2rehype conversion)

3. Modified `astro/org/src/core/serialize.ts`:
   - Import and call `extractLinkAbbreviations()`
   - Integrate `orgExpandLinkAbbreviations` plugin into unified pipeline
   - Applied to both sync and async conversion functions

4. Modified `astro/org/src/core/types.ts`:
   - Added `LinkAbbreviations` interface
   - Added `linkAbbreviations` to `PluginContext`

5. Modified `astro/org/src/core/constants.ts`:
   - Added `link` to `SKIP_KEYWORDS` (prevent appearing in frontmatter)

6. Created comprehensive tests:
   - `astro/org/src/core/link-abbreviations.test.ts` - 14 unit tests
   - Added integration test in `astro/org/src/core/serialize.test.ts`

## Current behavior

The org-mode integration now supports link abbreviations:

```org
#+LINK: kiro https://kiro.dev/
#+LINK: kiro-cli https://kiro.dev/cli/

[[kiro]]                          → [kiro](https://kiro.dev/)
[[kiro][kiro website]]            → [kiro website](https://kiro.dev/)
[[kiro:docs][documentation]]      → [documentation](https://kiro.dev/docs)
[[kiro-cli]]                      → [kiro-cli](https://kiro.dev/cli/)
```

## Key technical decisions

1. **Plugin placement**: Runs at org AST level (before uniorg2rehype) to ensure abbreviations are expanded before HTML/Markdown conversion

2. **Links without descriptions**: When `[[kiro-cli]]` has no explicit description, the plugin preserves the original key as link text, preventing conversion to plain URL format `<https://...>`

3. **Case insensitivity**: Abbreviation keys are case-insensitive (`[[KIRO]]` and `[[kiro]]` both work)

## Test results

- ✅ 14 unit tests pass (link-abbreviations.test.ts)
- ✅ 35 integration tests pass (serialize.test.ts + deserialize.test.ts)
- ✅ Verified with real blog post: `src/content/blog/使用-opencode-搭配-kiro-進行開發.org`
