// Snapshots site stats (Umami traffic + DB reactions) into src/data/site-stats.json
// during the build. Any missing env or failed fetch keeps the existing snapshot
// so the build never fails and the page stays static (no client-side fetch).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const root = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(root, 'src', 'data', 'site-stats.json');
const TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;

function loadEnv() {
  const file = join(root, '.env.local');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.replace(/\r$/, '').match(/^\s*([\w.]+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

const previous = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};

async function fetchUmami() {
  const sharedUrl = process.env.SHARED_URL;
  if (!sharedUrl) return null;
  try {
    const url = new URL(sharedUrl);
    const parts = url.pathname.split('/').filter(Boolean);
    const shareId = parts[parts.indexOf('share') + 1];
    if (!shareId) return null;

    const authRes = await fetch(`${url.origin}/api/share/${shareId}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!authRes.ok) return null;
    const { token, websiteId } = await authRes.json();
    if (!token || !websiteId) return null;

    const headers = {
      'x-umami-share-token': token,
      // Umami v3 requires this alongside the share token.
      'x-umami-share-context': '1',
    };
    const now = Date.now();
    const [allRes, dayRes] = await Promise.all([
      fetch(`${url.origin}/api/websites/${websiteId}/stats?startAt=0&endAt=${now}`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
      fetch(`${url.origin}/api/websites/${websiteId}/stats?startAt=${now - DAY_MS}&endAt=${now}`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
    ]);
    if (!allRes.ok || !dayRes.ok) return null;

    const all = await allRes.json();
    const day = await dayRes.json();
    return {
      allTime: { hits: all.pageviews ?? null, visitors: all.visitors ?? null },
      last24h: { hits: day.pageviews ?? null, visitors: day.visitors ?? null },
    };
  } catch {
    return null;
  }
}

async function fetchReactions() {
  if (!process.env.DATABASE_URL) return null;
  const prisma = new PrismaClient();
  try {
    const sum = await prisma.stats.aggregate({
      _sum: { loves: true, applauses: true, ideas: true, bullseye: true },
    });
    const s = sum._sum;
    return (s.loves ?? 0) + (s.applauses ?? 0) + (s.ideas ?? 0) + (s.bullseye ?? 0);
  } catch {
    return null;
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

const [umami, reactions] = await Promise.all([fetchUmami(), fetchReactions()]);
const fresh = umami !== null || reactions !== null;

if (!fresh && existsSync(OUT)) {
  console.warn('[build-site-stats] No fresh data - keeping existing snapshot.');
  process.exit(0);
}

const next = {
  allTime: {
    hits: umami?.allTime.hits ?? previous.allTime?.hits ?? null,
    visitors: umami?.allTime.visitors ?? previous.allTime?.visitors ?? null,
    reactions: reactions ?? previous.allTime?.reactions ?? null,
  },
  last24h: {
    hits: umami?.last24h.hits ?? previous.last24h?.hits ?? null,
    visitors: umami?.last24h.visitors ?? previous.last24h?.visitors ?? null,
  },
  updatedAt: fresh ? new Date().toISOString() : previous.updatedAt ?? null,
};

writeFileSync(OUT, JSON.stringify(next, null, 2) + '\n');
console.log(
  `site-stats: hits=${next.allTime.hits} visitors=${next.allTime.visitors} reactions=${next.allTime.reactions} 24h=${next.last24h.hits}/${next.last24h.visitors}`
);
