import type { Element, Root, Text } from 'hast';
import { codeToHast } from 'shiki';
import { visit } from 'unist-util-visit';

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
          const lang = getLang(code);
          const meta = getCodeMeta(code);
          const shikiOptions = {
            themes: options.themes ?? {
              light: 'github-light',
              dark: 'github-dark',
            },
            defaultColor: options.defaultColor ?? false,
            langs: options.langs,
          };
          let highlighted: Root;

          try {
            highlighted = await codeToHast(getCodeText(code), {
              ...shikiOptions,
              lang,
            });
          } catch (error) {
            if (error instanceof Error && error.message.includes('Language')) {
              highlighted = await codeToHast(getCodeText(code), {
                ...shikiOptions,
                lang: 'text',
              });
            } else {
              throw error;
            }
          }
          const pre = highlighted.children.find(
            (child): child is Element =>
              child.type === 'element' && child.tagName === 'pre'
          );

          if (!pre) {
            return;
          }

          const title = getTitle(meta);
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
