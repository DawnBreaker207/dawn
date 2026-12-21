// ASCII Aquarium (inspired by Linux asciiquarium)
// Pure monospace grid renderer with ANSI-like color classes adapting to light/dark/matrix themes.

interface Sprite {
  right: string[];
  left: string[];
  colorClass: string;
}

interface Entity {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  bobAmp: number;
}

interface Bubble {
  x: number;
  y: number;
  speed: number;
  glyph: string;
}

interface Food {
  x: number;
  y: number;
  speed: number;
}

interface Kelp {
  x: number;
  height: number;
  phase: number;
}

const FISH_SPRITES: Sprite[] = [
  {
    right: ['><(((°>'],
    left: ['<°)))><'],
    colorClass: 'c-fish-a',
  },
  {
    right: ['  ,  ', '>°))}', '  \'  '],
    left: ['  ,  ', '{((°<', '  \'  '],
    colorClass: 'c-fish-b',
  },
  {
    right: ['><((º>'],
    left: ['<º))><'],
    colorClass: 'c-fish-d',
  },
  {
    right: ['  __ ', '><_°>', '  `` '],
    left: [' __  ', '<°_><', ' ``  '],
    colorClass: 'c-fish-c',
  },
  {
    right: ['>=((°>'],
    left: ['<°))=<'],
    colorClass: 'c-fish-b',
  },
];

const SHARK_SPRITE: Sprite = {
  right: [
    '        /\\     ',
    '  _____/  \\___ ',
    '>/            \\',
    ' \\_____  __o__/',
    '       \\/      ',
  ],
  left: [
    '     /\\        ',
    ' ___/  \\_____  ',
    '/            \\<',
    '\\__o__  _____/ ',
    '      \\/       ',
  ],
  colorClass: 'c-shark',
};

const JELLY_FRAMES = [
  [' .-. ', '(o o)', ' /|\\ ', '  |  '],
  [' .-. ', '(o o)', ' | | ', ' / \\ '],
];

const CASTLE = [
  '   |>>>        |>>>  ',
  '   |           |     ',
  ' _ |_|_ _    _ |_|_ _',
  '[________]  [________]',
  ' |  :::  |__|  :::  |',
  ' |  :::  /  \\  :::  |',
  ' |_______|  |_______|',
];

function escapeHtml(ch: string): string {
  if (ch === '&') return '&amp;';
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  return ch;
}

export function initAquarium(): void {
  const screen = document.getElementById('pg-aquarium-screen') as HTMLElement | null;
  if (!screen || screen.dataset.pgBound === '1') return;
  screen.dataset.pgBound = '1';

  const pauseBtn = document.getElementById('aq-toggle-pause') as HTMLButtonElement | null;
  const feedBtn = document.getElementById('aq-feed') as HTMLButtonElement | null;
  const speedSel = document.getElementById('aq-speed') as HTMLSelectElement | null;
  const densitySel = document.getElementById('aq-density') as HTMLSelectElement | null;
  const statusEl = document.getElementById('aq-status') as HTMLElement | null;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let cols = 76;
  let rows = 22;
  let paused = prefersReduced;
  let speed = 1;
  let density: 'calm' | 'normal' | 'busy' = 'normal';
  let time = 0;
  let lastFrame = 0;
  let rafId = 0;
  let destroyed = false;

  let entities: Entity[] = [];
  let bubbles: Bubble[] = [];
  let foods: Food[] = [];
  let kelps: Kelp[] = [];

  const jelly = { x: 18, y: 7, vx: 0.9, phase: 0 };

  const measureGrid = () => {
    const inner = Math.max(220, screen.clientWidth - 28);
    const charW = window.innerWidth < 640 ? 6.1 : 7.9;
    cols = Math.max(34, Math.min(92, Math.floor(inner / charW)));
    rows = window.innerWidth < 640 ? 18 : 23;
  };

  const fishCount = () => {
    const base = density === 'calm' ? 5 : density === 'busy' ? 12 : 8;
    return cols < 52 ? Math.max(3, base - 2) : base;
  };

  const seedWorld = () => {
    measureGrid();
    entities = [];
    const nFish = fishCount();
    for (let i = 0; i < nFish; i++) {
      const sprite = FISH_SPRITES[i % FISH_SPRITES.length];
      const dir = Math.random() < 0.5 ? 1 : -1;
      entities.push({
        sprite,
        x: Math.random() * cols,
        y: 4 + Math.random() * Math.max(4, rows - 10),
        vx: dir * (2.6 + Math.random() * 4.2),
        vy: 0,
        bobPhase: Math.random() * Math.PI * 2,
        bobAmp: 0.25 + Math.random() * 0.45,
      });
    }

    if (cols >= 50) {
      entities.push({
        sprite: SHARK_SPRITE,
        x: cols * 0.15,
        y: 5,
        vx: 3.1,
        vy: 0,
        bobPhase: 0,
        bobAmp: 0.18,
      });
    }

    bubbles = [];
    const nBubbles = Math.floor(cols / 6);
    for (let i = 0; i < nBubbles; i++) {
      bubbles.push({
        x: Math.floor(Math.random() * cols),
        y: 3 + Math.random() * (rows - 5),
        speed: 1.5 + Math.random() * 2.5,
        glyph: Math.random() < 0.4 ? 'o' : Math.random() < 0.7 ? 'O' : '.',
      });
    }

    kelps = [];
    const kelpSpots = Math.max(3, Math.floor(cols / 11));
    for (let i = 0; i < kelpSpots; i++) {
      const x = Math.floor(2 + (i * (cols - 4)) / kelpSpots + Math.random() * 3);
      kelps.push({
        x: Math.min(cols - 2, x),
        height: 4 + Math.floor(Math.random() * 6),
        phase: Math.random() * Math.PI * 2,
      });
    }

    jelly.x = cols * 0.65;
    jelly.y = Math.max(5, Math.floor(rows * 0.4));
  };

  const dropFood = (x?: number) => {
    const baseX = typeof x === 'number' ? x : 6 + Math.random() * (cols - 12);
    for (let i = 0; i < 4; i++) {
      foods.push({
        x: Math.max(1, Math.min(cols - 2, baseX + (Math.random() - 0.5) * 6)),
        y: 2.5 + Math.random() * 1.2,
        speed: 1.3 + Math.random() * 0.9,
      });
    }
    if (foods.length > 24) foods = foods.slice(-24);
  };

  const render = () => {
    const chars: string[][] = Array.from({ length: rows }, () => Array(cols).fill(' '));
    const colors: string[][] = Array.from({ length: rows }, () => Array(cols).fill(''));

    const put = (x: number, y: number, ch: string, cls: string) => {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) return;
      chars[iy][ix] = ch;
      colors[iy][ix] = cls;
    };

    const drawLines = (x: number, y: number, lines: string[], cls: string) => {
      lines.forEach((line, dy) => {
        for (let dx = 0; dx < line.length; dx++) {
          const ch = line[dx];
          if (ch !== ' ') put(x + dx, y + dy, ch, cls);
        }
      });
    };

    // Sky/water surface waves
    const waveOffset = Math.floor(time * 2.5);
    for (let x = 0; x < cols; x++) {
      const w = (x + waveOffset) % 6;
      const topChar = w === 0 || w === 3 ? '^' : '~';
      put(x, 1, topChar, 'c-water');
      if (x % 4 === waveOffset % 4) {
        put(x, 2, '-', 'c-water-deep');
      }
    }

    // Seabed sand & pebbles
    for (let x = 0; x < cols; x++) {
      const sand = x % 7 === 0 ? '.' : x % 11 === 0 ? ',' : '_';
      put(x, rows - 1, sand, 'c-sand');
    }

    // Castle on right seabed if wide enough
    if (cols >= 56) {
      drawLines(cols - CASTLE[0].length - 3, rows - CASTLE.length - 1, CASTLE, 'c-castle');
    }

    // Swaying seaweed/kelp
    for (const k of kelps) {
      for (let h = 0; h < k.height; h++) {
        const sway = Math.round(Math.sin(time * 1.4 + k.phase + h * 0.55) * 0.65);
        put(k.x + sway, rows - 2 - h, h % 2 === 0 ? '(' : ')', 'c-kelp');
      }
    }

    // Bubbles
    for (const b of bubbles) {
      put(b.x, b.y, b.glyph, 'c-bubble');
    }

    // Jellyfish
    const jFrame = JELLY_FRAMES[Math.floor(time * 1.8) % JELLY_FRAMES.length];
    drawLines(jelly.x, jelly.y, jFrame, 'c-jelly');

    // Fish & Shark
    for (const e of entities) {
      const lines = e.vx >= 0 ? e.sprite.right : e.sprite.left;
      drawLines(e.x, e.y + Math.sin(time * 2 + e.bobPhase) * e.bobAmp, lines, e.sprite.colorClass);
    }

    // Dropped food pellets
    for (const f of foods) {
      put(f.x, f.y, '*', 'c-food');
    }

    // Serialize into minimal colored spans per row
    let html = '';
    for (let y = 0; y < rows; y++) {
      let curCls = '';
      let chunk = '';
      for (let x = 0; x < cols; x++) {
        const cls = colors[y][x];
        const ch = escapeHtml(chars[y][x]);
        if (cls !== curCls) {
          if (chunk) {
            html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
          }
          curCls = cls;
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) {
        html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
      }
      if (y < rows - 1) html += '\n';
    }
    screen.innerHTML = html;

    if (statusEl) {
      statusEl.textContent = `${cols}×${rows} · ${entities.length} swimmers · ${paused ? 'paused' : `${speed}x`}`;
    }
  };

  const step = (dt: number) => {
    const s = dt * speed;
    time += s;

    // Bubbles
    for (const b of bubbles) {
      b.y -= b.speed * s;
      if (b.y < 2) {
        b.y = rows - 2;
        b.x = Math.floor(Math.random() * cols);
      }
    }

    // Food
    for (let i = foods.length - 1; i >= 0; i--) {
      foods[i].y += foods[i].speed * s;
      if (foods[i].y >= rows - 1.5) foods.splice(i, 1);
    }

    // Jellyfish
    jelly.x += jelly.vx * s;
    jelly.y += Math.sin(time * 1.1) * 0.6 * s;
    if (jelly.x > cols - 6 || jelly.x < 2) jelly.vx *= -1;
    jelly.y = Math.max(4, Math.min(rows - 8, jelly.y));

    // Entities
    for (const e of entities) {
      // Non-shark fish gently drift toward nearest food
      if (e.sprite !== SHARK_SPRITE && foods.length > 0) {
        const target = foods[0];
        const dx = target.x - e.x;
        const dy = target.y - e.y;
        if (Math.hypot(dx, dy) < 18) {
          e.vx = Math.sign(dx || e.vx) * Math.max(2.6, Math.abs(e.vx));
          e.y += Math.sign(dy) * 1.8 * s;
          if (Math.hypot(dx, dy) < 2.2) foods.shift();
        }
      }

      e.x += e.vx * s;
      const w = e.sprite.right[0].length;
      if (e.vx > 0 && e.x > cols + 2) e.x = -w - 2;
      if (e.vx < 0 && e.x < -w - 2) e.x = cols + 2;
      e.y = Math.max(3, Math.min(rows - e.sprite.right.length - 2, e.y));
    }
  };

  const loop = (now: number) => {
    if (destroyed) return;
    if (!lastFrame) lastFrame = now;
    const dt = Math.min((now - lastFrame) / 1000, 0.08);
    lastFrame = now;

    if (!paused) {
      step(dt);
      render();
    }
    rafId = requestAnimationFrame(loop);
  };

  const syncPauseBtn = () => {
    if (!pauseBtn) return;
    pauseBtn.textContent = paused ? 'Play' : 'Pause';
    pauseBtn.setAttribute('aria-pressed', String(paused));
  };

  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    syncPauseBtn();
    render();
  });

  feedBtn?.addEventListener('click', () => {
    dropFood();
    if (paused) render();
  });

  speedSel?.addEventListener('change', () => {
    const val = Number(speedSel.value);
    if (Number.isFinite(val) && val > 0) speed = val;
    render();
  });

  densitySel?.addEventListener('change', () => {
    const val = densitySel.value;
    if (val === 'calm' || val === 'normal' || val === 'busy') {
      density = val;
      seedWorld();
      render();
    }
  });

  screen.addEventListener('click', (e) => {
    const rect = screen.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    dropFood(relX * cols);
    if (paused) render();
  });

  const ro = new ResizeObserver(() => {
    const prevCols = cols;
    measureGrid();
    if (Math.abs(cols - prevCols) >= 6) {
      seedWorld();
      render();
    }
  });
  ro.observe(screen);

  const cleanup = () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    ro.disconnect();
    document.removeEventListener('astro:before-swap', cleanup);
  };
  document.addEventListener('astro:before-swap', cleanup);

  seedWorld();
  syncPauseBtn();
  render();
  rafId = requestAnimationFrame(loop);
}
