import type { APIRoute } from 'astro';
import { fetchSiteStats } from '@/lib/runtime/site-stats';

export const prerender = false;

const HEADERS: HeadersInit = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export const GET: APIRoute = async () => {
  const payload = await fetchSiteStats();
  return new Response(JSON.stringify(payload), { headers: HEADERS });
};
