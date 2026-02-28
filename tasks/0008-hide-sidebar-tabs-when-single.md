# 0008-hide-sidebar-tabs-when-single.md

## What we want to do

Hide sidebar tabs when there's only one tab available. When `published: false` filters out directories, if only one directory remains, the sidebar tabs should not be displayed.

## What we did

1. Updated `src/lib/source.ts:196`:
   - Modified `getSidebarTabs()` to filter out unpublished directories in production builds
   - Added check for `published !== true` during production to exclude directories from sidebar tabs

2. Updated `src/components/Docs.tsx:119`:
   - Changed condition from `sidebarTabs.length > 0` to `sidebarTabs.length > 1`
   - Return empty array when only one tab exists instead of showing it
   - Fixed React children prop warning by using children as JSX instead of prop

3. Updated `src/components/FluxLayoutWrapper.tsx:54`:
   - Added condition `sidebarTabs.length > 1 ? sidebarTabs : []` to hide tabs when only one exists

4. Updated `src/components/NotebookLayoutWrapper.tsx:57`:
   - Added condition `sidebarTabs.length > 1 ? sidebarTabs : []` to hide tabs when only one exists

## How it works

- When there are **2 or more** sidebar tabs: Tabs are displayed normally
- When there is **only 1** sidebar tab: Tabs are hidden (empty array passed to sidebar)
- When there are **0** sidebar tabs: Tabs are hidden

This works in conjunction with the `published` feature from task 0003:
- In production: Unpublished directories are filtered out from `getSidebarTabs()`
- If only one directory remains (e.g., only `blog`), the sidebar tabs are automatically hidden
- In development: All directories appear regardless of `published` status

## Example

With `src/content/overview/meta.json` having `published: false`:

```json
{
  "title": "Overview",
  "published": false
}
```

In production build:
- Only `blog` directory remains in sidebar tabs
- Since there's only 1 tab, it's hidden from the UI

## Status

✅ Completed
