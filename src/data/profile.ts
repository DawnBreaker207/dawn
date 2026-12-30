import { GITHUB_USERNAME } from '@/lib/site';
import type { GitHubProfileTelemetry } from '@/types/data';

/** Real snapshot synced from DawnBreaker207 (2026-12-30 UTC), used as SSR & offline fallback. */
export const FALLBACK_GITHUB_PROFILE: GitHubProfileTelemetry = {
  username: GITHUB_USERNAME,
  publicRepos: 15,
  followers: 8,
  activeDays: 372,
  uptimeLabel: '3 years, 10 months, 9 days',
  latestPushRepo: 'CinePlex',
  latestPushDate: '2026-12-30',
  languages: [
    { name: 'TypeScript', pct: 49.8 },
    { name: 'Java', pct: 44.2 },
    { name: 'Python', pct: 2.3 },
    { name: 'JavaScript', pct: 1.5 },
    { name: 'Go', pct: 1.0 },
  ],
  topRepos: [
    { name: 'CinePlex', language: 'Java', pushedDate: '2026-12-30', url: `https://github.com/${GITHUB_USERNAME}/CinePlex` },
    { name: 'PC-Retail', language: 'Java', pushedDate: '2026-12-26', url: `https://github.com/${GITHUB_USERNAME}/PC-Retail` },
    { name: 'AI-Agents', language: 'TypeScript', pushedDate: '2026-09-26', url: `https://github.com/${GITHUB_USERNAME}/AI-Agents` },
    { name: 'Microz', language: 'TypeScript', pushedDate: '2026-05-30', url: `https://github.com/${GITHUB_USERNAME}/Microz` },
  ],
  syncedAt: '2026-12-30',
  live: false,
};

export interface StackTier {
  label: string;
  summary: string;
  items: string[];
}

export const STACK_TIERS: StackTier[] = [
  {
    label: 'Backend Core',
    summary: 'Primary runtime & API engineering',
    items: ['Java 21/25', 'Spring Boot', 'Go 1.24', 'Node.js'],
  },
  {
    label: 'Architecture',
    summary: 'Boundaries, modularity & communication',
    items: ['Modular Monolith', 'Microservices', 'ArchUnit', 'REST / Events'],
  },
  {
    label: 'Data & Messaging',
    summary: 'Storage engines, caching & streams',
    items: ['PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Kafka'],
  },
  {
    label: 'Frontend & Cloud',
    summary: 'Web clients, containers & local k8s',
    items: ['TypeScript', 'Angular', 'React', 'Docker', 'k3d'],
  },
];

export interface DevEnvRow {
  category: string;
  tools: string;
}

export const DEV_ENVIRONMENT: DevEnvRow[] = [
  { category: 'IDE & Editors', tools: 'IntelliJ IDEA (Java / Spring), Visual Studio Code' },
  { category: 'OS & Terminal', tools: 'Windows + WSL2 (Ubuntu), Windows Terminal, PowerShell, Bash' },
  { category: 'API & Databases', tools: 'DataGrip, DBeaver, Postman / Bruno' },
  { category: 'Containers & CLI', tools: 'Docker Desktop, Kubernetes (k3d), Git, GitHub CLI (gh)' },
  { category: 'AI Workflow', tools: 'Antigravity & Agentic CLI tooling' },
];
