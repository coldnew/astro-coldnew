# 0003-meta-json-published.md

## What we want to do

Add `published: <boolean>` feature to meta.json. When `published: false`, the pages in that directory should not be generated during `npm run build`, but should still work in `npm run dev`.

## What we did

1. Updated `src/lib/source.ts`:
   - Added `published?: boolean` to MetaConfig interface
   - Added check to skip unpublished directories in `createUnifiedSource()` during production build

2. Updated `src/pages/blog/[...slug].astro`:
   - Added check in `getStaticPaths()` to return empty array when `published: false` during production build

## How it works

- When `published: false` is set in meta.json:
  - **Production build** (`npm run build`): Pages are not generated
  - **Development** (`npm run dev`): Pages still work normally

- When `published: true` or not set: Works as normal in both dev and build

## Example meta.json

```json
{
  "title": "Blog",
  "description": "My blog posts",
  "published": false,
  "pages": ["*"]
}
```

## Status

✅ Completed
