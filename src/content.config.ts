import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx,org}' }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
        pubDate: z.coerce.date().optional().default(new Date()),
        updatedDate: z.coerce.date().optional(),
        heroImage: image().optional(),
        date: z.string().optional(),
        alias: z.array(z.string()).optional(),
      })
      .passthrough(),
});

const overview = defineCollection({
  loader: glob({
    base: './src/content/overview',
    pattern: '**/*.{md,mdx,org}',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
  }),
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

export const collections = { blog, overview, fumadocs, frameworks };
