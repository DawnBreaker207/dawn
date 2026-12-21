// ASCII Pipes screensaver (inspired by Linux pipes.sh)
// Pure monospace box-drawing renderer adapting cleanly to light / dark / matrix themes.

type PipeStyle = 'heavy' | 'light' | 'double' | 'ascii';

// Dir: 0=up, 1=right, 2=down, 3=left
const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

const GLYPH_SETS: Record<PipeStyle, Record<string, string>> = {
  heavy: {
    '00': '┃', '22': '┃', '11': '━', '33': '━',
    '01': '┏', '32': '┏',
    '03': '┓', '12': '┓',
    '21': '┗', '30': '┗',
    '23': '┛', '10': '┛',
  },
  light: {
    '00': '│', '22': '│', '11': '─', '33': '─',
    '01': '┌', '32': '┌',
    '03': '┐', '12': '┐',
    '21': '└', '30': '└',
    '23': '┘', '10': '┘',
  },
  double: {
    '00': '║', '22': '║', '11': '═', '33': '═',
    '01': '╔', '32': '╔',
    '03': '╗', '12': '╗',
    '21': '╚', '30': '╚',
    '23': '╝', '10': '╝',
  },
  ascii: {
    '00': '|', '22': '|', '11': '-', '33': '-',
    '01': '+', '32': '+',
    '03': '+', '12': '+',
    '21': '+', '30': '+',
    '23': '+', '10': '+',
  },
};

const PIPE_COLORS = ['c-fish-a', 'c-fish-b', 'c-fish-c', 'c-fish-d', 'c-water', 'c-kelp'];

interface Pipe {
  x: number;
  y: number;
  dir: number;
  cls: string;
}

function escapeHtml(ch: string): string {
  if (ch === '&') return '&amp;';
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  return ch;
}

export function initPipes(): void {
  const screen = document.getElementById('pg-pipes-screen') as HTMLElement | null;
  if (!screen || screen.dataset.pgBound === '1') return;
  screen.dataset.pgBound = '1';

  const pauseBtn = document.getElementById('pp-toggle-pause') as HTMLButtonElement | null;
  const resetBtn = document.getElementById('pp-reset') as HTMLButtonElement | null;
  const styleSel = document.getElementById('pp-style') as HTMLSelectElement | null;
  const speedSel = document.getElementById('pp-speed') as HTMLSelectElement | null;
  const statusEl = document.getElementById('pp-status') as HTMLElement | null;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let cols = 72;
  let rows = 22;
  let paused = prefersReduced;
  let style: PipeStyle = 'heavy';
  let stepsPerSec = 18;
  let timer = 0;
  let totalSteps = 0;

  let chars: string[][] = [];
  let colors: string[][] = [];
  let pipes: Pipe[] = [];

  const measureGrid = () => {
    const inner = Math.max(220, screen.clientWidth - 28);
    const charW = window.innerWidth < 640 ? 6.2 : 7.9;
    cols = Math.max(36, Math.min(92, Math.floor(inner / charW)));
    rows = window.innerWidth < 640 ? 18 : 23;
  };

  const spawnPipe = (): Pipe => ({
    x: Math.floor(Math.random() * cols),
    y: Math.floor(Math.random() * rows),
    dir: Math.floor(Math.random() * 4),
    cls: PIPE_COLORS[Math.floor(Math.random() * PIPE_COLORS.length)],
  });

  const clearBoard = () => {
    measureGrid();
    chars = Array.from({ length: rows }, () => Array(cols).fill(' '));
    colors = Array.from({ length: rows }, () => Array(cols).fill(''));
    pipes = Array.from({ length: cols < 50 ? 2 : 3 }, () => spawnPipe());
    totalSteps = 0;
  };

  const render = () => {
    let html = '';
    for (let y = 0; y < rows; y++) {
      let curCls = '';
      let chunk = '';
      for (let x = 0; x < cols; x++) {
        const cls = colors[y][x];
        const ch = escapeHtml(chars[y][x]);
        if (cls !== curCls) {
          if (chunk) html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
          curCls = cls;
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) html += curCls ? `<span class="${curCls}">${chunk}</span>` : chunk;
      if (y < rows - 1) html += '\n';
    }
    screen.innerHTML = html;
    if (statusEl) {
      statusEl.textContent = `${cols}×${rows} · ${pipes.length} pipes · ${paused ? 'paused' : `${stepsPerSec} steps/s`}`;
    }
  };

  const tick = () => {
    const glyphs = GLYPH_SETS[style];
    if (totalSteps > cols * rows * 1.4) {
      clearBoard();
    }

    for (const p of pipes) {
      let nextDir = p.dir;
      if (Math.random() < 0.24) {
        const turn = Math.random() < 0.5 ? 1 : 3;
        nextDir = (p.dir + turn) % 4;
      }

      const key = `${p.dir}${nextDir}`;
      chars[p.y][p.x] = glyphs[key] ?? glyphs['11'];
      colors[p.y][p.x] = p.cls;

      p.dir = nextDir;
      p.x = (p.x + DX[p.dir] + cols) % cols;
      p.y = (p.y + DY[p.dir] + rows) % rows;
      totalSteps++;
    }
    render();
  };

  const restartLoop = () => {
    window.clearInterval(timer);
    if (paused) return;
    timer = window.setInterval(tick, Math.max(25, Math.floor(1000 / stepsPerSec)));
  };

  const syncPauseBtn = () => {
    if (!pauseBtn) return;
    pauseBtn.textContent = paused ? 'Play' : 'Pause';
    pauseBtn.setAttribute('aria-pressed', String(paused));
  };

  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    syncPauseBtn();
    restartLoop();
    render();
  });

  resetBtn?.addEventListener('click', () => {
    clearBoard();
    for (let i = 0; i < 40; i++) tick();
  });

  styleSel?.addEventListener('change', () => {
    const val = styleSel.value;
    if (val === 'heavy' || val === 'light' || val === 'double' || val === 'ascii') {
      style = val;
      clearBoard();
      for (let i = 0; i < 45; i++) tick();
    }
  });

  speedSel?.addEventListener('change', () => {
    const val = Number(speedSel.value);
    if (Number.isFinite(val) && val > 0) {
      stepsPerSec = val;
      restartLoop();
      render();
    }
  });

  const ro = new ResizeObserver(() => {
    const prevCols = cols;
    measureGrid();
    if (Math.abs(cols - prevCols) >= 6) {
      clearBoard();
      for (let i = 0; i < 45; i++) tick();
    }
  });
  ro.observe(screen);

  const cleanup = () => {
    window.clearInterval(timer);
    ro.disconnect();
    document.removeEventListener('astro:before-swap', cleanup);
  };
  document.addEventListener('astro:before-swap', cleanup);

  clearBoard();
  // Seed initial screen so it immediately looks alive (even under prefers-reduced-motion)
  for (let i = 0; i < 55; i++) tick();
  syncPauseBtn();
  restartLoop();
}
