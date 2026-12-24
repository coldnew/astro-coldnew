import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { generatedContentDir } from '../scripts/workspace/workspace-paths.mjs';

const stringArray = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value
      .split(/[,;]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return value;
}, z.array(z.string()));

const frontmatterBoolean = z.preprocess((value) => {
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
  }
  return value;
}, z.boolean());

const blog = defineCollection({
  loader: glob({
    base: `${generatedContentDir()}/blog`,
    pattern: '**/*.{md,mdx}',
  }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().optional(),
        id: z.string().optional(),
        parentId: z.string().optional(),
        order: z.number().default(0),
        position: z.string().optional(),
        deletedAt: z.string().optional(),
        description: z.string().optional(),
        date: z.coerce.date().default(new Date()),
        updatedDate: z.coerce.date().optional(),
        updated: z.coerce.date().optional(),
        heroImage: image().optional(),
        alias: stringArray.optional(),
        tags: stringArray.optional(),
        category: z.union([z.string(), z.array(z.string())]).optional(),
        series: z.string().optional(),
        seriesOrder: z.number().int().nonnegative().optional(),
        seriesLabel: z.string().optional(),
        published: frontmatterBoolean.default(true),
        draft: frontmatterBoolean.optional(),
        excerpt: z.string().optional(),
        aiSummary: z.string().optional(),
        // Not By AI is the default; `false` opts a post out.
        notByAi: z.boolean().optional(),
        publicAnnotations: z
          .array(
            z.object({
              id: z.string(),
              text: z.string(),
              anchor: z
                .object({
                  start: z.number().int().nonnegative(),
                  end: z.number().int().positive(),
                  quoteHash: z.string(),
                })
                .optional(),
            })
          )
          .optional(),
      })
      .passthrough(),
});

export const collections = { blog };
