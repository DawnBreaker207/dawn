import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './data/blog' }),
  schema: z.object({
    title: z.string(),
    seoTitle: z.string().optional(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    tags: z.array(z.string()).default([]),
    layout: z.string().nullable().optional(),
    summary: z.string().optional(),
    draft: z.boolean().default(false),
    images: z.array(z.string()).default([]),
  }),
});

const gists = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './data/gists' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    summary: z.string(),
    tags: z.array(z.string()).default([]),
    lang: z.string().default('bash'),
  }),
});

export const collections = { blog, gists };
