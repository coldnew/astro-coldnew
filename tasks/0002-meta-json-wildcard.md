# 0002-meta-json-wildcard.md

## What we want to do

Support Fumadocs-style patterns in `meta.json` for filtering pages in the sidebar.

## What we did

Updated `src/lib/source.ts` to support:

1. **Wildcard**: `"*"` or `"..."` - include all pages
2. **Extension patterns**: `"*.org"`, `"*.mdx"`, `"*.md"` - filter by file extension
3. **Exact match**: `"page-id"` - include specific page
4. **Object format**: `{ "label": "Section" }` - for labels and links
5. **Separators**: `"---Label---"` - sidebar separators
6. **Links**: `"[Text](url)"` or `"external:[Text](url)"` 
7. **Exclusions**: `"!item"` - exclude from rest

## Updated MetaConfig interface

```typescript
interface MetaConfig {
  pages?: (
    | string
    | { label: string; icon?: string }
    | { link: string; label: string; icon?: string; external?: boolean }
  )[];
  defaultOpen?: boolean;
  collapsible?: boolean;
  root?: boolean;
}
```

## Example meta.json

```json
{
  "title": "Blog",
  "pages": [
    "*.org",
    "...",
    "---Popular---",
    "!archived"
  ]
}
```

## Status

✅ Completed
