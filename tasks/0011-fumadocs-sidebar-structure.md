# Task 0011: Fix Fumadocs Sidebar Structure

**Date**: 2026-02-28  
**Status**: Completed

## Problem

The Fumadocs sidebar structure on `http://localhost:4321/fumadocs` was different from the official site `https://www.fumadocs.dev/docs/ui`:

1. **Missing "Overview" link** - The index page wasn't appearing in the sidebar
2. **Duplicate entries** - "Components" and "Layouts" appeared twice without folder structure
3. **No collapsible folders** - "Components" and "Layouts" should be expandable folders with child pages, but they were just plain links
4. **Wrong order** - Items were not in the correct order

## Root Causes

1. **`root: true` in meta.json** - This flag caused the index page to be skipped from the sidebar (line 145 in `src/lib/source.ts`)
2. **Wildcard `"..."` pattern** - The wildcard was including all pages without proper folder structure
3. **Missing nested meta.json files** - Subdirectories like `fumadocs/components/` and `fumadocs/layouts/` needed their own meta.json files to be recognized as folders
4. **Incomplete folder filtering** - The source loader wasn't including pages inside folders when the folder name was listed in the parent meta.json

## Solution

### 1. Fixed Missing "Overview" Link

**File**: `src/content/fumadocs/meta.json`

Removed `"root": true` to allow the index page to appear in the sidebar:

```diff
{
  "title": "Fumadocs UI",
  "description": "The default theme",
- "root": true,
  "published": true,
  "pages": ["---Introduction---", "index", "component-library", "theme", "---References---", "search", "components", "layouts"]
}
```

### 2. Fixed Duplicates and Order

**File**: `src/content/fumadocs/meta.json`

Replaced wildcard `"..."` with explicit page entries:

```diff
{
  "title": "Fumadocs UI",
  "description": "The default theme",
  "published": true,
- "pages": ["---Introduction---", "index", "component-library", "theme", "---References---", "..."]
+ "pages": ["---Introduction---", "index", "component-library", "theme", "---References---", "search", "components", "layouts"]
}
```

### 3. Created Nested Meta Files

**File**: `src/content/fumadocs/components/meta.json` (new)

```json
{
  "title": "Components",
  "pages": ["index", "..."]
}
```

**Note**: `src/content/fumadocs/layouts/meta.json` already existed.

### 4. Enhanced Source Loader

**File**: `src/lib/source.ts`

#### Added Recursive Meta File Scanner

Added `findAllMetaFiles()` function to recursively find all meta.json files in subdirectories:

```typescript
/**
 * Recursively find all meta.json files in a directory
 */
function findAllMetaFiles(baseDir: string, relativePath = ''): string[] {
  const results: string[] = [];
  const fullPath = path.join(baseDir, relativePath);
  
  try {
    const entries = fs.readdirSync(fullPath, { withFileTypes: true });
    
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const subPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;
        const metaPath = path.join(fullPath, entry.name, 'meta.json');
        
        if (fs.existsSync(metaPath)) {
          results.push(subPath);
        }
        
        // Recursively search subdirectories
        results.push(...findAllMetaFiles(baseDir, subPath));
      }
    }
  } catch (error) {
    // Ignore errors
  }
  
  return results;
}
```

#### Added Nested Meta Processing

Modified `createUnifiedSource()` to process subdirectory meta.json files:

```typescript
// Find and add meta entries for subdirectories
const contentPath = path.join(process.cwd(), 'src/content', dir);
const subfolders = findAllMetaFiles(contentPath);

for (const subfolder of subfolders) {
  const subMeta = loadMeta(`${dir}/${subfolder}`);
  if (subMeta) {
    out.files.push({
      type: 'meta',
      path: `${dir}/${subfolder}/meta.json`,
      data: {
        title: subMeta.title,
        description: subMeta.description,
        icon: subMeta.icon,
        pages: subMeta.pages as string[] | undefined,
        defaultOpen: subMeta.defaultOpen,
        collapsible: subMeta.collapsible,
      },
    });
  }
}
```

#### Fixed Folder Page Filtering

Modified the page filter logic to include pages inside folders:

```typescript
// Filter by explicit page IDs (only process string patterns)
filteredPages = pes.filter((page) => {
  const filePath = (page as any).filePath || '';
  return metaPages.some((pattern) => {
    if (typeof pattern !== 'string') return false;
    // Extension pattern: *.org, *.mdx, *.md
    if (pattern.startsWith('*.')) {
      const ext = pattern.slice(1);
      return filePath.endsWith(ext);
    }
    // Exact match
    if (page.id === pattern) return true;
    // Folder match: if pattern is "components", include "components/accordion", etc.
    if (page.id.startsWith(`${pattern}/`)) return true;
    return false;
  });
});
```

## Result

The sidebar now matches the official Fumadocs structure:

```
coldnew's blog
Search ⌘ K

Fumadocs UI

Introduction
  Overview                    ← Fixed: Now appears
  Component Library
  Themes

References
  Search UI
  Components                  ← Fixed: Now a collapsible folder with >
    Accordion
    Auto Type Table
    Banner
    Code Block
    Code Block (Dynamic)
    Files
    GitHub Info
    Graph View
    Zoomable Image
    Inline TOC
    Steps
    Tabs
    Type Table
  Layouts                     ← Fixed: Now a collapsible folder with >
```

## Files Modified

1. `src/content/fumadocs/meta.json` - Removed `root: true`, replaced wildcard with explicit entries
2. `src/content/fumadocs/components/meta.json` - Created new meta file for Components folder
3. `src/lib/source.ts` - Enhanced to support nested folders and proper page filtering

## Testing

Verified by comparing:
- Local: `http://localhost:4321/fumadocs`
- Official: `https://www.fumadocs.dev/docs/ui`

Both sidebars now have identical structure with collapsible folders working correctly.
