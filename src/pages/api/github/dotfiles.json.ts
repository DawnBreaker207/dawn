import type { APIRoute } from 'astro';
import { apiCache } from '@/lib/api-cache';
import { fetchDotfiles } from '@/lib/runtime/dotfiles';
import type { DotfilesPayload } from '@/types/data';

export const prerender = false;

const cached = apiCache<DotfilesPayload>({
  ttlMs: 1000 * 60 * 60 * 3,
  maxAge: 3600,
  sMaxAge: 10800,
  stale: 86400,
});

export const GET: APIRoute = async () => cached('dotfiles', fetchDotfiles);
