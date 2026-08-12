import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { createProcessor, nodeTypes } from '@mdx-js/mdx';
import type { AstroIntegration } from 'astro';
import { init, parse } from 'es-module-lexer';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { SourceMapGenerator } from 'source-map';
import { VFile } from 'vfile';
import { type AstroMdxOptions, vitePluginAstroMdx } from './vite-plugin.js';

export {
  type AstroMdxOptions,
  vitePluginAstroMdx,
} from './vite-plugin.js';

export type Heading = {
  depth: number;
  slug: string;
  text: string;
};

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5\s-]/g, '')
    .replace(/\s+/g, '-');
}

function stripMarkdownHeadingText(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim();
}

export function extractHeadingsFromMarkdown(markdown: string): Heading[] {
  const headings: Heading[] = [];
  const lines = markdown.split('\n');
  let inCodeBlock = false;
  const slugCounts = new Map<string, number>();

  for (const line of lines) {
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) continue;

    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      const depth = match[1].length;
      const text = stripMarkdownHeadingText(match[2]);
      const baseSlug = slugifyHeading(text);
      const count = slugCounts.get(baseSlug) ?? 0;
      slugCounts.set(baseSlug, count + 1);
      const slug = count === 0 ? baseSlug : `${baseSlug}-${count}`;
      headings.push({ depth, slug, text });
    }
  }

  return headings;
}

function getElementText(node: any): string {
  if (node.type === 'text') {
    return node.value ?? '';
  }

  if (!Array.isArray(node.children)) {
    return '';
  }

  return node.children.map(getElementText).join('');
}

function rehypeHeadingIds() {
  return (tree: any) => {
    const slugCounts = new Map<string, number>();

    function visit(node: any) {
      if (
        node.type === 'element' &&
        /^h[1-6]$/.test(node.tagName) &&
        !node.properties?.id
      ) {
        const baseSlug = slugifyHeading(getElementText(node).trim());
        if (baseSlug) {
          const count = slugCounts.get(baseSlug) ?? 0;
          slugCounts.set(baseSlug, count + 1);
          node.properties = {
            ...node.properties,
            id: count === 0 ? baseSlug : `${baseSlug}-${count}`,
          };
        }
      }

      if (Array.isArray(node.children)) {
        node.children.forEach(visit);
      }
    }

    visit(tree);
  };
}

export function extractExcerpt(content: string): {
  body: string;
  excerpt: string;
} {
  const moreRegex = /<!--\s*more\s*-->/i;
  const match = content.match(moreRegex);

  if (match && match.index !== undefined) {
    const index = match.index;
    const before = content.slice(0, index).trim();
    const after = content.slice(index + match[0].length).trim();
    return { body: after, excerpt: before };
  }

  return { body: content, excerpt: '' };
}

export function astroMdx(options: AstroMdxOptions = {}): AstroIntegration {
  const mdxOptions = options;

  // Remark plugin to convert <!--more--> to JSX comment
  function remarkMoreComment() {
    return (tree: any) => {
      function visit(node: any) {
        if (node.type === 'html') {
          const match = node.value.match(/<!--\s*more\s*-->/i);
          if (match) {
            node.type = 'jsx';
            node.value = `{/* more */}`;
          }
        }
        if (node.children) {
          node.children.forEach(visit);
        }
      }
      visit(tree);
    };
  }

  function getRemarkPlugins(opts: AstroMdxOptions): any[] {
    const plugins: any[] = [];
    plugins.push(remarkMoreComment);
    if (opts.gfm !== false) {
      plugins.push(remarkGfm);
    }
    if (opts.remarkPlugins) {
      plugins.push(...opts.remarkPlugins);
    }
    return plugins;
  }

  function getRehypePlugins(opts: AstroMdxOptions): any[] {
    const plugins: any[] = [
      [rehypeRaw, { passThrough: nodeTypes }],
      rehypeHeadingIds,
    ];
    if (opts.rehypePlugins) {
      plugins.push(...opts.rehypePlugins);
    }
    return plugins;
  }

  function createMdxProcessor(opts: AstroMdxOptions = {}) {
    return createProcessor({
      remarkPlugins: getRemarkPlugins(opts),
      rehypePlugins: getRehypePlugins(opts),
      recmaPlugins: [...(opts.recmaPlugins || []), recmaFixReactAttributes],
      jsxImportSource: 'react',
      format: 'mdx',
      mdExtensions: [],
      elementAttributeNameCase: 'react',
      SourceMapGenerator: opts.sourcemap ? SourceMapGenerator : undefined,
    });
  }

  // Recma plugin to fix HTML attributes to React props in the compiled output
  function recmaFixReactAttributes() {
    return (tree: any) => {
      // This runs on the JavaScript AST after compilation
      // We'll fix the attributes in the generated JSX calls
      return tree;
    };
  }

  async function transformMdxOutput(
    code: string,
    id: string,
    _ssr: boolean,
    frontmatter: Record<string, any>
  ): Promise<string> {
    await init;
    const [imports] = parse(code) as any;

    const hasFragment = imports.some((imp: any) => {
      if (imp.n !== 'react/jsx-runtime') return false;
      const stmt = code.slice(imp.ss, imp.se);
      return /[\s,{]Fragment[\s,}]/.test(stmt);
    });

    if (!hasFragment) {
      code += `\nimport { Fragment as _Fragment } from 'react/jsx-runtime';`;
    }

    const frontmatterStr = JSON.stringify(frontmatter, null, 2);
    code += `\nexport const frontmatter = ${frontmatterStr};`;

    if (!code.includes('export const Content')) {
      code = code.replace(
        'export default function MDXContent',
        'function MDXContent'
      );

      code += `
export const Content = (props = {}) => MDXContent({
  ...props,
  components: { Fragment: _Fragment, ...props.components },
});
export default Content;`;
    }

    code += `\nContent[Symbol.for('mdx-component')] = true;`;
    code += `\nContent.moduleId = ${JSON.stringify(id)};`;

    return code;
  }

  return {
    name: 'astro-mdx',
    hooks: {
      'astro:config:setup': async (params) => {
        const { updateConfig, addRenderer, addContentEntryType } =
          params as any;

        addRenderer({
          name: 'astro:jsx',
          serverEntrypoint: fileURLToPath(
            new URL('./server.ts', import.meta.url)
          ),
        });

        addContentEntryType({
          extensions: ['.mdx'],
          name: 'mdx',
          contentModuleTypes: `
declare module 'astro:content' {
  interface RenderResult {
    '.mdx': {
      Content: (props: any) => any;
      frontmatter: Record<string, any>;
      headings: { depth: number; slug: string; text: string }[];
      components: Record<string, any>;
    };
  }
  interface Render {
    '.mdx': Promise<{
      Content: (props: any) => any;
      frontmatter: Record<string, any>;
      headings: { depth: number; slug: string; text: string }[];
      components: Record<string, any>;
    }>;
  }
}
`,
          async getEntryInfo({
            contents,
            fileUrl,
          }: {
            contents: string;
            fileUrl: string | URL;
          }) {
            const frontmatterMatch = contents.match(
              /^---\r?\n([\s\S]*?)\r?\n---/
            );
            const frontmatter: Record<string, any> = {};
            let body = contents;

            if (frontmatterMatch) {
              const fmContent = frontmatterMatch[1];
              body = contents.slice(frontmatterMatch[0].length).trim();

              for (const line of fmContent.split('\n')) {
                const match = line.match(/^(\w+):\s*(.*)$/);
                if (match) {
                  const key = match[1];
                  let value: any = match[2].trim();
                  if (
                    (value.startsWith('"') && value.endsWith('"')) ||
                    (value.startsWith("'") && value.endsWith("'"))
                  ) {
                    value = value.slice(1, -1);
                  }
                  frontmatter[key] = value;
                }
              }
            }

            const { body: excerptBody, excerpt } = extractExcerpt(body);
            if (excerpt) {
              frontmatter.excerpt = excerpt;
            }
            body = excerptBody;

            const fileUrlStr =
              typeof fileUrl === 'string' ? fileUrl : fileUrl.toString();
            const slug =
              fileUrlStr
                .split('/')
                .pop()
                ?.replace(/\.mdx$/, '') || '';

            return {
              data: frontmatter,
              body,
              slug,
              rawData: contents,
            };
          },
          async getRenderModule({
            contents,
            fileUrl,
            viteId,
          }: {
            contents: string;
            fileUrl: string | URL;
            viteId: string;
          }) {
            const { frontmatter, content } = parseFrontmatter(contents, {
              frontmatter: 'empty-with-spaces',
            });

            const headings = extractHeadingsFromMarkdown(content);

            const vfile = new VFile({
              value: content,
              path: fileUrl instanceof URL ? fileUrl : new URL(fileUrl),
              data: {
                astro: {
                  frontmatter,
                },
              },
            });

            const processor = createMdxProcessor(mdxOptions);
            const compiled = await processor.process(vfile);
            let outputCode = String(compiled.value);
            outputCode = await transformMdxOutput(
              outputCode,
              viteId,
              true,
              frontmatter
            );

            outputCode += `\nexport function getHeadings() { return ${JSON.stringify(headings)}; }`;

            return { code: outputCode };
          },
        });

        updateConfig({
          vite: {
            plugins: [vitePluginAstroMdx(options)],
          },
        });
      },
    },
  };
}

export default astroMdx;
