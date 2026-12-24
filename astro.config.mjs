// @ts-nocheck

import { fileURLToPath } from 'node:url';
import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import compress from 'astro-compress';
import pagefind from 'astro-pagefind';
import { bundledLanguages } from 'shiki';
import { visit } from 'unist-util-visit';
import astroMdx from './astro/mdx/src/index.ts';
import { rehypeCodeFigure } from './astro/mdx/src/rehype-code-figure.ts';
import { rehypeCodeToJsx } from './astro/mdx/src/rehype-code-to-jsx.ts';
import { rehypeMermaid } from './astro/mdx/src/rehype-mermaid.ts';
import { rehypeShiki } from './astro/mdx/src/rehype-shiki.ts';
import { remarkAbsoluteAssetPaths } from './astro/mdx/src/remark-absolute-asset-paths.ts';
import { remarkAnnotations } from './astro/mdx/src/remark-annotations.ts';
import { remarkKnowledgeAlerts } from './astro/mdx/src/remark-knowledge-alerts.ts';
import { remarkMath } from './astro/mdx/src/remark-math.ts';
import { remarkPageLinks } from './astro/mdx/src/remark-page-links.ts';
import { remarkRegistryComponents } from './astro/mdx/src/remark-registry-components.ts';
import { remarkVideoEmbeds } from './astro/mdx/src/remark-video-embeds.ts';
import { cmsDevServer } from './scripts/cms-dev-server.mjs';
import {
  assertSameBuildSource,
  buildInfo,
  writeBuildInfo,
} from './scripts/lib/build-info.mjs';
import { yooptaCodeAlias } from './scripts/lib/yoopta-code-alias.mjs';
import { writeLegacyRedirects } from './scripts/publish/legacy-redirects.mjs';
import {
  copyPublishedAssets,
  servePublishedAssets,
} from './scripts/publish/published-assets.mjs';
import {
  finalizeSitemap,
  writeImageHints,
  writeOgImages,
} from './scripts/publish/seo-build.mjs';
import { generatedContentDir } from './scripts/workspace/workspace-paths.mjs';
import { workspaceViteCache } from './scripts/workspace/workspace-vite-cache.mjs';
import { languages } from './src/shiki/index.ts';

let provenance;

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
    remarkAnnotations,
    remarkKnowledgeAlerts,
    remarkVideoEmbeds,
    remarkRegistryComponents,
    remarkMath,
    [remarkPageLinks, { root: `${generatedContentDir()}/blog` }],
    remarkAbsoluteAssetPaths,
  ],
  rehypePlugins: [
    rehypeMermaid,
    [
      rehypeShiki,
      {
        themes: { light: 'github-light', dark: 'github-dark' },
        defaultColor: false,
        langs: languages,
      },
    ],
    rehypeCodeToJsx,
    rehypeCodeFigure,
    rehypeClassToClassName,
  ],
};

export default defineConfig({
  site: 'https://coldnew.github.io',
  outDir: process.env.BLOG_OUT_DIR || './dist',
  base: '/',
  // Astro 7 defaults to 'jsx', which drops whitespace between inline
  // elements; keep the Astro 6 output.
  compressHTML: true,
  security: {
    checkOrigin: false,
    // CSP is disabled because Shiki inline styles are incompatible with Astro's CSP implementation.
    // See: https://docs.astro.build/en/reference/configuration-reference/#securitycsp
    csp: false,
  },
  markdown: {
    // Astro 7 renders .md with Sätteri by default; keep the unified pipeline
    // that Astro 6 used for any plain Markdown entries.
    processor: unified(),
    shikiConfig: {
      langs: [...Object.keys(bundledLanguages), ...languages],
    },
  },
  integrations: [
    workspaceViteCache(),
    {
      name: 'published-snapshot-assets',
      hooks: {
        // Dev serves the same immutable files the build copies, so the
        // published view on the dev server shows its images.
        'astro:server:setup': ({ server }) => {
          server.middlewares.use(servePublishedAssets);
        },
        'astro:build:done': async ({ dir }) => {
          await copyPublishedAssets(dir);
          await writeLegacyRedirects(dir);
        },
      },
    },
    {
      name: 'build-provenance',
      hooks: {
        'astro:build:start': () => {
          provenance = buildInfo(process.cwd());
        },
        'astro:build:done': async ({ dir }) => {
          assertSameBuildSource(provenance, buildInfo(process.cwd()));
          await writeBuildInfo(fileURLToPath(dir), provenance);
        },
      },
    },
    react({
      // Fix for React 19 hydration issues
      react: '19',
      include: [
        '**/Docs.tsx',
        '**/BlogFrame.tsx',
        '**/PagefindSearch*',
        '**/icons*',
        '**/cms/*.tsx',
      ],
    }),
    astroMdx(mdxOptions),
    sitemap(),
    {
      // Runs after sitemap() so it can prune that integration's output.
      name: 'seo-finalize',
      hooks: {
        'astro:build:done': async ({ dir, logger }) => {
          const cards = await writeOgImages(dir);
          const sitemap = await finalizeSitemap(dir);
          const images = await writeImageHints(dir);
          logger.info(
            `og cards: ${cards.cards} (${cards.fromContent} from article images); sitemap: removed ${sitemap.removed} non-indexable URLs; image hints on ${images.pages} pages (${images.images} sized)`
          );
        },
      },
    },
    pagefind({
      indexConfig: {
        filter: {
          published: true,
        },
      },
    }),
    compress({
      // Re-encoding content-addressed published images breaks their hashes and strips XMP.
      Image: false,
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
    resolve: { alias: [yooptaCodeAlias] },
    plugins: [tailwindcss(), cmsDevServer()],
    build: {
      // Vite 8 minifies CSS with Lightning CSS, which writes media queries in
      // range syntax (`width>=64rem`); astro-compress's csso then drops those
      // blocks. esbuild keeps `min-width`, matching the Astro 6 output.
      cssMinify: 'esbuild',
    },
    optimizeDeps: {
      include: ['mermaid', '@yoopta/themes-shadcn'],
    },
    ssr: {
      noExternal: ['tslib'],
    },
  },
});
