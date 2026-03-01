# Task: Project Configuration and Content Updates

## Summary
Miscellaneous updates to project configuration, shiki language support, code block styling, and content.

## Changes

### Shiki Org Language (`src/shiki/org.ts`)
- Added custom shiki language definition for org-mode syntax highlighting
- Supports headings, keywords, blocks, drawers, links, formatting, lists, timestamps

### Code Block Copy Button (`astro/mdx/src/rehype-code-to-jsx.ts`)
- Updated to wrap all `pre` elements with copy button
- Added lucide clipboard icon for copy functionality
- Styled with Tailwind classes for positioning and hover effects

### Sidebar Filtering (`src/components/Docs.tsx`)
- Improved section matching by `$id` and URL
- Preserve folder structure in sidebar
- Support separators in filtered output

### Content Updates
- `src/content/blog/org-mode-test.org`: Comprehensive org syntax example
- `src/content/blog/使用-opencode-搭配-kiro-進行開發.org`: Minor updates
- `src/content/blog/在-emacs-下使用-Generic-Mode-輕鬆建立新語言的語法上色.org`: Minor updates
- `src/content/overview/`: Content and meta updates

### Fumadocs
- Added `[...slug].astro` for dynamic fumadocs pages
- Updated index page

### Configuration
- Updated GitNexus index stats in AGENTS.md and CLAUDE.md
- Minor astro.config.mjs updates

## Testing
- Verified org syntax highlighting at http://localhost:4321/blog/org-mode-test
- Copy button functional on all code blocks
