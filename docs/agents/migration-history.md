# Project Audit & Migration History

> Split from [AGENTS.md](../../AGENTS.md). Historical record of completed refactors, cleanup audits, and `.gitignore` updates. Only needed for historical context.

---

## 15. Project Audit — Known Gaps to Fix

All structural gaps previously listed here (unorganized `src/components/` root,
duplicate `Pagination.astro`, data files in `src/lib/`, `projectsData.json` at root,
missing `shell.css`, SQL lab CSS in `global.css`) are resolved — see §25. Record new
gaps here when you find them, and fix them in the change that touches the area.

---

## 25. Migration Status

The rules in this file describe the **target state**. The table below tracks what has
and has not been converted yet. Update this table as work is completed.

| Area | Status | Notes |
|---|---|---|
| `src/components/shell/` subfolder | ✅ Done | 7 shell components moved and imports updated |
| `src/components/widget/` subfolder | ✅ Done | 8 widget components moved and imports updated |
| `src/components/lab/java/` subfolder | ✅ Done | 3 Java tab files moved to lab/java/ |
| `src/components/blog/` additions | ✅ Done | `PostList.astro`, `TagChips.astro` moved to blog/ |
| `Pagination.astro` duplicate resolved | ✅ Done | Deleted duplicate at root, kept `components/blog/Pagination.astro` |
| Data files moved from `src/lib/` | ✅ Done | `aws-system-design.ts`, `system-architecture.ts`, `labs.ts` moved to `src/data/` |
| `projectsData.json` moved to `src/data/` | ✅ Done | Moved to `src/data/projectsData.json`, imports updated to `@/data/projectsData.json` |
| `shell.css` extracted from `global.css` | ✅ Done | ~900 lines of shell CSS extracted to `src/styles/shell.css` |
| 2D SQL visualizers retired | ✅ Done | 2D components and `lab-sql.css` removed; missing content converted to 3D steps (indexes: page split; transactions: version chain, partition pruning) |
| Root screenshot PNGs deleted | ✅ Done | Cleaned all root debug screenshots |
| `faq/` deleted | ✅ Done | Cleaned leftover docs |
| `public/system-design.html` deleted | ✅ Done | Deleted dev prototype |
| Unused `public/static/images/` deleted | ✅ Done | 12 files (canada/, ocean.jpeg, google.png, github-traffic.png, sparrowhawk-avatar.jpg, both time-machine.jpg, projects/jira-clone.png, experiences/fpoly-logo.png). Kept the grit PNGs (listed as intentional in `docs/agents/content-and-backend.md` §17, now unreferenced). `404.gif` and `mario_coder.gif` were later replaced by `404.webp` / `mario_coder.webp` (3 MB → 0.45 MB, 373 KB → 227 KB at 960×540) |
| `.gitignore` gaps added | ✅ Done | Added patterns for screenshots, scratch/, etc. |
| Simulator iframe pages migrated to TS renderer | ✅ Done | All labs render via `SceneRenderer` + `StageEngine`; `public/dts/` removed |
| Simulator engine de-minified & typed | ✅ Done | `src/lib/simulator/stage/` + `draw/`, no `@ts-nocheck`; output verified byte-identical on all 142 lessons |
| Track pages consolidated | ✅ Done | 14 wrapper pages → `src/data/lab-track-pages.ts` + `[lesson].astro`; duplicate URLs get a canonical |

**When doing a migration task:** pick one row, complete it fully (move files + update
all imports + verify build passes), then mark it done. Do not do partial migrations.

---

## 26. `.gitignore` Gaps to Fix

The current `.gitignore` is missing entries for dev artifacts that accumulate at root.
Add these if not already present:

```gitignore
# Dev audit screenshots
*-audit.png
*-dark.png
*-light.png
spec-*.png
test-*.png
system-design-en.png
pills-screenshot.png

# Dev reference files
real-ref-*
ref-real-*

# Scratch / temp output
scratch/
test/
```
