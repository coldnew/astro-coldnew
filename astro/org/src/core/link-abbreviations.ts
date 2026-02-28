/**
 * Link abbreviation support for org-mode
 * Handles #+LINK: directives that define link shortcuts
 */

import type { LinkAbbreviations } from './types';

/**
 * Extract link abbreviations from org content
 * Format: #+LINK: key url
 * Example: #+LINK: kiro https://kiro.dev/
 */
export function extractLinkAbbreviations(content: string): LinkAbbreviations {
  const abbreviations: LinkAbbreviations = {};
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    if (!line.startsWith('#+LINK:')) continue;

    const match = line.match(/^#\+LINK:\s+(\S+)\s+(.+)$/i);
    if (match) {
      const key = match[1].toLowerCase();
      const url = match[2].trim();
      abbreviations[key] = url;
    }
  }

  return abbreviations;
}

/**
 * Expand link abbreviation in a link path
 * Supports both simple abbreviations and path suffixes
 *
 * Examples:
 * - [[kiro]] -> https://kiro.dev/
 * - [[kiro-cli]] -> https://kiro.dev/cli/
 * - [[kiro:docs]] -> https://kiro.dev/docs
 */
export function expandLinkAbbreviation(
  linkPath: string,
  abbreviations: LinkAbbreviations
): string {
  // First, check if the entire path is an abbreviation key (without colon)
  const directKey = linkPath.toLowerCase();
  if (abbreviations[directKey]) {
    return abbreviations[directKey];
  }

  // Check if this is an abbreviated link with path (contains :)
  const colonIndex = linkPath.indexOf(':');
  if (colonIndex === -1) {
    return linkPath; // Not an abbreviation
  }

  const key = linkPath.slice(0, colonIndex).toLowerCase();
  const suffix = linkPath.slice(colonIndex + 1);

  // Look up the abbreviation
  const baseUrl = abbreviations[key];
  if (!baseUrl) {
    return linkPath; // Not an abbreviation, return as-is
  }

  // Expand the abbreviation with suffix
  return baseUrl + suffix;
}
