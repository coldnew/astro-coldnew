# Task: Unescape Org Src Block Content

## Summary
Strip leading comma escape characters from `#+begin_src org` blocks during MDX conversion.

## Problem
Org-mode uses comma (`,`) as an escape character for special syntax like `*`, `#+`, etc. When embedding org-mode code inside `#+begin_src org` blocks, these commas remain in the output, showing escaped content instead of clean org syntax.

## Solution
Added `unescapeOrgContent()` function in `astro/org/src/core/blocks/code-blocks.ts` that removes leading commas from each line using regex `replace(/^(,)/gm, '')`.

## Changes
- `astro/org/src/core/blocks/code-blocks.ts`:
  - Added `unescapeOrgContent()` function
  - Applied unescaping to `org` language blocks
  - Changed block language from `text` to `org` for proper syntax highlighting

## Example
**Input:**
```org
#+begin_src org
,#+TITLE: Example
,* Heading
#+end_src
```

**Output:**
```org
#+TITLE: Example
* Heading
```

## Testing
Verified at http://localhost:4321/blog/org-mode-test - commas are correctly stripped from org code blocks.
