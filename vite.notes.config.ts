import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { notesBuildInfoPlugin } from './scripts/lib/build-info.mjs';
import { acquireNotesAssetLease } from './scripts/lib/notes-assets.mjs';
import {
  yooptaCodeAlias,
  yooptaThemeMathStub,
} from './scripts/lib/yoopta-code-alias.mjs';
import { notesPwaPlugin } from './scripts/notes-pwa.mjs';

let releaseAssets: (() => Promise<void>) | undefined;

export default defineConfig({
  // Home-screen app files (manifest, icons) are copied to the build root.
  publicDir: 'notes/public',
  esbuild: { jsx: 'automatic', target: 'es2019' },
  resolve: { alias: [yooptaCodeAlias] },
  plugins: [
    tailwindcss(),
    yooptaThemeMathStub(),
    notesBuildInfoPlugin(),
    notesPwaPlugin(),
    {
      name: 'notes-asset-gate',
      apply: 'build',
      async buildStart() {
        releaseAssets = await acquireNotesAssetLease();
      },
      async buildEnd(error) {
        if (error) await releaseAssets?.();
      },
      async closeBundle() {
        await releaseAssets?.();
        releaseAssets = undefined;
      },
    },
  ],
  build: {
    target: 'es2019',
    outDir: 'dist-notes',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: {
        app: 'notes/index.html',
        preview: 'notes/preview.ts',
        offline: 'notes/offline.tsx',
      },
    },
  },
});
