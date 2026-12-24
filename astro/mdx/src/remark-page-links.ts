import fs from 'node:fs';
import path from 'node:path';
import { slug as githubSlug } from 'github-slugger';
import matter from 'gray-matter';
import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import {
  isPublicData,
  isPublicFile,
} from '../../../scripts/content/content-policy.mjs';
import { generatedContentDir } from '../../../scripts/workspace/workspace-paths.mjs';

export function remarkPageLinks(options: { root?: string } = {}) {
  return (tree: Root) => {
    const root = path.resolve(
      options.root ?? path.join(generatedContentDir(), 'blog')
    );
    const pages = new Map<string, { url: string; public: boolean }>();
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (entry.isFile() && /\.mdx?$/.test(file)) {
          const data = matter(fs.readFileSync(file, 'utf8')).data;
          const route = path
            .relative(root, file)
            .replace(/\.mdx?$/, '')
            .split(path.sep)
            .join('/');
          pages.set(data.id || `legacy:${route}`, {
            url: `/blog/${route
              .split('/')
              .map((part) => githubSlug(part))
              .join('/')
              .replace(/\/index$/, '')}/`,
            public:
              isPublicData(data) && isPublicFile(file, path.dirname(root)),
          });
        }
      }
    }
    walk(root);
    visit(tree, 'link', (node) => {
      if (!node.url.startsWith('page:')) return;
      // page:ID or page:ID#heading-slug
      const [id, fragment] = node.url.slice(5).split(/#(.*)/s);
      const target = pages.get(id);
      if (!target) throw new Error(`Unknown page link: ${node.url}`);
      if (!target.public && process.env.NODE_ENV !== 'development')
        throw new Error(`Public content links to private page: ${node.url}`);
      node.url = fragment ? `${target.url}#${fragment}` : target.url;
    });
  };
}
