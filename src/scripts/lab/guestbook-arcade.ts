// Client-side controller for the Retro Pixel Arcade Guestbook (/guestbook).
// Reuses existing /api/stats (type=blog, slug=guestbook) — zero DB migrations needed.

interface RpgClass {
  id: string;
  template: string;
}

const RPG_CLASSES: Record<string, RpgClass> = {
  knight: {
    id: 'knight',
    template: '[Backend] Dropped by Dawn Studio! Favorite 2.5D lab: SQL Engine / Distributed Systems.',
  },
  mage: {
    id: 'mage',
    template: '[Frontend] Loved the VS Code + pixel arcade vibes! Saying hi from:',
  },
  ranger: {
    id: 'ranger',
    template: '[Cloud] Checked out the K8s / Kafka labs. Keep shipping!',
  },
  alchemist: {
    id: 'alchemist',
    template: '[AI] Explored the AI Agent 2.5D architecture lab — awesome stuff!',
  },
  wanderer: {
    id: 'wanderer',
    template: '[Visitor] Just passing through Dawn Studio — hello from:',
  },
};

const INK_COLORS = ['#e11d48', '#f59e0b', '#22c55e', '#38bdf8', '#a855f7', '#18181b', '#f8fafc'] as const;

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  points: Point[];
}

function playCoinChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };

    playTone(987.77, now, 0.08);
    playTone(1318.51, now + 0.08, 0.24);
    setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // Ignore audio errors if blocked by browser policy
  }
}

function initGuestbookArcade(): void {
  const root = document.getElementById('pixel-guestbook');
  if (!root || root.dataset.bound === '1') return;
  root.dataset.bound = '1';

  // 1. Live Arcade Scoreboard (reuses existing /api/stats?type=blog&slug=guestbook)
  const visitorsEl = document.getElementById('px-visitors');
  const coinsEl = document.getElementById('px-coins');
  const coinBtn = document.getElementById('px-insert-coin') as HTMLButtonElement | null;
  const coinFeedback = document.getElementById('px-coin-feedback');

  let coinsCount = 0;

  fetch('/api/stats?type=blog&slug=guestbook')
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { views?: number; loves?: number } | null) => {
      if (!data) return;
      if (visitorsEl) visitorsEl.textContent = String(Math.max(1, data.views ?? 1)).padStart(4, '0');
      coinsCount = data.loves ?? 0;
      if (coinsEl) coinsEl.textContent = String(coinsCount).padStart(4, '0');
    })
    .catch(() => {});

  if (!sessionStorage.getItem('dawn:guestbook-visited')) {
    sessionStorage.setItem('dawn:guestbook-visited', '1');
    fetch('/api/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'blog', slug: 'guestbook', views: 1 }),
    }).catch(() => {});
  }

  coinBtn?.addEventListener('click', () => {
    playCoinChime();
    coinsCount += 1;
    if (coinsEl) coinsEl.textContent = String(coinsCount).padStart(4, '0');
    if (coinFeedback) {
      coinFeedback.textContent = '+1 COIN!';
      setTimeout(() => {
        if (coinFeedback) coinFeedback.textContent = '● READY';
      }, 1400);
    }
    fetch('/api/stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'blog', slug: 'guestbook', loves: 1 }),
    }).catch(() => {});
  });

  // 2. Quick Intro Selector + Copy
  const classBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-rpg-class]'));
  const copySigBtn = document.getElementById('px-copy-sig');
  let activeClass: RpgClass = RPG_CLASSES.knight;

  const flashLabel = (el: HTMLElement | null, msg: string) => {
    if (!el) return;
    const prev = el.dataset.origLabel ?? el.textContent ?? '';
    el.dataset.origLabel = prev;
    el.textContent = msg;
    setTimeout(() => {
      el.textContent = prev;
    }, 1600);
  };

  classBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const picked = RPG_CLASSES[btn.dataset.rpgClass ?? 'knight'] ?? RPG_CLASSES.knight;
      activeClass = picked;
      classBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rpgClass === picked.id)));
    });
  });

  copySigBtn?.addEventListener('click', () => {
    navigator.clipboard?.writeText(activeClass.template).catch(() => {});
    flashLabel(copySigBtn, 'COPIED!');
  });

  // 3. Pixel Signature Pad (quantized 8-bit brush + Bresenham interpolation + PNG export)
  const canvas = document.getElementById('px-sig-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d');
  const swatchBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-px-color]'));
  const undoBtn = document.getElementById('px-sig-undo');
  const clearBtn = document.getElementById('px-sig-clear');
  const copyImgBtn = document.getElementById('px-sig-copy');
  const downloadBtn = document.getElementById('px-sig-download');

  if (!canvas || !ctx) return;

  // Low-res internal pixel grid scaled cleanly with image-rendering: pixelated
  const GRID_W = 148;
  const GRID_H = 48;
  canvas.width = GRID_W;
  canvas.height = GRID_H;
  ctx.imageSmoothingEnabled = false;

  let activeColor: string = INK_COLORS[0];
  let strokes: Stroke[] = [];
  let currentStroke: Stroke | null = null;

  const drawPixel = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 2, 2);
  };

  const drawSegment = (a: Point, b: Point, color: string) => {
    let x0 = a.x;
    let y0 = a.y;
    const x1 = b.x;
    const y1 = b.y;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      drawPixel(x0, y0, color);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
  };

  const redrawAll = () => {
    ctx.clearRect(0, 0, GRID_W, GRID_H);
    for (const stroke of strokes) {
      if (stroke.points.length === 1) {
        drawPixel(stroke.points[0].x, stroke.points[0].y, stroke.color);
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          drawSegment(stroke.points[i - 1], stroke.points[i], stroke.color);
        }
      }
    }
  };

  const toGridPoint = (e: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(GRID_W - 2, Math.floor(((e.clientX - rect.left) / rect.width) * GRID_W)));
    const y = Math.max(0, Math.min(GRID_H - 2, Math.floor(((e.clientY - rect.top) / rect.height) * GRID_H)));
    return { x, y };
  };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const pt = toGridPoint(e);
    currentStroke = { color: activeColor, points: [pt] };
    strokes.push(currentStroke);
    drawPixel(pt.x, pt.y, activeColor);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!currentStroke) return;
    const pt = toGridPoint(e);
    const prev = currentStroke.points[currentStroke.points.length - 1];
    if (prev && prev.x === pt.x && prev.y === pt.y) return;
    currentStroke.points.push(pt);
    drawSegment(prev, pt, currentStroke.color);
  });

  const endStroke = () => {
    currentStroke = null;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  swatchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.pxColor ?? 0);
      activeColor = INK_COLORS[idx] ?? INK_COLORS[0];
      swatchBtns.forEach((s) => s.setAttribute('aria-pressed', String(s === btn)));
      if (strokes.length > 0) {
        for (const s of strokes) s.color = activeColor;
        redrawAll();
      }
    });
  });

  undoBtn?.addEventListener('click', () => {
    if (strokes.length === 0) return;
    strokes.pop();
    redrawAll();
  });

  clearBtn?.addEventListener('click', () => {
    strokes = [];
    redrawAll();
  });

  // Render crisp 3x upscaled PNG so pasted signature looks sharp in Giscus
  const exportCrispBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      const scale = 3;
      const out = document.createElement('canvas');
      out.width = GRID_W * scale;
      out.height = GRID_H * scale;
      const octx = out.getContext('2d');
      if (!octx) return resolve(null);
      octx.imageSmoothingEnabled = false;
      octx.drawImage(canvas, 0, 0, out.width, out.height);
      out.toBlob((blob) => resolve(blob), 'image/png');
    });

  const triggerDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pixel-signature.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  copyImgBtn?.addEventListener('click', async () => {
    if (strokes.length === 0) {
      flashLabel(copyImgBtn, 'SIGN FIRST!');
      return;
    }
    const blob = await exportCrispBlob();
    if (!blob) return;
    try {
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        flashLabel(copyImgBtn, 'COPIED! CTRL+V BELOW');
        return;
      }
    } catch {
      // Fallback to download if clipboard image write is denied
    }
    triggerDownload(blob);
    flashLabel(copyImgBtn, 'SAVED PNG!');
  });

  downloadBtn?.addEventListener('click', async () => {
    if (strokes.length === 0) {
      flashLabel(downloadBtn, 'SIGN FIRST!');
      return;
    }
    const blob = await exportCrispBlob();
    if (!blob) return;
    triggerDownload(blob);
    flashLabel(downloadBtn, 'SAVED!');
  });
}

initGuestbookArcade();
document.addEventListener('astro:page-load', initGuestbookArcade);
