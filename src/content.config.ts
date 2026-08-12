import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const stringArray = z.preprocess((value) => {
  if (typeof value === 'string') {
    return value
      .split(/[,;]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return value;
}, z.array(z.string()));

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        date: z.coerce.date().default(new Date()),
        updatedDate: z.coerce.date().optional(),
        updated: z.coerce.date().optional(),
        heroImage: image().optional(),
        alias: stringArray.optional(),
        tags: stringArray.optional(),
        category: z.union([z.string(), z.array(z.string())]).optional(),
        published: z.boolean().default(true),
        excerpt: z.string().optional(),
      })
      .passthrough(),
});

const frameworks = defineCollection({
  loader: glob({
    base: './src/content/frameworks',
    pattern: '**/*.{md,mdx}',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
  }),
});

const drafts = defineCollection({
  loader: glob({ base: './src/content/drafts', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      date: z.coerce.date().optional(),
      heroImage: image().optional(),
      published: z.boolean().default(false),
    }),
});

export const collections = { blog, frameworks, drafts };
