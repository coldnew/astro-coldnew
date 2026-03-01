# Change pubDate to date

## Overview
Renamed the `pubDate` field to `date` throughout the codebase for consistency and simplicity. This allows using `#+DATE:` in org-mode files and `date:` in MDX/Markdown frontmatter.

## Changes Made

### Schema & Core Files
- **src/content.config.ts**: Changed schema from `pubDate` to `date`, removed duplicate `date: z.string().optional()`
- **astro/org/src/index.ts**: Updated org-mode parser to map `#+DATE:` to `date` field instead of `pubDate`
- **src/lib/source.ts**: Updated sorting logic to use `date` instead of `pubDate`

### Components
- **src/layouts/BlogPost.astro**: Changed prop from `pubDate` to `date`
- **src/pages/blog/index.astro**: Updated sorting to use `date` with proper type handling
- **src/pages/about.astro**: Changed prop to `date`

### Content Files
- **src/content/frameworks/markdown-style-guide.mdx**: Updated frontmatter from `pubDate:` to `date:`

### Documentation
- **AGENTS.md**: Updated examples to show `date:` for MDX and `#+DATE:` for org-mode

## Usage

### Org-mode files
```org
#+TITLE: Post Title
#+DESCRIPTION: Post description
#+DATE: 2024-01-01
```

### MDX/Markdown files
```markdown
---
title: 'Post Title'
description: 'Post description'
date: '2024-01-01'
---
```

## Verification
- Type check passed with 0 errors
- All content files load correctly
- Sorting by date works as expected
