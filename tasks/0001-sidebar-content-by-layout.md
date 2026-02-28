# 0001-sidebar-content-by-layout.md

## What we want to do

When viewing a specific section (like Blog), the sidebar should only display content from that section. Hide the sidebar on homepage and non-content pages.

## What we did

1. Modified `src/lib/source.ts` to sort content by date (newest first) using updatedDate/pubDate
2. Modified `src/components/Docs.tsx` to:
   - Hide sidebar completely on homepage (`/`) and content pages (`/blog/*`, `/overview/*`)
   - Show sidebar with tabs on other pages (like `/about`)
   - Use `usePathname()` from fumadocs for reactive sidebar content updates

## Current behavior

- **Homepage** (`/`): No sidebar, but shows links (Home, Blog, About)
- **Blog section** (`/blog*`): Sidebar with tabs (Blog, Overview) showing only blog posts sorted by date
- **Overview section** (`/overview*`): Sidebar with tabs showing only overview content
- **Other pages** (`/about`): Sidebar with tabs and links

Note: The blog posts are sorted by date (updatedDate if available, otherwise pubDate) in descending order.

## Bug Fix

**Issue**: Sidebar tabs appeared but were not clickable on `/blog` (blog index page)

**Root Cause**: The blog index page (`src/pages/blog/index.astro`) was not passing `sidebarTabs` to the Docs component

**Fix**: Added `getSidebarTabs` import and passed `sidebarTabs` prop to the Docs component in `src/pages/blog/index.astro`

```astro
// Before
<Docs tree={tree} pathname={pathname} client:load>

// After  
import { getSidebarTabs, source } from '../../lib/source';
const sidebarTabs = getSidebarTabs();
...
<Docs tree={tree} pathname={pathname} sidebarTabs={sidebarTabs} client:load>
```

## Status

✅ Completed - Context-aware sidebar is now working with clickable tabs
