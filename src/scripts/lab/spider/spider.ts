let spiderTeardown: (() => void) | null = null;

function stopSpiderCanvas(): void {
  spiderTeardown?.();
  spiderTeardown = null;
}

export function setupSpiderCanvas(): void {
  stopSpiderCanvas();
  const canvas = document.getElementById('spider-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const controller = new AbortController();
  const { signal } = controller;
  const cv: HTMLCanvasElement = canvas;
  const ctx = cv.getContext('2d')!;
  const { sin, cos, PI, hypot, min, max } = Math;

  const wrap = cv.parentElement!;
  let W = 0;
  let H = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = wrap.getBoundingClientRect();
    W = rect.width;
    H = rect.height;
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize, { signal });
  resize();

  function rnd(x = 1, dx = 0) {
    return Math.random() * x + dx;
  }
  function lerp(a: number, b: number, t: number) {
    return a + (b - a) * t;
  }
  function noise(x: number, y: number, t = 101) {
    const w0 = sin(0.3 * x + 1.4 * t + 2.0 + 2.5 * sin(0.4 * y + -1.3 * t + 1.0));
    const w1 = sin(0.2 * y + 1.5 * t + 2.8 + 2.3 * sin(0.5 * x + -1.2 * t + 0.5));
    return w0 + w1;
  }
  function many<T>(n: number, f: (i: number) => T): T[] {
    return Array.from({ length: n }, (_, i) => f(i));
  }
  function drawCircle(x: number, y: number, r: number) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r, 0, 0, PI * 2);
    ctx.fill();
  }
  function drawLine(x0: number, y0: number, x1: number, y1: number) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    many(100, (i) => {
      i = (i + 1) / 100;
      const x = lerp(x0, x1, i);
      const y = lerp(y0, y1, i);
      const k = noise(x / 5 + x0, y / 5 + y0) * 2;
      ctx.lineTo(x + k, y + k);
    });
    ctx.stroke();
  }

  function spawn() {
    const pts = many(333, () => ({
      x: rnd(W),
      y: rnd(H),
      len: 0,
      r: 0,
    }));
    const pts2 = many(9, (i) => ({
      x: cos((i / 9) * PI * 2),
      y: sin((i / 9) * PI * 2),
    }));

    let seed = rnd(100);
    let tx = rnd(W);
    let ty = rnd(H);
    let x = rnd(W);
    let y = rnd(H);
    const kx = rnd(0.8);
    const ky = rnd(0.8);
    const walkRadius = { x: rnd(50), y: rnd(50) };
    const r = W / rnd(100, 150);

    function paintPt(pt: { x: number; y: number; len?: number; r?: number }) {
      pts2.forEach((pt2) => {
        if (!pt.len) return;
        drawLine(
          lerp(x + pt2.x * r, pt.x, pt.len * pt.len),
          lerp(y + pt2.y * r, pt.y, pt.len * pt.len),
          x + pt2.x * r,
          y + pt2.y * r,
        );
      });
      drawCircle(pt.x, pt.y, pt.r || 1);
    }

    return {
      follow(newTx: number, newTy: number) {
        tx = newTx;
        ty = newTy;
      },
      tick(t: number) {
        const selfMoveX = cos(t * kx + seed) * walkRadius.x;
        const selfMoveY = sin(t * ky + seed) * walkRadius.y;
        const fx = tx + selfMoveX;
        const fy = ty + selfMoveY;

        x += min(W / 100, (fx - x) / 10);
        y += min(W / 100, (fy - y) / 10);

        let i = 0;
        pts.forEach((pt) => {
          const dx = pt.x - x;
          const dy = pt.y - y;
          const len = hypot(dx, dy);
          let r = min(2, W / len / 5);
          const increasing = len < W / 10 && i++ < 8;
          const dir = increasing ? 0.1 : -0.1;
          if (increasing) r *= 1.5;
          pt.r = r;
          pt.len = max(0, min((pt.len || 0) + dir, 1));
          paintPt(pt);
        });
      },
    };
  }

  const spiders = many(2, spawn);

  cv.addEventListener('pointermove', (e) => {
    const rect = cv.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    spiders.forEach((s) => s.follow(px, py));
  }, { signal });

  const start = performance.now();
  let rafId = 0;
  function frame() {
    if (signal.aborted) return;
    const t = (performance.now() - start) / 1000;
    ctx.fillStyle = '#000';
    drawCircle(0, 0, W * 10);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
    spiders.forEach((s) => s.tick(t));
    rafId = requestAnimationFrame(frame);
  }
  rafId = requestAnimationFrame(frame);

  spiderTeardown = () => {
    controller.abort();
    cancelAnimationFrame(rafId);
  };
}

document.addEventListener('astro:page-load', setupSpiderCanvas);
document.addEventListener('astro:before-swap', stopSpiderCanvas);
