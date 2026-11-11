import type { Element, Root, Text } from 'hast';
import { codeToHast, getSingletonHighlighter } from 'shiki';
import lispGrammars from 'shiki/langs/lisp.mjs';
import { visit } from 'unist-util-visit';
import { codeTransformer, treeHints } from '../../../src/lib/code-decoration';
import { newlispGrammar } from '../../../src/lib/code-grammars';
import {
  customGrammar,
  normalizeCodeLanguage,
} from '../../../src/lib/code-languages';

type RehypeShikiOptions = {
  themes?: {
    light: string;
    dark: string;
  };
  defaultColor?: false | 'light' | 'dark';
  langs?: unknown[];
};

function getClassName(node: Element): string[] {
  const className = node.properties?.className ?? node.properties?.class ?? [];

  if (Array.isArray(className)) {
    return className.map(String);
  }

  if (typeof className === 'string') {
    return className.split(/\s+/).filter(Boolean);
  }

  return [];
}

function getCodeText(node: Element): string {
  return node.children
    .map((child) => {
      if (child.type === 'text') {
        return (child as Text).value;
      }

      return '';
    })
    .join('');
}

function getCodeMeta(node: Element): string {
  const meta = node.data?.meta ?? node.properties?.meta;
  return typeof meta === 'string' ? meta : '';
}

function getTitle(meta: string): string | undefined {
  const match = meta.match(/title=(?:"([^"]+)"|'([^']+)'|([^\s]+))/);
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function getLang(node: Element): string {
  const langClass = getClassName(node).find((className) =>
    className.startsWith('language-')
  );

  return langClass?.slice('language-'.length) || 'text';
}

export function rehypeShiki(options: RehypeShikiOptions = {}) {
  return async (tree: Root) => {
    const transforms: Promise<void>[] = [];

    visit(tree, 'element', (node: Element) => {
      if (node.tagName !== 'pre') {
        return;
      }

      const code = node.children.find(
        (child): child is Element =>
          child.type === 'element' && child.tagName === 'code'
      );

      if (!code) {
        return;
      }

      transforms.push(
        (async () => {
          let lang = normalizeCodeLanguage(getLang(code));
          let meta = getCodeMeta(code);
          let source = getCodeText(code);
          const legacyTree = ['text', 'shellscript'].includes(lang)
            ? treeHints(source)
            : undefined;
          if (legacyTree) {
            source = legacyTree.code;
            meta += ` ${legacyTree.meta}`;
            lang = 'tree';
          }
          const shikiOptions = {
            themes: options.themes ?? {
              light: 'github-light',
              dark: 'github-dark',
            },
            defaultColor: options.defaultColor ?? false,
            langs: options.langs,
          };
          let highlighted: Root;

          const title = getTitle(meta);
          try {
            const grammar = customGrammar(lang);
            if (grammar) await getSingletonHighlighter({ langs: [grammar] });
            if (lang === 'newlisp')
              await getSingletonHighlighter({
                langs: [newlispGrammar(lispGrammars[0])],
              });
            highlighted = await codeToHast(source, {
              ...shikiOptions,
              lang: ['tree', 'eix'].includes(lang) ? 'text' : lang,
              includeExplanation: 'scopeName',
              transformers: [codeTransformer(lang, meta)],
            });
          } catch {
            // Plain text has no scopes, so no semantic decoration can color
            // it as source code; it keeps the usual scrollable code figure
            // (e.g. languages without a grammar such as `org`).
            try {
              highlighted = await codeToHast(source, {
                ...shikiOptions,
                lang: 'text',
              });
            } catch {
              // The original HAST remains escaped, copyable and complete.
              if (title) node.properties.title = title;
              return;
            }
          }
          const pre = highlighted.children.find(
            (child): child is Element =>
              child.type === 'element' && child.tagName === 'pre'
          );

          if (!pre) {
            return;
          }

          if (title) {
            pre.properties = {
              ...pre.properties,
              title,
            };
          }

          Object.assign(node, pre);
        })()
      );
    });

    await Promise.all(transforms);
  };
}
