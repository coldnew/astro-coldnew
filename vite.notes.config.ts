import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  // Home-screen app files (manifest, icons) are copied to the build root.
  publicDir: 'notes/public',
  esbuild: { jsx: 'automatic' },
  plugins: [tailwindcss()],
  build: {
    outDir: 'dist-notes',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: { app: 'notes/index.html', preview: 'notes/preview.ts' },
    },
  },
});
