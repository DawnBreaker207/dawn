import type { GithubRepository } from './server';

export interface Project {
  type: 'work' | 'self';
  title: string;
  description?: string;
  imgSrc: string;
  url?: string;
  repo?: string | GithubRepository | null;
  builtWith: string[];
}

export interface GitHubLanguageStat {
  name: string;
  pct: number;
}

export interface GitHubTopRepo {
  name: string;
  language: string;
  pushedDate: string;
  url: string;
}

export interface GitHubProfileTelemetry {
  username: string;
  publicRepos: number;
  followers: number;
  activeDays: number;
  uptimeLabel: string;
  latestPushRepo: string;
  latestPushDate: string;
  languages: GitHubLanguageStat[];
  topRepos: GitHubTopRepo[];
  syncedAt: string;
  live: boolean;
}

export interface DotfileEntry {
  path: string;
  group: string;
  lang: string;
  description: string;
  content: string;
  url?: string;
}

export interface DotfilesPayload {
  repo: string;
  branch: string;
  files: DotfileEntry[];
  syncedAt: string;
  live: boolean;
}