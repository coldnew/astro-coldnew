# Asset Handling System Implementation

## Overview
Implemented a general asset handling system for Astro blog that allows placing any asset type in `src/content/` without polluting the `public/` directory, similar to `astro:assets`.

## Completed Tasks

### 1. Created Astro Middleware for Dev Mode Asset Serving
- **File**: `src/middleware.ts`
- **Purpose**: Serves assets from `content/` directory during development
- **Supported Asset Types**:
  - Images: `.png`, `.jpg`, `.jpeg`, `.gif`, `.svg`, `.webp`, `.avif`, `.ico`
  - Videos: `.mp4`, `.webm`, `.ogv`, `.mov`
  - Audio: `.mp3`, `.wav`, `.oga`, `.m4a`
  - Documents: `.pdf`, `.zip`, `.tar`, `.gz`
  - Fonts: `.woff`, `.woff2`, `.ttf`, `.otf`, `.eot`
- **Implementation**: Intercepts asset requests, decodes URLs, serves files with correct MIME types

### 2. Updated Vite Plugin for Build-Time Asset Copying
- **File**: `astro/mdx/src/vite-plugin-content-images.ts`
- **Renamed to**: `vite-plugin-content-assets` (conceptually)
- **Purpose**: Copies assets from `content/` to `dist/` during production build
- **Key Features**:
  - Only copies to `dist/`, never to `public/`
  - Handles all asset types (not just images)
  - Uses `closeBundle` hook to copy after build completes
  - Recursive directory walking to find all assets

### 3. Created Remark Plugin for Absolute Asset Paths
- **File**: `astro/mdx/src/remark-absolute-asset-paths.ts`
- **Purpose**: Converts relative asset paths to absolute paths in MDX/markdown
- **Example**: `post-name/image.png` → `/blog/post-name/image.png`
- **Benefit**: Prevents path duplication issues in static builds

### 4. Updated Astro Configuration
- **File**: `astro.config.mjs`
- **Changes**:
  - Added `remarkAbsoluteAssetPaths` to remark plugins
  - Configured `vitePluginContentImages` in Vite plugins
  - Imports updated to use renamed modules

## Technical Details

### Dev Mode Flow
1. User requests asset (e.g., `/blog/post-name/image.png`)
2. Astro middleware intercepts request
3. URL is decoded (`decodeURIComponent`)
4. File is located in `content/` directory
5. File is served with correct MIME type and cache headers

### Production Build Flow
1. Astro builds static site
2. Vite plugin's `closeBundle` hook triggers
3. Plugin walks `content/` directory recursively
4. All assets are copied to `dist/` preserving structure
5. Absolute paths in HTML point to correct locations

### Path Resolution
- **Relative paths in MDX**: `使用-opencode-搭配-kiro-進行開發/opencode-kiro.png`
- **Converted to absolute**: `/blog/使用-opencode-搭配-kiro-進行開發/opencode-kiro.png`
- **Served from**:
  - Dev: `content/blog/使用-opencode-搭配-kiro-進行開發/opencode-kiro.png`
  - Prod: `dist/blog/使用-opencode-搭配-kiro-進行開發/opencode-kiro.png`

## Testing Results

### Dev Mode (localhost:4321)
- ✅ Image loads correctly
- ✅ naturalWidth: 2928px
- ✅ Visible on page
- ✅ Middleware serves from `content/` directory

### Production Build (localhost:8000)
- ✅ Image loads correctly
- ✅ naturalWidth: 2928px
- ✅ Visible on page
- ✅ Asset copied to `dist/` directory

### Git Cleanliness
- ✅ `public/blog/` directory does not exist
- ✅ No generated files in tracked directories
- ✅ Only `dist/` contains built assets (gitignored)

## Benefits

1. **Clean Git Repository**: No generated files in `public/` to track
2. **Colocation**: Assets live next to content files
3. **Type Safety**: All asset types supported with proper MIME types
4. **Performance**: Proper cache headers (`max-age=31536000, immutable`)
5. **Developer Experience**: Works seamlessly in both dev and production

## Future Enhancements

### Potential Improvements
- [ ] Add image optimization (resize, format conve)
- [ ] Support for responsive images (srcset)
- [ ] Asset fingerprinting for cache busting
- [ ] Lazy loading support
- [ ] WebP/AVIF automatic conversion
- [ ] Asset size warnings in build output

### Additional Asset Types
- [ ] 3D models (`.glb`, `.gltf`)
- [ ] Data files (`.json`, `.csv`, `.xml`)
- [ ] Archives (`.7z`, `.rar`)
- [ ] Ebooks (`.epub`, `.mobi`)

## Notes

- The Vite plugin's `configureServer` middleware was removed as it wasn't being called (Astro's routing intercepts first)
- Astro middleware is the correct place to handle asset serving in dev mode
- URL decoding is critical for handling non-ASCII filenames
- The plugin name `vitePluginContentImages` is kept for backward compatibility but handles all assets

## Related Files

- `src/middleware.ts` - Dev mode asset serving
- `astro/mdx/src/vite-plugin-content-images.ts` - Build-time asset copying
- `astro/mdx/src/remark-absolute-asset-paths.ts` - Path conversion
- `astro.config.mjs` - Configuration
- `content/blog/使用-opencode-搭配-kiro-進行開發/opencode-kiro.png` - Test asset
