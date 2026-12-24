import { fileURLToPath } from 'node:url';

/** Astro builds must not replace a running dev server's dependency metadata. */
export function workspaceViteCache() {
  return {
    name: 'workspace-vite-cache',
    hooks: {
      'astro:config:setup': ({ config, command, updateConfig }) => {
        updateConfig({
          vite: {
            cacheDir: fileURLToPath(
              new URL(`node_modules/.vite/astro-${command}/`, config.root)
            ),
          },
        });
      },
    },
  };
}
