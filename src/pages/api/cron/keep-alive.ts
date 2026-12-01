import type { APIRoute } from 'astro';
import { timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { prisma } from '@/lib/runtime/prisma';
import { SITE, SITE_URL } from '@/lib/site';

export const prerender = false;

const PING_TIMEOUT_MS = 8_000;
const UMAMI_COLLECT_ENDPOINT = 'https://analytics.dawn.io.vn/api/send';
// Standard browser UA so Umami's bot filter does not skip the synthetic DB write.
const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface PingResult {
  ok: boolean;
  mode: 'prisma' | 'supabase-rest' | 'umami-event';
  status: number | null;
  error?: string;
}

function isAuthorized(authHeader: string | null, expectedSecret: string | undefined): boolean {
  if (!authHeader || !expectedSecret) return false;
  const expected = `Bearer ${expectedSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Wakes the blog view/like Supabase DB by reusing the existing Prisma DATABASE_URL pool. */
async function pingBlogDatabase(): Promise<PingResult> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, mode: 'prisma', status: 200 };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Prisma error';
    return { ok: false, mode: 'prisma', status: null, error: message };
  }
}

/**
 * Wakes the Umami Supabase DB. Prefers direct REST (/rest/v1/) if configured,
 * otherwise sends a synthetic event to analytics.dawn.io.vn using UMAMI_WEBSITE_ID.
 */
async function pingUmamiDatabase(): Promise<PingResult> {
  const restUrl = env('UMAMI_SUPABASE_URL');
  const restKey = env('UMAMI_SUPABASE_ANON_KEY');

  if (restUrl && restKey) {
    try {
      const res = await fetch(`${restUrl.replace(/\/+$/, '')}/rest/v1/`, {
        method: 'GET',
        headers: { apikey: restKey },
        signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      });
      return {
        ok: res.ok,
        mode: 'supabase-rest',
        status: res.status,
        ...(res.ok ? {} : { error: res.statusText || `HTTP ${res.status}` }),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown REST fetch error';
      return { ok: false, mode: 'supabase-rest', status: null, error: message };
    }
  }

  const websiteId = env('UMAMI_WEBSITE_ID') ?? env('PUBLIC_UMAMI_WEBSITE_ID') ?? SITE.analytics.umamiWebsiteId;
  if (!websiteId) {
    return { ok: false, mode: 'umami-event', status: null, error: 'Missing UMAMI_WEBSITE_ID or UMAMI_SUPABASE_*' };
  }

  try {
    const res = await fetch(UMAMI_COLLECT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_UA,
        Origin: SITE_URL,
      },
      body: JSON.stringify({
        type: 'event',
        payload: {
          hostname: new URL(SITE_URL).hostname,
          language: 'en-US',
          screen: '1920x1080',
          title: 'Keep-Alive',
          url: '/_cron/keep-alive',
          website: websiteId,
          name: 'cron-keep-alive',
        },
      }),
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });

    return {
      ok: res.ok,
      mode: 'umami-event',
      status: res.status,
      ...(res.ok ? {} : { error: res.statusText || `HTTP ${res.status}` }),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Umami fetch error';
    return { ok: false, mode: 'umami-event', status: null, error: message };
  }
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const cronSecret = import.meta.env.CRON_SECRET ?? env('CRON_SECRET');
    if (!isAuthorized(request.headers.get('authorization'), cronSecret)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [blog, umami] = await Promise.all([pingBlogDatabase(), pingUmamiDatabase()]);

    const ok = blog.ok && umami.ok;
    return Response.json(
      {
        ok,
        timestamp: new Date().toISOString(),
        targets: { blog, umami },
      },
      { status: ok ? 200 : 500 },
    );
  } catch (error) {
    console.error('[cron/keep-alive] Unexpected error:', error);
    return Response.json(
      {
        ok: false,
        timestamp: new Date().toISOString(),
        error: 'Internal Server Error',
      },
      { status: 500 },
    );
  }
};
