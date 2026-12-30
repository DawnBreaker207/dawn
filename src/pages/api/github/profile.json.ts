import type { APIRoute } from 'astro';
import { apiCache } from '@/lib/api-cache';
import { fetchGithubProfile } from '@/lib/runtime/github-profile';
import type { GitHubProfileTelemetry } from '@/types/data';

export const prerender = false;

const cached = apiCache<GitHubProfileTelemetry>({
  ttlMs: 1000 * 60 * 60 * 3,
  maxAge: 3600,
  sMaxAge: 10800,
  stale: 86400,
});

export const GET: APIRoute = async () => cached('github-profile', fetchGithubProfile);
