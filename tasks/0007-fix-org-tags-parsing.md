# Fix Org-Mode Tags Parsing

**Status**: ✅ Completed  
**Date**: 2026-02-28  
**Type**: Bug Fix

## Problem

When using `#+TAGS: opencode, kiro` in org-mode files, the tags were being converted to a single array item `["opencode, kiro"]` instead of two separate items `["opencode", "kiro"]`.

This affected both:
- The `npm run org2mdx` CLI command output
- The Astro content collection processing

## Root Cause

The issue was in how `extractOrgKeywords` and `ARRAY_PROCESSOR` worked together:

1. `extractOrgKeywords` (in `astro/org/src/core/keywords.ts`) stored multi-value keywords like `tags` as arrays: `["opencode, kiro"]`
2. `ARRAY_PROCESSOR` (in `astro/org/src/core/keyword-processors.ts`) had an early return for arrays, so it never split the comma-separated values within array elements

## Solution

Modified `ARRAY_PROCESSOR` to process array elements individually and flatten the results, splitting each element by commas, semicolons, and spaces.

## Files Changed

### 1. `astro/org/src/core/keyword-processors.ts`

**Location**: Lines 66-82  
**Change**: Modified `ARRAY_PROCESSOR.process()` to handle arrays by processing each element

```typescript
process: (value) => {
  // If already an array, process each element and flatten
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item !== 'string') return item;
      return item
        .split(/[,;\s]+/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
    });
  }

  return value
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
},
```

### 2. `astro/org/src/core/constants.ts`

**Location**: Line 137  
**Change**: Added `'comment'` to `SKIP_KEYWORDS` to prevent comment keywords from being extracted

```typescript
export const SKIP_KEYWORDS = new Set([
  'options',
  'latex_header',
  'include',
  'startup',
  'language',
  'html_head',
  'html_head_extra',
  'latex_class',
  'latex_class_options',
  'latex_header_extra',
  'bind',
  'filevars',
  'property',
  'link',
  'comment', // Comments should not be extracted as keywords
]);
```

### 3. `astro/org/src/core/keyword-processors.test.ts`

**Location**: Lines 310-324  
**Change**: Added test case to verify comma-separated tags are split correctly

```typescript
it('should split tags by comma with spaces correctly', () => {
  const keywords = {
    tags: 'opencode, kiro',
  };

  const context = {
    filename: 'test.org',
    options: {},
    originalContent: '',
  };

  const result = processKeywords(keywords, context);

  expect(result.tags).toEqual(['opencode', 'kiro']);
});
```

## Testing

### Test Results

All 216 tests pass:
- `astro/org/src/core/keyword-processors.test.ts`: 26 tests ✅
- `astro/org/src/core/keywords.test.ts`: 16 tests ✅
- `astro/org/src/core/serialize-enhanced.test.ts`: 7 tests ✅
- All other test suites: ✅

### Manual Verification

**Input** (`test.org`):
```org
#+TITLE: Test Tags
#+TAGS: opencode, kiro
#+DATE: 2026-02-28

This is a test.
```

**Output** (`npm run org2mdx test.org`):
```yaml
---
title: Test Tags
tags:
  - opencode
  - kiro
date: "2026-02-28T00:00:00.000Z"
description: Generated from Org-mode
---

This is a test.
```

### Build Verification

- `npm run build` completes successfully ✅
- Site builds without errors ✅

## Impact

- Fixes tag parsing for all org-mode files in the blog
- Ensures tags are properly split and indexed
- Maintains backward compatibility with existing functionality
- Supports mixed delimiters (commas, semicolons, spaces)

## Related Files

- `astro/org/src/core/keywords.ts` - Keyword extraction
- `astro/org/src/core/keyword-processors.ts` - Keyword processing
- `astro/org/src/core/serialize.ts` - Org to MDX conversion
- `astro/org/src/cli.ts` - CLI tool for org2mdx command

## Notes

The fix maintains support for multiple delimiter types:
- Commas: `#+TAGS: tag1, tag2`
- Semicolons: `#+TAGS: tag1; tag2`
- Spaces: `#+TAGS: tag1 tag2`
- Mixed: `#+TAGS: tag1, tag2; tag3 tag4`

All delimiters are properly handled and result in separate array items.
