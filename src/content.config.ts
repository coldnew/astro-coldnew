import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx,org}' }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        date: z.coerce.date().default(new Date()),
        updatedDate: z.coerce.date().optional(),
        heroImage: image().optional(),
        alias: z.array(z.string()).optional(),
        tags: z.array(z.string()).optional(),
        category: z.union([z.string(), z.array(z.string())]).optional(),
        published: z.boolean().default(true),
        excerpt: z.string().optional(),
      })
      .passthrough(),
});

const fumadocs = defineCollection({
  loader: glob({
    base: './src/content/fumadocs',
    pattern: '**/*.{md,mdx,org}',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
  }),
});

const frameworks = defineCollection({
  loader: glob({
    base: './src/content/frameworks',
    pattern: '**/*.{md,mdx,org}',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
  }),
});

const drafts = defineCollection({
  loader: glob({ base: './src/content/drafts', pattern: '**/*.{md,mdx,org}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      date: z.coerce.date().optional(),
      heroImage: image().optional(),
      published: z.boolean().default(false),
    }),
});

export const collections = { blog, fumadocs, frameworks, drafts };
