import { type WorkspaceFeature, workspaceFeatures } from './workspace-features';

/**
 * Which workspaces offer a template. A template page belongs to its own
 * workspace; frontmatter `templateWorkspaces` adds others (`"*"` for every
 * workspace), and `templateFeature` keeps it to workspaces where that
 * feature pack is on, so a LeetCode template never shows up in the blog.
 */
export const ALL_WORKSPACES = '*';

type Frontmatter = Record<string, unknown> | undefined;

export type TemplatePage = {
  workspaceId?: string;
  template?: boolean;
  deletedAt?: string;
  frontmatter?: Frontmatter;
};

export type TemplateWorkspace = { id: string; features?: readonly string[] };

/** Other workspaces given in frontmatter, each once. */
export function templateWorkspaces(frontmatter: Frontmatter): string[] {
  const value = frontmatter?.templateWorkspaces;
  const list = Array.isArray(value) ? value : [];
  return [
    ...new Set(
      list.filter(
        (item): item is string => typeof item === 'string' && item.length > 0
      )
    ),
  ];
}

export function templateFeature(
  frontmatter: Frontmatter
): WorkspaceFeature | undefined {
  return workspaceFeatures([frontmatter?.templateFeature])[0];
}

export function templateAvailable(
  page: TemplatePage,
  workspace: TemplateWorkspace | undefined
) {
  const isTemplate = page.template ?? page.frontmatter?.template === true;
  if (!isTemplate || page.deletedAt || !workspace) return false;
  const feature = templateFeature(page.frontmatter);
  if (feature && !workspace.features?.includes(feature)) return false;
  if (page.workspaceId === workspace.id) return true;
  const shared = templateWorkspaces(page.frontmatter);
  return shared.includes(ALL_WORKSPACES) || shared.includes(workspace.id);
}
