import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './data/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    layout: z.string().nullable().optional(),
    summary: z.string().optional(),
    draft: z.boolean().default(false),
    images: z.array(z.string()).default([]),
  }),
});

export const collections = { blog };