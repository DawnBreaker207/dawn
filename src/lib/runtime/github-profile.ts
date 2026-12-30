import { FALLBACK_GITHUB_PROFILE } from '@/data/profile';
import { env } from '@/lib/env';
import { fetchContributions } from '@/lib/runtime/github';
import { GITHUB_USERNAME } from '@/lib/site';
import type { GitHubLanguageStat, GitHubProfileTelemetry, GitHubTopRepo } from '@/types/data';

const GITHUB_API = 'https://api.github.com';
const PROFILE_TIMEOUT_MS = 4000;
const MAX_LANG_REPOS = 12;
const LANG_BATCH_SIZE = 4;

interface GhUserResponse {
  login?: string;
  public_repos?: number;
  followers?: number;
  created_at?: string;
}

interface GhRepoResponse {
  name?: string;
  fork?: boolean;
  archived?: boolean;
  size?: number;
  language?: string | null;
  pushed_at?: string | null;
  html_url?: string;
  languages_url?: string;
}

function formatUptime(createdAt: string): string {
  const start = new Date(createdAt);
  if (Number.isNaN(start.getTime())) return FALLBACK_GITHUB_PROFILE.uptimeLabel;

  const now = new Date();
  let years = now.getUTCFullYear() - start.getUTCFullYear();
  let months = now.getUTCMonth() - start.getUTCMonth();
  let days = now.getUTCDate() - start.getUTCDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    days += prevMonthEnd.getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return FALLBACK_GITHUB_PROFILE.uptimeLabel;

  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`);
  if (days > 0 || parts.length === 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  return parts.join(', ');
}

function buildHeaders(): Record<string, string> {
  const token = env('GITHUB_API_TOKEN');
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'dawn-blog',
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T; // GitHub REST API JSON response
  } catch {
    return null;
  }
}

async function aggregateLanguages(
  repos: GhRepoResponse[],
  headers: Record<string, string>
): Promise<GitHubLanguageStat[]> {
  const candidates = repos
    .filter((r) => !r.fork && !r.archived && (r.size ?? 0) > 0 && Boolean(r.languages_url))
    .slice(0, MAX_LANG_REPOS);

  const totals = new Map<string, number>();

  for (let i = 0; i < candidates.length; i += LANG_BATCH_SIZE) {
    const batch = candidates.slice(i, i + LANG_BATCH_SIZE);
    const results = await Promise.all(
      batch.map((repo) =>
        repo.languages_url ? fetchJson<Record<string, number>>(repo.languages_url, headers) : Promise.resolve(null)
      )
    );
    for (const langs of results) {
      if (!langs) continue;
      for (const [name, bytes] of Object.entries(langs)) {
        if (typeof bytes === 'number' && bytes > 0) {
          totals.set(name, (totals.get(name) ?? 0) + bytes);
        }
      }
    }
  }

  const grandTotal = [...totals.values()].reduce((sum, n) => sum + n, 0);
  if (grandTotal <= 0) return [];

  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, bytes]) => ({
      name,
      pct: Math.round((bytes / grandTotal) * 1000) / 10,
    }));
}

function buildTopRepos(repos: GhRepoResponse[], username: string): GitHubTopRepo[] {
  return repos
    .filter((r) => !r.fork && !r.archived && r.name && r.name.toLowerCase() !== username.toLowerCase())
    .slice(0, 4)
    .map((r) => ({
      name: r.name ?? '',
      language: r.language ?? 'Code',
      pushedDate: (r.pushed_at ?? '').slice(0, 10) || FALLBACK_GITHUB_PROFILE.latestPushDate,
      url: r.html_url ?? `https://github.com/${username}/${r.name ?? ''}`,
    }));
}

export async function fetchGithubProfile(username = GITHUB_USERNAME): Promise<GitHubProfileTelemetry> {
  const headers = buildHeaders();
  const [user, repos, contributions] = await Promise.all([
    fetchJson<GhUserResponse>(`${GITHUB_API}/users/${encodeURIComponent(username)}`, headers),
    fetchJson<GhRepoResponse[]>(
      `${GITHUB_API}/users/${encodeURIComponent(username)}/repos?sort=pushed&per_page=30&type=owner`,
      headers
    ),
    fetchContributions(username).catch(() => null),
  ]);

  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const cutoffDate = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000);
  const cutoffStr = cutoffDate.toISOString().slice(0, 10);

  const activeDays = contributions
    ? contributions.filter((d) => d.count > 0 && d.date >= cutoffStr && d.date <= todayStr).length
    : FALLBACK_GITHUB_PROFILE.activeDays;

  const hasLiveRest = user !== null || repos !== null;
  if (!hasLiveRest) {
    return {
      ...FALLBACK_GITHUB_PROFILE,
      username,
      activeDays: contributions ? activeDays : FALLBACK_GITHUB_PROFILE.activeDays,
      live: false,
    };
  }

  const ownedRepos = repos ?? [];
  const topRepos = buildTopRepos(ownedRepos, username);
  const languages = ownedRepos.length > 0 ? await aggregateLanguages(ownedRepos, headers) : [];
  const latest = topRepos[0];

  return {
    username: user?.login ?? username,
    publicRepos: typeof user?.public_repos === 'number' ? user.public_repos : FALLBACK_GITHUB_PROFILE.publicRepos,
    followers: typeof user?.followers === 'number' ? user.followers : FALLBACK_GITHUB_PROFILE.followers,
    activeDays,
    uptimeLabel: user?.created_at ? formatUptime(user.created_at) : FALLBACK_GITHUB_PROFILE.uptimeLabel,
    latestPushRepo: latest?.name ?? FALLBACK_GITHUB_PROFILE.latestPushRepo,
    latestPushDate: latest?.pushedDate ?? FALLBACK_GITHUB_PROFILE.latestPushDate,
    languages: languages.length > 0 ? languages : FALLBACK_GITHUB_PROFILE.languages,
    topRepos: topRepos.length > 0 ? topRepos : FALLBACK_GITHUB_PROFILE.topRepos,
    syncedAt: new Date().toISOString().slice(0, 10),
    live: user !== null && repos !== null,
  };
}
