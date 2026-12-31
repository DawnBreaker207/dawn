import { env } from '@/lib/env';
import { prisma } from '@/lib/runtime/prisma';

export interface SiteStatsPayload {
  ok: boolean;
  hits: number | null;
  visitors: number | null;
  reactions: number | null;
  hits24h: number | null;
  visitors24h: number | null;
}

interface UmamiAuth {
  base: string;
  websiteId: string;
  token: string;
}

const UMAMI_AUTH_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 3000;
const DAY_MS = 24 * 60 * 60 * 1000;

let umamiAuthCache: { value: UmamiAuth; expiresAt: number } | null = null;

// Share URL shape: https://<umami>/share/<shareId>
function parseUmamiShare(): { base: string; shareId: string } | null {
  try {
    const sharedUrl = env('SHARED_URL');
    if (!sharedUrl) return null;
    const url = new URL(sharedUrl);
    const parts = url.pathname.split('/').filter(Boolean);
    const shareIdx = parts.indexOf('share');
    const shareId = shareIdx >= 0 ? parts[shareIdx + 1] : undefined;
    return shareId ? { base: url.origin, shareId } : null;
  } catch {
    return null;
  }
}

async function getUmamiShareAuth(): Promise<UmamiAuth | null> {
  const now = Date.now();
  if (umamiAuthCache && umamiAuthCache.expiresAt > now) return umamiAuthCache.value;

  const parsed = parseUmamiShare();
  if (!parsed) return null;

  const res = await fetch(`${parsed.base}/api/share/${parsed.shareId}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as { token?: string; websiteId?: string };
  if (!data.token || !data.websiteId) return null;

  const value: UmamiAuth = { base: parsed.base, websiteId: data.websiteId, token: data.token };
  umamiAuthCache = { value, expiresAt: now + UMAMI_AUTH_TTL_MS };
  return value;
}

async function umamiFetch(path: string, retry = true): Promise<Response | null> {
  const auth = await getUmamiShareAuth();
  if (!auth) return null;

  const res = await fetch(`${auth.base}/api/websites/${auth.websiteId}${path}`, {
    headers: {
      'x-umami-share-token': auth.token,
      // Umami v3 requires this alongside the share token.
      'x-umami-share-context': '1',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if ((res.status === 401 || res.status === 403) && retry) {
    umamiAuthCache = null;
    return umamiFetch(path, false);
  }
  return res;
}

async function fetchUmamiTraffic() {
  const empty = { hits: null, visitors: null, hits24h: null, visitors24h: null };
  try {
    const auth = await getUmamiShareAuth();
    if (!auth) return empty;

    const now = Date.now();
    const [allRes, dayRes] = await Promise.all([
      umamiFetch(`/stats?startAt=0&endAt=${now}`),
      umamiFetch(`/stats?startAt=${now - DAY_MS}&endAt=${now}`),
    ]);

    const parse = async (res: Response | null) => {
      if (!res?.ok) return { hits: null, visitors: null };
      const data = (await res.json()) as { pageviews?: number; visitors?: number };
      return {
        hits: typeof data.pageviews === 'number' ? data.pageviews : null,
        visitors: typeof data.visitors === 'number' ? data.visitors : null,
      };
    };

    const allTime = await parse(allRes);
    const last24h = await parse(dayRes);
    return {
      hits: allTime.hits,
      visitors: allTime.visitors,
      hits24h: last24h.hits,
      visitors24h: last24h.visitors,
    };
  } catch {
    return empty;
  }
}

async function fetchReactions(): Promise<number | null> {
  try {
    const sum = await prisma.stats.aggregate({
      _sum: { loves: true, applauses: true, ideas: true, bullseye: true },
    });
    const s = sum._sum;
    return (s.loves ?? 0) + (s.applauses ?? 0) + (s.ideas ?? 0) + (s.bullseye ?? 0);
  } catch {
    return null;
  }
}

export async function fetchSiteStats(): Promise<SiteStatsPayload> {
  const [traffic, reactions] = await Promise.all([fetchUmamiTraffic(), fetchReactions()]);
  const payload = {
    hits: traffic.hits,
    visitors: traffic.visitors,
    reactions,
    hits24h: traffic.hits24h,
    visitors24h: traffic.visitors24h,
  };
  const ok = Object.values(payload).some((value) => value !== null);
  return { ok, ...payload };
}
