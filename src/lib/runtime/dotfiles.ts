import { FALLBACK_DOTFILES_PAYLOAD } from '@/data/dotfiles';
import { env } from '@/lib/env';
import { DOTFILES_REPO } from '@/lib/site';
import type { DotfileEntry, DotfilesPayload } from '@/types/data';

const GITHUB_API = 'https://api.github.com';
const TIMEOUT_MS = 4000;
const MAX_FILES = 18;
const MAX_FILE_BYTES = 24_000;

interface GhRepoMeta {
  default_branch?: string;
  pushed_at?: string;
}

interface GhTreeNode {
  path?: string;
  type?: string;
  size?: number;
}

interface GhTreeResponse {
  tree?: GhTreeNode[];
}

const SENSITIVE_PATTERN = /(^|\/)(\.env|.*secret.*|.*token.*|.*credential.*|id_rsa|id_ed25519|\.pem|\.key|\.npmrc|\.netrc)/i;

function isAllowedPath(path: string): boolean {
  if (!path || SENSITIVE_PATTERN.test(path)) return false;
  const lower = path.toLowerCase();
  if (lower.startsWith('.git/') || lower.includes('node_modules/')) return false;
  return /\.(md|txt|json|jsonc|ya?ml|toml|ini|conf|sh|bash|zsh|ps1|gitconfig|bashrc|zshrc|vimrc|editorconfig)$/i.test(lower)
    || /(^|\/)(\.gitconfig|\.bashrc|\.zshrc|\.profile|\.editorconfig|AGENTS\.md)$/i.test(path);
}

function inferGroup(path: string): string {
  const lower = path.toLowerCase();
  if (lower.startsWith('ai/') || lower.includes('agent') || lower.includes('skill') || lower.includes('prompt')) return 'AI Workflow';
  if (lower.includes('git')) return 'Git';
  if (lower.includes('vscode') || lower.includes('editor') || lower.includes('nvim') || lower.includes('vim') || lower.includes('idea')) return 'Editor';
  if (lower.includes('shell') || lower.includes('bash') || lower.includes('zsh') || lower.includes('powershell') || lower.endsWith('.ps1') || lower.endsWith('.sh')) return 'Shell';
  return 'Config';
}

function inferLang(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.ps1')) return 'powershell';
  if (lower.endsWith('.jsonc')) return 'jsonc';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.ini') || lower.endsWith('.gitconfig') || lower.includes('.gitconfig')) return 'ini';
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh') || lower.includes('bashrc') || lower.includes('zshrc')) return 'bash';
  return 'text';
}

function buildHeaders(): Record<string, string> {
  const token = env('GITHUB_API_TOKEN');
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'user-agent': 'dawn-blog',
  };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

export async function fetchDotfiles(repo = DOTFILES_REPO): Promise<DotfilesPayload> {
  const headers = buildHeaders();
  try {
    const metaRes = await fetch(`${GITHUB_API}/repos/${repo}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!metaRes.ok) return { ...FALLBACK_DOTFILES_PAYLOAD, repo };

    const meta = (await metaRes.json()) as GhRepoMeta; // GitHub REST repo metadata
    const branch = meta.default_branch || 'main';
    const treeRes = await fetch(`${GITHUB_API}/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!treeRes.ok) return { ...FALLBACK_DOTFILES_PAYLOAD, repo, branch };

    const treeData = (await treeRes.json()) as GhTreeResponse; // GitHub REST git tree
    const nodes = (treeData.tree ?? [])
      .filter((n) => n.type === 'blob' && n.path && (n.size ?? 0) > 0 && (n.size ?? 0) <= MAX_FILE_BYTES && isAllowedPath(n.path))
      .slice(0, MAX_FILES);

    if (nodes.length === 0) return { ...FALLBACK_DOTFILES_PAYLOAD, repo, branch };

    const files = (
      await Promise.all(
        nodes.map(async (node): Promise<DotfileEntry | null> => {
          const path = node.path ?? '';
          try {
            const rawUrl = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${path}`;
            const rawRes = await fetch(rawUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
            if (!rawRes.ok) return null;
            const content = await rawRes.text();
            return {
              path,
              group: inferGroup(path),
              lang: inferLang(path),
              description: `Synced from ${repo}/${path}`,
              content,
              url: `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${path}`,
            };
          } catch {
            return null;
          }
        })
      )
    ).filter((f): f is DotfileEntry => f !== null);

    if (files.length === 0) return { ...FALLBACK_DOTFILES_PAYLOAD, repo, branch };

    return {
      repo,
      branch,
      files,
      syncedAt: (meta.pushed_at ?? new Date().toISOString()).slice(0, 10),
      live: true,
    };
  } catch {
    return { ...FALLBACK_DOTFILES_PAYLOAD, repo };
  }
}
