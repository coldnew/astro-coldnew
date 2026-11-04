import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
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
