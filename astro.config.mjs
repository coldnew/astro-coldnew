// @ts-nocheck

import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import compress from 'astro-compress';
import pagefind from 'astro-pagefind';
import {
  rehypeCode,
  remarkCodeTab,
  remarkHeading,
  remarkStructure,
} from 'fumadocs-core/mdx-plugins';
import { bundledLanguages } from 'shiki';
import { visit } from 'unist-util-visit';
import astroMdx from './astro/mdx/src/index.ts';
import { rehypeCodeToJsx } from './astro/mdx/src/rehype-code-to-jsx.ts';
import { rehypeCodeFigure } from './astro/org/src/core/plugins/code-figure.ts';
import { rehypeMermaid } from './astro/mdx/src/rehype-mermaid.ts';
import { remarkAbsoluteAssetPaths } from './astro/mdx/src/remark-absolute-asset-paths.ts';
import { vitePluginContentImages } from './astro/mdx/src/vite-plugin-content-images.ts';
import org from './astro/org/src/index.ts';
import { languages } from './src/shiki/index.ts';

// Convert class to className for React compatibility
function rehypeClassToClassName() {
  return (tree) => {
    visit(tree, 'element', (node) => {
      if (node.properties) {
        // Convert class to className for React
        if (node.properties.class) {
          node.properties.className = Array.isArray(node.properties.class)
            ? node.properties.class.join(' ')
            : node.properties.class;
          delete node.properties.class;
        }

        // Convert className array to string
        if (
          node.properties.className &&
          Array.isArray(node.properties.className)
        ) {
          node.properties.className = node.properties.className.join(' ');
        }

        // Convert tabindex to tabIndex for React
        if (node.properties.tabindex !== undefined) {
          node.properties.tabIndex = node.properties.tabindex;
          delete node.properties.tabindex;
        }
      }
    });
  };
}

const mdxOptions = {
  remarkPlugins: [
    remarkAbsoluteAssetPaths,
    remarkHeading,
    remarkCodeTab,
    [remarkStructure, { exportAs: 'structuredData' }],
  ],
  rehypePlugins: [
    rehypeMermaid,
    [
      rehypeCode,
      {
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: false,
        langs: [...Object.keys(bundledLanguages), ...languages],
        lazy: false,
      },
    ],
    rehypeCodeToJsx,
    rehypeCodeFigure,
    rehypeClassToClassName,
  ],
};

export default defineConfig({
  site: 'https://coldnew.github.io',
  base: '/',
  experimental: {
    rustCompiler: true,
  },
  security: {
    checkOrigin: false,
    // CSP is disabled because Shiki inline styles are incompatible with Astro's CSP implementation.
    // See: https://docs.astro.build/en/reference/configuration-reference/#securitycsp
    csp: false,
  },
  markdown: {
    shikiConfig: {
      langs: [...Object.keys(bundledLanguages), ...languages],
    },
  },
  integrations: [
    react({
      // Fix for React 19 hydration issues
      react: '19',
      include: ['**/Docs.tsx', '**/PagefindSearch*', '**/icons*'],
    }),
    org({ mdxOptions }),
    astroMdx(mdxOptions),
    sitemap(),
    pagefind({
      indexConfig: {
        filter: {
          published: true,
        },
      },
    }),
    compress({
      HTML: {
        'html-minifier-terser': {
          minifyCSS: false,
          removeAttributeQuotes: false,
        },
      },
      CSS: true,
    }),
  ],
  vite: {
    plugins: [tailwindcss(), vitePluginContentImages()],
    optimizeDeps: {
      include: ['mermaid'],
    },
    ssr: {
      noExternal: ['tslib', 'fumadocs-ui', 'fumadocs-core'],
    },
  },
});
