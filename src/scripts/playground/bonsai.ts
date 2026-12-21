// Procedural ASCII Bonsai (inspired by Linux cbonsai)
// Seeded PRNG + recursive branch growth + live or instant render + copy ASCII.

type LeafTheme = 'green' | 'sakura' | 'autumn' | 'mono';

interface Cell {
  ch: string;
  cls: string;
}

interface DrawStep {
  x: number;
  y: number;
  ch: string;
  cls: string;
}

const LEAF_STYLES: Record<LeafTheme, { chars: string[]; classes: string[] }> = {
  green: { chars: ['&', '*', '@', '%', '#'], classes: ['c-leaf-g1', 'c-leaf-g2'] },
  sakura: { chars: ['*', 'o', '@', '+', '%'], classes: ['c-leaf-s1', 'c-leaf-s2'] },
  autumn: { chars: ['&', '*', '#', '%', 'o'], classes: ['c-leaf-a1', 'c-leaf-a2'] },
  mono: { chars: ['&', '*', '@', '%', '#'], classes: ['c-muted', ''] },
};

const POT_ART = [
  ':___________./~~~\\.___________:',
  ' \\                           / ',
  '  \\_________________________/  ',
  '  (_)                     (_)  ',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeHtml(ch: string): string {
  if (ch === '&') return '&amp;';
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  return ch;
}

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

export function initBonsai(): void {
  const screen = document.getElementById('pg-bonsai-screen') as HTMLElement | null;
  if (!screen || screen.dataset.pgBound === '1') return;
  screen.dataset.pgBound = '1';

  const growBtn = document.getElementById('bn-grow') as HTMLButtonElement | null;
  const instantBtn = document.getElementById('bn-instant') as HTMLButtonElement | null;
  const copyBtn = document.getElementById('bn-copy') as HTMLButtonElement | null;
  const lifeInput = document.getElementById('bn-life') as HTMLInputElement | null;
  const themeSel = document.getElementById('bn-theme') as HTMLSelectElement | null;
  const statusEl = document.getElementById('bn-status') as HTMLElement | null;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const COLS = 52;
  const ROWS = 19;
  let timer = 0;
  let currentSeed = Math.floor(Math.random() * 999999);
  let lastPlainText = '';

  const generateSteps = (seed: number, life: number, leafTheme: LeafTheme): DrawStep[] => {
    const rand = mulberry32(seed);
    const steps: DrawStep[] = [];
    const leafStyle = LEAF_STYLES[leafTheme];

    const potTop = ROWS - POT_ART.length;
    const potLeft = Math.floor((COLS - POT_ART[0].length) / 2);

    // Draw pot
    POT_ART.forEach((line, dy) => {
      for (let dx = 0; dx < line.length; dx++) {
        const ch = line[dx];
        if (ch === ' ') continue;
        const isSoil = dy === 0 && (ch === '.' || ch === '/' || ch === '~' || ch === '\\');
        steps.push({ x: potLeft + dx, y: potTop + dy, ch, cls: isSoil ? 'c-soil' : 'c-pot' });
      }
    });

    const addFoliage = (cx: number, cy: number, radius: number) => {
      const blobs = Math.max(4, Math.floor(radius * 4.2));
      for (let i = 0; i < blobs; i++) {
        const angle = rand() * Math.PI * 2;
        const distX = (rand() * 0.8 + 0.2) * radius * 2.1;
        const distY = (rand() * 0.75 + 0.2) * radius * 0.9;
        const x = Math.round(cx + Math.cos(angle) * distX);
        const y = Math.round(cy + Math.sin(angle) * distY);
        if (x < 1 || x >= COLS - 1 || y < 1 || y >= potTop) continue;
        steps.push({
          x,
          y,
          ch: pick(leafStyle.chars, rand),
          cls: pick(leafStyle.classes, rand),
        });
      }
    };

    const growBranch = (
      x: number,
      y: number,
      dx: number,
      dy: number,
      remaining: number,
      depth: number,
    ) => {
      let cx = x;
      let cy = y;
      let cdx = dx;
      let cdy = dy;

      for (let i = 0; i < remaining; i++) {
        const prevX = Math.round(cx);
        const prevY = Math.round(cy);

        // Organic bend — wider sweeping canopy
        if (depth === 0) {
          cdx += (rand() - 0.5) * 0.72;
          cdx = Math.max(-1.05, Math.min(1.05, cdx));
          cdy = -0.82;
        } else {
          cdx += (rand() - 0.5) * 0.55;
          cdy += (rand() - 0.55) * 0.22;
          cdy = Math.max(-0.78, Math.min(0.18, cdy));
        }

        cx += cdx;
        cy += cdy;

        const ix = Math.round(cx);
        const iy = Math.round(cy);
        if (ix < 2 || ix >= COLS - 2 || iy < 1 || iy > potTop) break;

        let glyph = '|';
        if (ix > prevX && iy < prevY) glyph = '/';
        else if (ix < prevX && iy < prevY) glyph = '\\';
        else if (iy === prevY) glyph = '_';
        else if (depth === 0 && i < 4) glyph = i % 2 === 0 ? '|' : '\\';

        const trunkChar = depth === 0 && i < 3 ? (rand() < 0.5 ? '|' : '/') : glyph;
        steps.push({ x: ix, y: iy, ch: trunkChar, cls: 'c-trunk' });

        // Thick trunk near base
        if (depth === 0 && remaining - i > life * 0.4) {
          steps.push({ x: ix + (cdx >= 0 ? -1 : 1), y: iy, ch: glyph === '\\' ? '\\' : '/', cls: 'c-trunk' });
        }

        // Split off child branch
        const canSplit = depth < 3 && i > 1 && i < remaining - 1;
        const splitChance = depth === 0 ? 0.44 : 0.28;
        if (canSplit && rand() < splitChance) {
          const dir = rand() < 0.5 ? -1 : 1;
          growBranch(
            cx,
            cy,
            dir * (0.75 + rand() * 0.85),
            -0.25 - rand() * 0.35,
            Math.max(2, Math.floor((remaining - i) * (0.62 + rand() * 0.24))),
            depth + 1,
          );
        }

        // Occasional canopy puff along upper twigs
        if (depth >= 1 && i > remaining * 0.5 && rand() < 0.4) {
          addFoliage(ix, iy, 1.7 + rand() * 1.1);
        }
      }

      // Canopy cluster at branch tip
      const r = depth === 0 ? 3.1 : depth === 1 ? 2.6 : 2.1;
      addFoliage(cx, cy, r);
    };

    // Anchor trunk directly onto the soil mound (zero floating gap)
    const rootX = Math.floor(COLS / 2);
    steps.push({ x: rootX - 1, y: potTop, ch: '/', cls: 'c-trunk' });
    steps.push({ x: rootX, y: potTop, ch: '|', cls: 'c-trunk' });
    steps.push({ x: rootX + 1, y: potTop, ch: '\\', cls: 'c-trunk' });

    growBranch(rootX, potTop, (rand() - 0.5) * 0.35, -0.82, life, 0);
    return steps;
  };

  const renderGrid = (grid: Cell[][]) => {
    let html = '';
    let plain = '';
    for (let y = 0; y < ROWS; y++) {
      let curCls = '';
      let chunk = '';
      let linePlain = '';
      for (let x = 0; x < COLS; x++) {
        const { ch, cls } = grid[y][x];
        linePlain += ch;
        const safe = escapeHtml(ch);
        if (cls !== curCls) {
          if (chunk) html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
          curCls = cls;
          chunk = safe;
        } else {
          chunk += safe;
        }
      }
      if (chunk) html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
      if (y < ROWS - 1) html += '\n';
      plain += linePlain.trimEnd() + '\n';
    }
    screen.innerHTML = html;
    lastPlainText = plain;
  };

  const startTree = (animate: boolean, newSeed: boolean) => {
    window.clearInterval(timer);
    if (newSeed) currentSeed = Math.floor(Math.random() * 999999);
    const life = Number(lifeInput?.value ?? 13);
    const theme = (themeSel?.value ?? 'green') as LeafTheme;
    const steps = generateSteps(currentSeed, life, theme);

    const grid: Cell[][] = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => ({ ch: ' ', cls: '' })),
    );

    const updateStatus = (done: boolean) => {
      if (statusEl) {
        statusEl.textContent = `seed #${currentSeed} · life ${life} · ${done ? 'grown' : 'growing...'}`;
      }
    };

    if (!animate || prefersReduced) {
      for (const s of steps) {
        if (s.y >= 0 && s.y < ROWS && s.x >= 0 && s.x < COLS) {
          grid[s.y][s.x] = { ch: s.ch, cls: s.cls };
        }
      }
      renderGrid(grid);
      updateStatus(true);
      return;
    }

    let idx = 0;
    const batch = Math.max(2, Math.floor(steps.length / 42));
    updateStatus(false);

    timer = window.setInterval(() => {
      const end = Math.min(steps.length, idx + batch);
      for (; idx < end; idx++) {
        const s = steps[idx];
        if (s.y >= 0 && s.y < ROWS && s.x >= 0 && s.x < COLS) {
          grid[s.y][s.x] = { ch: s.ch, cls: s.cls };
        }
      }
      renderGrid(grid);
      if (idx >= steps.length) {
        window.clearInterval(timer);
        updateStatus(true);
      }
    }, 32);
  };

  growBtn?.addEventListener('click', () => startTree(true, true));
  instantBtn?.addEventListener('click', () => startTree(false, true));
  lifeInput?.addEventListener('input', () => startTree(false, false));
  themeSel?.addEventListener('change', () => startTree(false, false));

  copyBtn?.addEventListener('click', () => {
    if (!lastPlainText) return;
    navigator.clipboard?.writeText(lastPlainText).then(() => {
      if (!copyBtn) return;
      const orig = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      setTimeout(() => {
        if (copyBtn) copyBtn.textContent = orig;
      }, 1500);
    }).catch(() => {});
  });

  const cleanup = () => {
    window.clearInterval(timer);
    document.removeEventListener('astro:before-swap', cleanup);
  };
  document.addEventListener('astro:before-swap', cleanup);

  startTree(!prefersReduced, false);
}
