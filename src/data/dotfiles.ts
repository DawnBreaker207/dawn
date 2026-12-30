import { DOTFILES_REPO } from '@/lib/site';
import type { DotfileEntry, DotfilesPayload } from '@/types/data';

const GH_BASE = `https://github.com/${DOTFILES_REPO}/blob/main`;

function makeEntry(
  path: string,
  group: string,
  lang: string,
  description: string,
  content: string
): DotfileEntry {
  return {
    path,
    group,
    lang,
    description,
    url: `${GH_BASE}/${path}`,
    content,
  };
}

export const FALLBACK_DOTFILES: DotfileEntry[] = [
  /* ── .agent/hooks & rules (distilled from real repos in D:\Code) ── */
  makeEntry(
    '.agent/hooks/format-after-edit.sh',
    '.agent/hooks',
    'bash',
    'PostToolUse hook that auto-formats Go, TS, CSS, JSON, and MD silently without blocking edits.',
    `#!/bin/sh
# PostToolUse(Edit|Write): format the file just written.
# Contract: NEVER fail and NEVER print — always exit 0.
set -u

payload=$(cat 2>/dev/null) || exit 0
[ -n "$payload" ] || exit 0
command -v python3 >/dev/null 2>&1 || exit 0

file=$(printf '%s' "$payload" | python3 -c '
import json, sys
try: d = json.load(sys.stdin)
except Exception: sys.exit(0)
for s in (d.get("tool_input"), d.get("toolInput"), d):
    if isinstance(s, dict):
        for k in ("file_path", "filePath", "path"):
            v = s.get(k)
            if isinstance(v, str) and v.strip():
                print(v.strip()); sys.exit(0)
' 2>/dev/null) || exit 0

[ -f "$file" ] || exit 0
case "$file" in */.claude/*|*/.agent/*) exit 0 ;; esac

case "$file" in
  *.go)
    command -v gofmt >/dev/null 2>&1 && gofmt -w "$file" >/dev/null 2>&1
    ;;
  *.ts|*.tsx|*.css|*.json|*.md)
    dir=$(dirname "$file")
    while [ -n "$dir" ] && [ "$dir" != "/" ]; do
      if [ -x "$dir/node_modules/.bin/prettier" ]; then
        "$dir/node_modules/.bin/prettier" --write "$file" >/dev/null 2>&1
        break
      fi
      parent=$(dirname "$dir"); [ "$parent" = "$dir" ] && break; dir=$parent
    done
    ;;
esac
exit 0`
  ),
  makeEntry(
    '.agent/rules/java-modular-monolith.md',
    '.agent/rules',
    'markdown',
    'Spring Boot Modular Monolith rules: boundaries, transactions, Flyway, Clock bean, and service bounds.',
    `# Java & Spring Boot Rules

## Boundaries & Layering
- Modules communicate only via \`*ModuleApi\` interfaces, DTOs, or domain events.
- **Controller:** never \`@Transactional\`, never inject \`*Repository\` or \`*ServiceImpl\`.
- **Service:** \`@Transactional(readOnly = true)\` on reads; never call external HTTP inside a DB transaction.
- **Side effects:** wrap post-commit SSE, emails, events, and Redis writes in \`AfterCommit.run(...)\`.
- **Time:** inject a \`Clock\` bean instead of calling static \`Instant.now()\` / \`LocalDateTime.now()\`.

## Database & Hygiene
- Keep \`spring.jpa.open-in-view: false\` and \`spring.flyway.validate-on-migrate: true\`.
- Version migrations strictly as \`V<next>__<snake_case>.sql\`; keep demo seeds out of default migrations.
- Avoid \`@Data\` on JPA \`@Entity\` classes — prefer \`@Getter\`/\`@Setter\` + safe \`id\`-based equality.
- No inline FQCNs, no \`@SuppressWarnings\`, target 150–300 LOC and 3–6 deps per service.
- Bind config via \`@ConfigurationProperties\` \`record\` + \`@Validated\` with explicit HTTP timeouts.

## Architecture & Test Gates
- Enforce module boundaries automatically with ArchUnit or Spring Modulith (\`ApplicationModules.verify()\`).
- Use Testcontainers (real Postgres/MySQL) for lock, index, and migration tests — never H2.
- Keep Checkstyle/lint green at root cause; never add \`@Disabled\` or weaken assertions.`
  ),
  makeEntry(
    '.agent/rules/go-layered-services.md',
    '.agent/rules',
    'markdown',
    'Go handler/service/repository boundaries distilled from real Go + Gin + GORM services.',
    `# Go Layered Service Rules

## Handler does 4 things
1. Bind request with \`ShouldBindJSON\` / \`ShouldBindQuery\` (never \`BindJSON\`).
2. Call \`query.Normalize()\` on list queries to prevent negative \`OFFSET\`.
3. Pass \`c.Request.Context()\` to the service (never pass \`*gin.Context\`).
4. Map errors through a single \`response.Error(c, err)\` helper.

## Service & Repository
- Export interfaces from services & repos; return DTOs from services, never ORM models.
- Pass \`tx *gorm.DB\` into write repo methods; services own transactions (repos never open one).
- Translate \`gorm.ErrRecordNotFound\` to package sentinel errors at the query site.
- Invalidate public catalog caches **after** commit, never inside the transaction.
- Detect Postgres conflicts via error-code predicates (unique / exclusion / deadlock), not string matching.`
  ),
  makeEntry(
    '.agent/rules/plan-first.md',
    '.agent/rules',
    'markdown',
    'Plan-first execution workflow from Dawn Blog AGENTS.md.',
    `# Plan First

Before editing a single line of code:
1. Read the relevant domain doc (\`docs/agents/\`) and existing source files.
2. Write out every step as a numbered list naming exact files and outcomes.
3. Follow the list in order — do not refactor unrelated code mid-task.
4. Put discovered side-issues into a separate list instead of context-switching.
5. Verify with type checks and live requests before marking done.`
  ),
  makeEntry(
    '.agent/rules/ui-and-tokens.md',
    '.agent/rules',
    'markdown',
    'Theme tokens (Light, Dark, Matrix), container queries, and screenshot QA.',
    `# UI & Tokens

- Never hardcode hex values in components — use semantic CSS custom properties (\`--bg\`, \`--bg-alt\`, \`--fg\`, \`--accent\`, \`--border\`).
- Define new tokens across all three themes: \`:root\`, dark, and \`.matrix\`.
- Prefer container queries (\`@md:\`, \`@2xl:\`) inside constrained studio panes.
- Always inspect real screenshots (Light & Dark) instead of trusting types alone.`
  ),
  makeEntry(
    '.agent/rules/security-and-hygiene.md',
    '.agent/rules',
    'markdown',
    'Generalized engineering guardrails: no suppressions, BE security, test integrity, and backlog discipline.',
    `# Security & Engineering Hygiene

## No Suppressions — Fix Root Cause
- Backend: never add \`@SuppressWarnings\`, \`CHECKSTYLE:OFF\`, \`NOSONAR\`, or inline FQCNs.
- Frontend: never add \`eslint-disable*\`, \`@ts-ignore\`, \`@ts-expect-error\`, or \`@ts-nocheck\`.
- Tests: never weaken assertions or add \`@Disabled\` / \`test.skip\` to force a green build.

## Backend Security & Contracts
- Deny by default; enforce authz, validation, and \`maxPageSize <= 100\` on the server.
- Never return ORM entities directly from controllers and avoid \`SELECT *\`.
- Always set \`connectTimeout\` + \`readTimeout\` on outbound HTTP, SMTP, and storage clients.
- Use real database containers (Testcontainers) instead of in-memory H2 for lock/SQL tests.
- Keep AI chat/agent tools **read-only** by default and isolate untrusted text inputs.

## Scope, Backlog & Token Discipline
- Record out-of-scope issues as one row in \`docs/BACKLOG.md\` instead of drifting mid-task.
- Run targeted tests first (\`-q\` / \`--silent\`); inspect the last 30–40 lines when logs are long.
- Never read or edit \`.env*\`, production configs, \`~/.ssh/*\`, or \`~/.aws/*\`.
- Commit cleanly with English Conventional Commits and no \`Co-Authored-By\` trailers.`
  ),
  makeEntry(
    '.agent/rules/frontend-angular.md',
    '.agent/rules',
    'markdown',
    'Generalized Angular + TypeScript rules: token storage, signals, XSS safety, and component limits.',
    `# Frontend & Angular Hygiene

## Security & State
- Keep access tokens in memory (signal/store) and refresh tokens in \`httpOnly\` cookies — never \`localStorage\`.
- Never bind untrusted user data via \`innerHTML\`; rely on standard template interpolation.
- Sync filter and pagination state with URL \`queryParams\` instead of hiding it inside global stores.

## Component & Type Discipline
- Use standalone components, modern control flow (\`@if\`, \`@for\`), and signal APIs (\`input()\`, \`output()\`, \`computed()\`).
- Separate \`.component.ts\` and \`.component.html\` (target <= 350–400 LOC per \`.ts\` file).
- Replace raw \`status: string\` with strict Union Types and shared constants.
- Clean up manual subscriptions with \`takeUntilDestroyed()\` and remove stray \`console.log\` calls.
- Verify UI edits with Light & Dark mode screenshots before marking complete.`
  ),
  makeEntry(
    '.agent/skills/README.md',
    '.agent/skills',
    'markdown',
    'Catalog of core workflow skills and external agent skills installed on my machine.',
    `# Agent Skills Catalog

## Core playbooks (checked in here)
- \`spring-boot-module\` — Modular Monolith slices, DTOs, ProblemDetail, ArchUnit
- \`go-service-check\` — context propagation, error wrapping, goroutines, timeouts
- \`sql-explain-review\` — PostgreSQL EXPLAIN (ANALYZE, BUFFERS) & lock waits
- \`angular-component\` — standalone signals, URL filters, RxJS cleanup
- \`docker-k3d-dev\` — Compose overlays, k3d pod triage, safe pruning
- \`code-review\` — correctness, security, layer boundaries, A11y
- \`ui-polish\` — WCAG contrast, focus rings, Light/Dark/Matrix screenshots
- \`git-atomic-commit\` — scoped Conventional Commits (no Co-Authored-By)
- \`readme-audit\` — verify README claims, commands, and links against source

## Community / installed skills (\`~/.agents/skills/\`)
- **UI & Design:** \`ui-ux-pro-max\`, \`improve-ui\`, \`impeccable\`, \`baseline-ui\`, \`design-system\`, \`fixing-accessibility\`, \`fixing-motion-performance\`
- **Frontend & SEO:** \`angular-developer\`, \`fixing-metadata\`, \`context7-mcp\`
- **Review & Docs:** \`open-code-review\`, \`readme-optimization\`, \`create-readme\`
- **GitHub & Branding:** \`github-profile-optimization\`, \`github-profile-studio\`, \`brand\`, \`banner-design\`, \`slides\``
  ),
  makeEntry(
    '.agent/skills/angular-component/SKILL.md',
    '.agent/skills',
    'markdown',
    'Build modern Angular standalone components with signals, URL filters, and clean RxJS teardown.',
    `---
name: angular-component
description: Create or refactor Angular components using signals, strict types, and safe cleanup.
---

- Use standalone components, \`@if\`/\`@for\` control flow, and \`input()\`/\`output()\`/\`computed()\`.
- Keep \`.component.ts\` and \`.component.html\` separate (target <= 350–400 LOC \`.ts\`).
- Sync filter & pagination state with URL \`queryParams\` instead of global stores.
- Clean up manual subscriptions with \`takeUntilDestroyed()\`; use Union Types instead of raw \`status: string\`.
- Never bind untrusted user strings via \`innerHTML\`; keep tokens in memory, not \`localStorage\`.`
  ),
  makeEntry(
    '.agent/skills/code-review/SKILL.md',
    '.agent/skills',
    'markdown',
    'Focused diff review checking correctness, security, architecture leaks, and A11y.',
    `---
name: code-review
description: Review staged or unstaged git diffs before merging.
---

1. **Correctness:** edge cases, null/empty handling, error propagation, races.
2. **Security:** authz/ownership checks, injection, leaked secrets, timeouts.
3. **Architecture:** module boundaries respected, existing helpers reused.
4. **UI & A11y:** contrast, focus rings, keyboard parity, container-query responsiveness.
5. **Diff hygiene:** no suppressions, dead code, stray logs, or unrelated edits.`
  ),
  makeEntry(
    '.agent/skills/docker-k3d-dev/SKILL.md',
    '.agent/skills',
    'markdown',
    'Validate Docker Compose overlays, debug k3d pods, and prune cache safely.',
    `---
name: docker-k3d-dev
description: Troubleshoot local Docker Compose stacks and k3d Kubernetes workloads.
---

- Validate overlays: \`docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet\`.
- Inspect pod events (\`kubectl describe\`) and \`--previous\` logs before restarting CrashLoopBackOff pods.
- Check service selectors, target ports, and readiness probes.
- Prune dangling images and stale build cache without deleting named data volumes.`
  ),
  makeEntry(
    '.agent/skills/git-atomic-commit/SKILL.md',
    '.agent/skills',
    'markdown',
    'Group working changes into clean Conventional Commits (only when explicitly asked).',
    `---
name: git-atomic-commit
description: Split changes into atomic Conventional Commits upon explicit user request.
---

1. Read \`git status\` and \`git diff --stat\` to separate independent features/fixes.
2. Stage each logical unit individually — never blind \`git add .\` across mixed concerns.
3. Write concise imperative messages: \`feat(scope): ...\`, \`fix(scope): ...\`, \`refactor(scope): ...\`.
4. Never add \`Co-Authored-By\` trailers and never push unless explicitly requested.`
  ),
  makeEntry(
    '.agent/skills/go-service-check/SKILL.md',
    '.agent/skills',
    'markdown',
    'Audit Go 1.24 handlers and services for context safety, error wrapping, and goroutine leaks.',
    `---
name: go-service-check
description: Review Go services for idioms, timeouts, cancellation, and race safety.
---

- Pass \`context.Context\` through DB, HTTP, and queue calls; enforce deadlines.
- Wrap errors with \`fmt.Errorf("...: %w", err)\`; translate not-found to sentinel errors.
- Confirm every goroutine exits cleanly on context cancellation or channel close.
- Always configure \`http.Server\` and \`http.Client\` timeouts; run \`go vet ./...\` and \`go test -race ./...\`.`
  ),
  makeEntry(
    '.agent/skills/readme-audit/SKILL.md',
    '.agent/skills',
    'markdown',
    'Audit a repository README against real source files, commands, links, and assets.',
    `---
name: readme-audit
description: Verify README claims, scripts, assets, and structure against the actual codebase.
---

1. Verify every install command, runtime version, and script against \`package.json\` / \`pom.xml\` / \`go.mod\`.
2. Check for broken image paths, empty links, typos, and stale badges.
3. Lead with What -> Why -> Quick Start -> Layout -> Credits/License.
4. Keep prose grounded — never invent stats or unverified benchmarks.`
  ),
  makeEntry(
    '.agent/skills/spring-boot-module/SKILL.md',
    '.agent/skills',
    'markdown',
    'Scaffold or refactor a Modular Monolith slice in Java 21/25 & Spring Boot.',
    `---
name: spring-boot-module
description: Build a clean feature slice following Modular Monolith boundaries.
---

- Expose only \`*ModuleApi\` / service interfaces and immutable \`record\` DTOs.
- Return RFC 9457 \`ProblemDetail\` for API errors; validate bounds and time windows.
- Enforce module imports with ArchUnit and run slice tests before full suite.`
  ),
  makeEntry(
    '.agent/skills/sql-explain-review/SKILL.md',
    '.agent/skills',
    'markdown',
    'Inspect slow PostgreSQL queries using EXPLAIN (ANALYZE, BUFFERS) and lock views.',
    `---
name: sql-explain-review
description: Diagnose slow PostgreSQL queries and lock contention.
---

1. Capture \`EXPLAIN (ANALYZE, BUFFERS)\` on realistic data volume.
2. Spot sequential scans, bad row estimates, and temp disk spills.
3. Check \`pg_stat_activity\` / \`pg_blocking_pids(pid)\` for lock waits before blaming CPU.`
  ),
  makeEntry(
    '.agent/skills/ui-polish/SKILL.md',
    '.agent/skills',
    'markdown',
    'Visual QA checklist: WCAG contrast, focus rings, Light/Dark/Matrix, and real screenshots.',
    `---
name: ui-polish
description: Audit frontend UI changes against design tokens and real rendered screenshots.
---

1. Use semantic CSS custom properties across Light, Dark, and Matrix — no hardcoded hex.
2. Ensure readable text \`>= 12px\`, visible \`:focus-visible\` rings, and \`aria-pressed\` on toggles.
3. Use container queries inside narrow panes and avoid nested vertical scroll traps.
4. Capture Playwright screenshots (Light & Dark) and inspect them visually before finishing.`
  ),

  /* ── .agy (Antigravity CLI, sanitized) ──────────────────────────── */
  makeEntry(
    '.agy/settings.json',
    '.agy',
    'json',
    'Sanitized Antigravity CLI config: orchestrator models and secret-safe permission guardrails.',
    `{
  "colorScheme": "tokyo night",
  "model": "Claude Opus 5.5 (Medium)",
  "orchestrator": {
    "planner": "Gemini 4 Neon (Medium)",
    "executor": "Gemini 4 Hydrogen (Medium)"
  },
  "permissions": {
    "deny": [
      "command(rm -rf /)",
      "command(sudo)"
    ],
    "ask": [
      "read_file(.env)",
      "read_file(.env.local)",
      "read_file(.env.production)",
      "read_file(src/main/resources/application-prod.yml)",
      "read_file(src/environments/environment.prod.ts)",
      "read_file(~/.ssh/*)",
      "read_file(~/.aws/*)",
      "read_file(~/.gemini/*)",
      "command(git push)",
      "command(git reset --hard)",
      "command(docker system prune)",
      "execute_url(*)"
    ]
  }
}`
  ),

  /* ── .claude (real global config) ───────────────────────────────── */
  makeEntry(
    '.claude/settings.json',
    '.claude',
    'json',
    'Real global Claude Code settings keeping commits free of Co-Authored-By trailers.',
    `{
  "includeCoAuthoredBy": false,
  "model": "sonnet",
  "effortLevel": "medium",
  "agentPushNotifEnabled": true
}`
  ),

  /* ── .opencode (real global configs, sanitized) ─────────────────── */
  makeEntry(
    '.opencode/cli.json',
    '.opencode',
    'json',
    'Real OpenCode CLI preferences: word-wrapped diffs, cwd-scoped tabs, select-to-copy.',
    `{
  "$schema": "https://opencode.ai/v2/cli.json",
  "diffs": {
    "wrap": "word",
    "view": "auto"
  },
  "session": {
    "sidebar": "auto",
    "scrollbar": true,
    "thinking": "hide",
    "markdown": "rendered",
    "grouping": "auto",
    "verbosity": "medium",
    "image_preview": true,
    "new_location": "launch",
    "permissions": "prompt"
  },
  "animations": true,
  "theme": {
    "name": "tokyonight",
    "mode": "system"
  },
  "tabs": {
    "scope": "cwd",
    "layout": "horizontal",
    "indicators": "status",
    "mode": "on"
  },
  "terminal": {
    "copy": "select"
  }
}`
  ),
  makeEntry(
    '.opencode/AGENTS.md',
    '.opencode',
    'markdown',
    'Global OpenCode instructions pairing CodeGraph exploration with Context7 live docs.',
    `# Global Agent Instructions

## CodeGraph
In repositories with a \`.codegraph/\` directory, query CodeGraph before grep/find:
- MCP tool: \`codegraph_explore\` (symbols, verbatim source, and call paths).
- Shell fallback: \`codegraph explore "<symbol names or question>"\`.

## Context7 Docs
Use Context7 MCP whenever working with library/framework APIs, version migrations, or CLI flags:
1. Resolve library ID via \`resolve-library-id\`.
2. Call \`query-docs\` with a single focused concept per request.
3. Skip for refactoring, debugging business logic, or general CS concepts.`
  ),

  /* ── .vscode (real user configs, strictly sanitized) ────────────── */
  makeEntry(
    '.vscode/settings.json',
    '.vscode',
    'jsonc',
    'Sanitized real VS Code settings: Andromeda theme, formatters, file nesting, and AI safety rules.',
    `{
  "workbench.colorTheme": "Andromeda",
  "workbench.iconTheme": "material-icon-theme",
  "workbench.startupEditor": "none",
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "editor.tabSize": 2,
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "[go]": { "editor.defaultFormatter": "golang.go" },
  "[typescript]": { "editor.defaultFormatter": "rvest.vs-code-prettier-eslint" },
  "[typescriptreact]": { "editor.defaultFormatter": "vscode.typescript-language-features" },
  "[csharp]": { "editor.defaultFormatter": "ms-dotnettools.csharp" },
  "[xml]": { "editor.defaultFormatter": "DotJoshJohnson.xml" },
  "[svg]": { "editor.defaultFormatter": "jock.svg" },
  "files.autoSave": "afterDelay",
  "git.autofetch": true,
  "git.confirmSync": false,
  "git.openRepositoryInParentFolders": "never",
  "explorer.compactFolders": false,
  "explorer.fileNesting.patterns": {
    "*.ts": "\${capture}.js",
    "*.tsx": "\${capture}.ts",
    "tsconfig.json": "tsconfig.*.json",
    "package.json": "package-lock.json, yarn.lock, pnpm-lock.yaml, bun.lockb"
  },
  "chat.tools.edits.autoApprove": {
    "**/*": true,
    "**/.env*": false,
    "**/application-prod*": false,
    "**/environment.prod*": false
  },
  "chat.tools.terminal.autoApprove": {
    "*": true,
    "/(\\\\.env|application-prod|environment\\\\.prod|\\\\.ssh|\\\\.aws|\\\\.gemini)/i": false
  }
}`
  ),
  makeEntry(
    '.vscode/keybindings.json',
    '.vscode',
    'jsonc',
    'Real VS Code keybinding override from my local User profile.',
    `[
  {
    "key": "shift+alt+f",
    "command": "prettier.forceFormatDocument"
  }
]`
  ),
  makeEntry(
    '.vscode/extensions.txt',
    '.vscode',
    'text',
    'Curated subset of extensions installed on my machine (code --list-extensions).',
    `eliverlara.andromeda
astro-build.astro-vscode
bradlc.vscode-tailwindcss
esbenp.prettier-vscode
editorconfig.editorconfig
eamodio.gitlens
donjayamanne.githistory
github.vscode-pull-request-github
golang.go
cyrilletuzi.angular-schematics
anthropic.claude-code
bierner.markdown-mermaid
aaron-bond.better-comments
christian-kohler.path-intellisense
chrmarti.regex
jock.svg
dotjoshjohnson.xml`
  ),

  /* ── gh & terminal (real global configs, cleaned) ───────────────── */
  makeEntry(
    'gh/config.yml',
    'gh',
    'yaml',
    'Real GitHub CLI global config: HTTPS protocol, clipboard copy, and pr checkout alias.',
    `version: 1
git_protocol: https
prompt: enabled
prefer_editor_prompt: disabled
clipboard: enabled
color_labels: disabled
spinner: enabled
aliases:
  co: pr checkout`
  ),
  makeEntry(
    'terminal/windows-terminal.json',
    'terminal',
    'jsonc',
    'Cleaned Windows Terminal defaults (copy/paste, split pane, core shell profiles).',
    `{
  "copyFormatting": "none",
  "copyOnSelect": false,
  "keybindings": [
    { "id": "Terminal.CopyToClipboard", "keys": "ctrl+c" },
    { "id": "Terminal.PasteFromClipboard", "keys": "ctrl+v" },
    { "id": "Terminal.DuplicatePaneAuto", "keys": "alt+shift+d" }
  ],
  "profiles": [
    { "name": "PowerShell", "source": "Windows.Terminal.PowershellCore" },
    { "name": "Windows PowerShell" },
    { "name": "Git Bash", "source": "Git" },
    { "name": "WSL (Debian / docker)", "source": "Microsoft.WSL" }
  ]
}`
  ),

  /* ── intellij ───────────────────────────────────────────────────── */
  makeEntry(
    'intellij/keymaps.md',
    'intellij',
    'markdown',
    'Daily IntelliJ IDEA shortcuts across JetBrains IDEs (IntelliJ, WebStorm, PyCharm).',
    `# JetBrains Keymaps (Windows)

| Action | Shortcut |
|---|---|
| Search Everywhere | \`Shift Shift\` |
| Go to File / Class | \`Ctrl+Shift+N\` / \`Ctrl+N\` |
| Recent Files | \`Ctrl+E\` |
| Find Usages | \`Alt+F7\` |
| Extract Variable / Method | \`Ctrl+Alt+V\` / \`Ctrl+Alt+M\` |
| Run / Debug Context | \`Ctrl+Shift+F10\` |
| Toggle Breakpoint | \`Ctrl+F8\` |
| Reformat Code | \`Ctrl+Alt+L\` |
| Optimize Imports | \`Ctrl+Alt+O\` |`
  ),

  /* ── templates (language-agnostic starter blueprints) ───────────── */
  makeEntry(
    'templates/new-project-structure.md',
    'templates',
    'markdown',
    'Language-agnostic repository skeleton for starting any new backend + frontend project cleanly.',
    `# New Project Structure Blueprint

\`\`\`text
my-project/
├── AGENTS.md                   # Entrypoint & routing table for AI agents
├── .editorconfig               # Shared indentation & line-ending baseline
├── .gitignore                  # Secrets, OS noise, build artifacts
├── .env.example                # Documented env keys (never real values)
├── Makefile                    # One-command dev / test / migrate / down
├── backend/                    # API, domain modules, migrations, tests
├── frontend/                   # SPA/SSR app, shared UI, E2E tests
├── infra/
│   ├── docker-compose.yml      # Local dev dependencies (DB, cache, queue)
│   └── docker-compose.prod.yml # Production overlay (pinned image tags)
├── docs/
│   ├── INDEX.md                # Map of docs (load only what the task needs)
│   ├── PRODUCT.md              # Scope & non-goals
│   ├── BACKLOG.md              # Out-of-scope issues (1 concise row each)
│   ├── security/INVARIANTS.md  # Non-negotiable security & SRE rules
│   └── rules/                  # Domain rules (backend, frontend, testing, workflow)
└── .agent/
    ├── rules/                  # Short always-on guardrails
    ├── skills/                 # Repeatable task playbooks (SKILL.md)
    └── hooks/                  # Silent post-edit formatters
\`\`\`

## Day-1 bootstrap checklist
1. Add \`.editorconfig\`, \`.gitignore\`, \`.env.example\`, and \`AGENTS.md\` before feature code.
2. Wire CI early: format/lint, type check, unit tests, and architecture boundary test.
3. Keep \`docs/BACKLOG.md\` ready so side-issues never derail the active task.
4. Configure secret-safe AI tool permissions (block \`.env*\`, prod configs, \`~/.ssh/*\`).`
  ),
  makeEntry(
    'templates/AGENTS-starter.md',
    'templates',
    'markdown',
    'Drop-in AGENTS.md starter with routing table, scope guards, and verification gates.',
    `# AGENTS.md — Contributor & Agent Rules

> Read \`docs/INDEX.md\` first, then open only the rule file(s) matching your task.

## Routing Table

| Area / Task | Required Reading |
| --- | --- |
| Any code or doc edit | \`docs/rules/workflow.md\` |
| Backend / API / DB | \`docs/rules/backend.md\` |
| Frontend / UI / A11y | \`docs/rules/frontend.md\` |
| Tests & CI gates | \`docs/rules/testing.md\` |
| Auth, secrets, SRE | \`docs/security/INVARIANTS.md\` |

## Working Protocol
1. **Plan first:** write a numbered step list naming exact files before editing.
2. **Stay in scope:** log unrelated issues in \`docs/BACKLOG.md\` instead of drifting.
3. **Fix root cause:** never suppress lint/type/checkstyle warnings or skip failing tests.
4. **Protect secrets:** never read or edit \`.env*\`, prod configs, or credentials.
5. **Verify before done:** run targeted checks, full relevant build, and UI screenshots (Light & Dark).
6. **Git safety:** never commit or push unless explicitly requested.`
  ),

  /* ── root configs (real global files, sanitized) ────────────────── */
  makeEntry(
    '.wslconfig',
    'root',
    'ini',
    'Real WSL 2.4.13 config on Windows 10 for Docker and cgroup v2 compatibility.',
    `# WSL 2.4.13 on Win10 rejects instanceIdleTimeout/vmIdleTimeout.
[wsl2]
memory=6GB
swap=4GB
localhostForwarding=true
kernelCommandLine = cgroup_no_v1=all`
  ),
  makeEntry(
    '.gitconfig',
    'root',
    'ini',
    'Sanitized real global .gitconfig using GitHub CLI credential helper and Git LFS.',
    `[user]
  name = DawnBreaker
  email = 126256917+DawnBreaker207@users.noreply.github.com
  useConfigOnly = true

[init]
  defaultBranch = main

[core]
  autocrlf = true

[filter "lfs"]
  required = true
  clean = git-lfs clean -- %f
  smudge = git-lfs smudge -- %f
  process = git-lfs filter-process

[credential "https://github.com"]
  helper =
  helper = !'C:\\Program Files\\GitHub CLI\\gh.exe' auth git-credential

[credential "https://gist.github.com"]
  helper =
  helper = !'C:\\Program Files\\GitHub CLI\\gh.exe' auth git-credential`
  ),
  makeEntry(
    '.editorconfig',
    'root',
    'ini',
    'Consistent indentation (2 spaces web/TS, 4 spaces Java/Go) across editors.',
    `root = true

[*]
charset = utf-8
end_of_line = lf
indent_style = space
indent_size = 2
insert_final_newline = true
trim_trailing_whitespace = true

[*.{java,go}]
indent_size = 4

[*.md]
trim_trailing_whitespace = false`
  ),
];

export const FALLBACK_DOTFILES_PAYLOAD: DotfilesPayload = {
  repo: DOTFILES_REPO,
  branch: 'main',
  files: FALLBACK_DOTFILES,
  syncedAt: '2026-12-30',
  live: false,
};

export function countLines(text: string): number {
  if (!text) return 0;
  return text.split('\n').length;
}

export interface DotfileTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: DotfileTreeNode[];
  file?: DotfileEntry;
}

/** Builds a recursive nested file tree mirroring VS Code explorer order (folders first, then files). */
export function buildDotfileTree(files: DotfileEntry[]): DotfileTreeNode[] {
  const root: DotfileTreeNode = { name: '', path: '', isDir: true, children: [] };

  for (const file of files) {
    const parts = file.path.split('/');
    let current = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const partPath = parts.slice(0, i + 1).join('/');
      const isLast = i === parts.length - 1;

      if (isLast) {
        current.children.push({
          name: part,
          path: partPath,
          isDir: false,
          children: [],
          file,
        });
      } else {
        let dir = current.children.find((n) => n.isDir && n.name === part);
        if (!dir) {
          dir = { name: part, path: partPath, isDir: true, children: [] };
          current.children.push(dir);
        }
        current = dir;
      }
    }
  }

  const sortNodes = (nodes: DotfileTreeNode[]): DotfileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root.children);
}
