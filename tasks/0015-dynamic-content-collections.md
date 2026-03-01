# Task: Dynamic Content Collections System

## Summary
Implemented a fully dynamic content collection system that automatically detects and isolates sidebar content for any collection with a `meta.json` file, eliminating the need for hardcoded collection names.

## Problem
- Adding new content collections (like `frameworks`) required hardcoding collection names in multiple files
- Sidebar filtering was not working correctly - showing content from all collections instead of isolating each section
- Blog sidebar was broken, showing tabs to other sections instead of blog posts

## Changes

### 1. Added Frameworks Collection (`src/content.config.ts`)
```typescript
const frameworks = defineCollection({
  loader: glob({
    base: './src/content/frameworks',
    pattern: '**/*.{md,mdx,org}',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
  }),
});

export const collections = { blog, overview, fumadocs, frameworks };
```

### 2. Created Frameworks Page Routes
- `src/pages/frameworks/index.astro` - Index page handler
- `src/pages/frameworks/[...slug].astro` - Dynamic route handler
- Both follow the same pattern as fumadocs pages

### 3. Made Source Dynamic (`src/lib/source.ts`)
- Changed `getCollection()` to use `any` type instead of hardcoded union types
- Exported `getContentDirectories()` function to get all directories with `meta.json`
- Updated all type annotations to use `any[]` for dynamic collection handling

```typescript
// Before: hardcoded types
const pages = await getCollection(dir as 'blog' | 'overview' | 'fumadocs');

// After: dynamic
const pages = await getCollection(dir as any);
```

### 4. Updated Docs Component (`src/components/Docs.tsx`)
- Added `contentSections?: string[]` prop to DocsProps interface
- Removed hardcoded `sectionsToFilter` array
- Now receives content sections dynamically from server-side

```typescript
// Before: hardcoded
const sectionsToFilter = ['blog', 'overview', 'fumadocs', 'frameworks'];

// After: dynamic prop
const sectionsToFilter = contentSections;
```

### 5. Updated Layouts to Pass Content Sections
- `src/layouts/DocsLayout.astro` - Added `getContentDirectories()` and passes to Docs component
- `src/pages/blog/index.astro` - Added `getContentDirectories()` and passes to Docs component

```typescript
const contentSections = getContentDirectories();
// ...
<Docs ... contentSections={contentSections} client:load>
```

### 6. Fixed Frameworks Content (`src/content/frameworks/`)
- Fixed `meta.json` formatting (proper JSON structure)
- Fixed `index.mdx` content (removed malformed text)
- Added proper separator: `"---Introduction---"`

## Testing
Verified with browser automation (agent-browser):

### Blog (`/blog`)
- ✓ Sidebar shows only blog posts (9 items)
- ✓ No tabs to other sections
- ✓ Console logs: "Filtered tree files: 9"

### Frameworks (`/frameworks`)
- ✓ Sidebar shows only frameworks content (Introduction + Frameworks page)
- ✓ No tabs to other sections
- ✓ Console logs: "Filtered tree files: 2"

### Fumadocs (`/fumadocs`)
- ✓ Sidebar shows only fumadocs content
- ✓ Proper section isolation

### Overview (`/overview`)
- ✓ Sidebar shows only overview content
- ✓ Proper section isolation

## Benefits
1. **Zero hardcoding** - No need to modify `source.ts` or `Docs.tsx` when adding collections
2. **Automatic detection** - Any folder with `meta.json` is automatically recognized
3. **Proper isolation** - Each section shows only its own content in the sidebar
4. **Easy to extend** - Just add collection to `content.config.ts` and create page routes

## How to Add New Collections
1. Add collection to `src/content.config.ts`
2. Create folder with `meta.json` and content files
3. Create `src/pages/{collection}/index.astro` and `[...slug].astro` (copy from existing examples)
4. Ensure `contentSections={contentSections}` is passed to `<Docs>` component

That's it! No code changes needed in `source.ts` or `Docs.tsx`.

## Files Modified
- `src/content.config.ts` - Added frameworks collection
- `src/lib/source.ts` - Made dynamic, exported getContentDirectories()
- `src/components/Docs.tsx` - Receives contentSections as prop
- `src/layouts/DocsLayout.astro` - Passes contentSections
- `src/pages/blog/index.astro` - Passes contentSections
- `src/pages/frameworks/index.astro` - Created
- `src/pages/frameworks/[...slug].astro` - Created
- `src/content/frameworks/meta.json` - Fixed formatting
- `src/content/frameworks/index.mdx` - Fixed content

## Screenshots
- `.agent-screenshots/20260301-093151-frameworks-fixed-sidebar.png` - Frameworks with isolated sidebar
- `.agent-screenshots/20260301-093812-blog-sidebar-fixed.png` - Blog with isolated sidebar
- `.agent-screenshots/20260301-093512-frameworks-dynamic-sections-final.png` - Final working state
