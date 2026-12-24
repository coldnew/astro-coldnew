// @ts-check
import path from 'node:path';

export const workspaceDir = () =>
  path.resolve(process.env.WORKSPACE_DIR || 'workspace');
export const pagesDir = () => path.join(workspaceDir(), 'pages');
export const publicationDir = () =>
  path.resolve(
    process.env.PUBLICATION_DIR ||
      path.join(workspaceDir(), 'publications', 'blog')
  );
export const generatedContentDir = () =>
  path.resolve(process.env.GENERATED_CONTENT_DIR || '.generated/content');
