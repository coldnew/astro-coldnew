/**
 * Unified plugin to expand link abbreviations in org-mode links
 */

import type { Plugin } from 'unified';
import { visit } from 'unist-util-visit';
import { expandLinkAbbreviation } from '../link-abbreviations';
import type { LinkAbbreviations } from '../types';

interface OrgLinkNode {
  type: 'link';
  path?: string;
  rawLink?: string;
  children?: any[];
}

interface RemarkLinkNode {
  type: 'link';
  url?: string;
  children?: any[];
}

/**
 * Uniorg plugin to expand link abbreviations in org AST
 * This runs before conversion to rehype/remark
 */
export const orgExpandLinkAbbreviations: Plugin<
  [{ abbreviations: LinkAbbreviations }]
> = (options) => {
  const { abbreviations } = options;

  return (tree) => {
    visit(tree, 'link', (node: OrgLinkNode) => {
      if (node.path) {
        const originalPath = node.path;
        const expandedPath = expandLinkAbbreviation(node.path, abbreviations);

        // If the path was expanded and there are no children (no explicit description),
        // we need to keep the original text as the link text
        if (
          expandedPath !== originalPath &&
          (!node.children || node.children.length === 0)
        ) {
          // Add a text node with the original abbreviation as the link text
          node.children = [{ type: 'text', value: originalPath }];
        }

        node.path = expandedPath;
      }
      if (node.rawLink) {
        node.rawLink = expandLinkAbbreviation(node.rawLink, abbreviations);
      }
    });
  };
};

/**
 * Remark plugin to expand link abbreviations (fallback for remark AST)
 */
export const remarkExpandLinkAbbreviations: Plugin<
  [{ abbreviations: LinkAbbreviations }]
> = (options) => {
  const { abbreviations } = options;

  return (tree) => {
    visit(tree, 'link', (node: RemarkLinkNode) => {
      if (node.url) {
        node.url = expandLinkAbbreviation(node.url, abbreviations);
      }
    });
  };
};
