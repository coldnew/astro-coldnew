import type { WorkspaceBlueprint } from '../../lib/workspace-blueprints';

export type BlueprintSummary = {
  id: string;
  name: string;
  icon: string;
  description: string;
  databasesCount: number;
  templatesCount: number;
  pagesCount: number;
  hasHome: boolean;
  hasImporters: boolean;
  databases: Array<{ title: string; views: string[]; propertiesCount: number }>;
  templates: Array<{ title: string }>;
  pages: Array<{ title: string }>;
  importers: Array<{ id: string; label: string }>;
};

/**
 * Generates a structured human-readable summary of a blueprint for UI presentation.
 */
export function summarizeBlueprint(bp: WorkspaceBlueprint): BlueprintSummary {
  return {
    id: bp.id,
    name: bp.name,
    icon: bp.icon,
    description: bp.description,
    databasesCount: bp.databases?.length ?? 0,
    templatesCount: bp.templates?.length ?? 0,
    pagesCount: bp.pages?.length ?? 0,
    hasHome: Boolean(bp.home?.pageKey || bp.home?.mode === 'dashboard'),
    hasImporters: (bp.importers?.length ?? 0) > 0,
    databases: (bp.databases ?? []).map((db) => ({
      title: db.title,
      views: db.views.map((v) => v.name),
      propertiesCount: db.properties.length,
    })),
    templates: (bp.templates ?? []).map((tpl) => ({
      title: tpl.title,
    })),
    pages: (bp.pages ?? []).map((p) => ({
      title: p.title,
    })),
    importers: (bp.importers ?? []).map((imp) => ({
      id: imp.id,
      label: imp.label,
    })),
  };
}

/**
 * Validates a potential new workspace name against length limits and existing workspaces.
 */
export function validateWorkspaceName(
  name: string,
  existingNames: string[]
): { valid: boolean; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, error: '請輸入工作區名稱' };
  }
  if (trimmed.length > 80) {
    return { valid: false, error: '工作區名稱上限為 80 個字元' };
  }
  if (
    existingNames.some((n) => n.trim().toLowerCase() === trimmed.toLowerCase())
  ) {
    return { valid: false, error: '工作區名稱已存在' };
  }
  return { valid: true };
}
