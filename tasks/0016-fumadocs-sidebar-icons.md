# Task: Fumadocs Sidebar Icons and GitHub Link

## Summary
Enhanced the fumadocs sidebar to match the official Fumadocs UI design by adding tab icons, descriptions, GitHub footer link, and implementing a dynamic icon resolver system.

## Problem
The local fumadocs sidebar at `http://localhost:4323/fumadocs` was missing several visual elements compared to the official site at `https://www.fumadocs.dev/docs/ui`:
- Tab selector button had no icon
- Tab description was missing on mobile
- No GitHub icon link in the sidebar footer
- Icon handling was hardcoded and not scalable

## Changes

### 1. Added GitHub Link to Sidebar Footer (`src/components/Docs.tsx`)
```typescript
<DocsLayout
  tree={displayTree}
  nav={{
    title: "coldnew's blog",
  }}
  sidebar={sidebarOptions}
  links={links}
  githubUrl="https://github.com/coldnew/blog"  // Added
>
```

The `githubUrl` prop automatically adds a GitHub icon link to the sidebar footer using fumadocs' built-in `resolveLinkItems()` function.

### 2. Added Icon and Description to Sidebar Tabs (`src/lib/source.ts`)
Updated `getSidebarTabs()` to include icon and description from `meta.json`:

```typescript
export function getSidebarTabs() {
  const directories = getContentDirectories();
  const isDev = process.env.NODE_ENV === 'development';

  return directories
    .filter((dir) => {
      const meta = loadMeta(dir);
      if (meta?.published !== true && !isDev) {
        return false;
      }
      return true;
    })
    .map((dir) => {
      const meta = loadMeta(dir);
      return {
        title: meta?.title || dir,
        description: meta?.description,  // Added
        icon: meta?.icon,                // Added
        url: `/${dir}`,
      };
    });
}
```

### 3. Added Icon to Fumadocs Meta (`src/content/fumadocs/meta.json`)
```json
{
  "title": "Fumadocs UI",
  "description": "The default theme",
  "icon": "PanelsTopLeft",  // Added
  "published": false,
  "pages": ["---Introduction---", "index", "component-library", "theme", "---References---", "search", "components", "layouts"]
}
```

### 4. Integrated lucideIconsPlugin (`src/lib/source.ts`)
Added fumadocs' official icon plugin to automatically convert icon strings to React components in the page tree:

```typescript
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons';

export const source = loader({
  source: await createUnifiedSource(),
  baseUrl: '/',
  plugins: [lucideIconsPlugin()],  // Added
});
```

### 5. Created Dynamic Icon Resolver (`src/lib/icons.tsx`)
Built a reusable utility to convert any Lucide icon name to a React component:

```typescript
import { icons } from 'lucide-react';
import { createElement } from 'react';
import type { ReactNode } from 'react';

export function resolveIcon(icon: string | ReactNode | undefined): ReactNode {
  if (icon === undefined) return undefined;
  if (typeof icon !== 'string') return icon;

  const Icon = icons[icon as keyof typeof icons];
  if (!Icon) {
    console.warn(`[icon-resolver] Unknown icon detected: ${icon}`);
    return undefined;
  }

  return createElement(Icon);
}
```

### 6. Updated Tab Icon Rendering (`src/components/Docs.tsx`)
Replaced hardcoded icon check with dynamic resolver:

```typescript
// Before: Hardcoded
{typeof tab.icon === 'string' && tab.icon === 'PanelsTopLeft' ? (
  <PanelsTopLeft />
) : (
  tab.icon
)}

// After: Dynamic
{resolveIcon(tab.icon)}
```

The icon is wrapped in the proper styling container to match fumadocs design:
```typescript
icon: tab.icon ? (
  <div
    className="[&_svg]:size-full rounded-lg size-full text-(--tab-color) max-md:bg-(--tab-color)/10 max-md:border max-md:p-1.5"
    style={{
      '--tab-color': 'var(--ui-color, var(--color-fd-foreground))',
    } as any}
  >
    {resolveIcon(tab.icon)}
  </div>
) : undefined
```

## Testing
Verified with browser automation (agent-browser):

### Local Site (`http://localhost:4323/fumadocs`)
- ✓ Tab button shows PanelsTopLeft icon (SVG rendered)
- ✓ Tab description "The default theme" visible on mobile
- ✓ GitHub icon link in footer
- ✓ Icon HTML structure matches official site

### Official Site (`https://www.fumadocs.dev/docs/ui`)
- ✓ Compared sidebar structure
- ✓ Verified icon rendering approach
- ✓ Confirmed footer layout

## Benefits
1. **Visual parity** - Sidebar now matches official Fumadocs design
2. **Dynamic icons** - Any Lucide icon name works automatically
3. **Reusable utility** - `resolveIcon()` can be used throughout the codebase
4. **No hardcoding** - Scalable icon handling for any icon name
5. **Proper integration** - Uses fumadocs' own plugin system

## How Icon System Works

### For Page Tree Icons (Folders/Pages)
The `lucideIconsPlugin` automatically converts icon strings in the page tree during the loader phase:
```typescript
// In meta.json
{ "icon": "Book" }

// Automatically becomes
{ icon: <Book /> }  // React component
```

### For Sidebar Tabs
Since tabs are generated separately from the page tree, we use the `resolveIcon()` utility:
```typescript
// In meta.json
{ "icon": "PanelsTopLeft" }

// Manually resolved in Docs component
{resolveIcon(tab.icon)}  // Converts to <PanelsTopLeft />
```

## How to Use Icons

### In meta.json
Use any Lucide icon name (PascalCase):
```json
{
  "title": "My Section",
  "icon": "Rocket",
  "description": "My description"
}
```

### Available Icons
All icons from [lucide.dev](https://lucide.dev/icons/) are supported:
- `PanelsTopLeft`
- `Book`
- `Rocket`
- `Github`
- `LayoutPanelTop`
- etc.

## Files Modified
- `src/components/Docs.tsx` - Added githubUrl, dynamic icon rendering
- `src/lib/source.ts` - Added lucideIconsPlugin, icon/description to tabs
- `src/lib/icons.tsx` - Created dynamic icon resolver utility
- `src/content/fumadocs/meta.json` - Added icon field
- `src/content/blog/meta.json` - Updated icon to proper Lucide name

## Commits
1. `feat(fumadocs): add sidebar icons and GitHub link` - Initial implementation with hardcoded icon
2. `refactor(fumadocs): use lucideIconsPlugin for icon handling` - Added plugin integration
3. `refactor(fumadocs): create dynamic icon resolver utility` - Removed hardcoding, made scalable

## References
- Fumadocs icon plugin: `ref/fumadocs/packages/core/src/source/plugins/lucide-icons.ts`
- Fumadocs sidebar tabs: `ref/fumadocs/packages/base-ui/src/components/sidebar/tabs/dropdown.tsx`
- Fumadocs layout: `ref/fumadocs/packages/base-ui/src/layouts/docs/index.tsx`
