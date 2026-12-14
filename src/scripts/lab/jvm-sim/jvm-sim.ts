// Live 2D Java JVM Profiler (VisualVM / JFR style).
// Visualizes Platform vs Virtual Threads (Loom), synchronized Carrier Pinning,
// Eden / Survivor / Old Gen heap region allocation, Minor/Full GC sweeps, and live sawtooth telemetry.

export {};

type ThreadModel = 'platform' | 'virtual';
type GcKind = 'parallel' | 'g1' | 'zgc';

interface ThreadLane {
  state: 'idle' | 'cpu' | 'io' | 'pinned';
  phase: number;
}

interface TimelinePoint {
  heapPct: number;
  oldPct: number;
  gcSpike: number; // 0 = none, 1 = minor, 2 = full STW
}

interface ActiveTask {
  remaining: number;
  total: number;
  lane: number; // 0..19 for platform, 0..7 for pinned carrier, -1 for parked vThread
}

const PLATFORM_POOL_SIZE = 20;
const CARRIER_COUNT = 8;
const HISTORY_LEN = 90;

class JvmProfilerModel {
  threadModel: ThreadModel = 'virtual';
  gc: GcKind = 'zgc';
  heapMb = 1024;
  baseRps = 80;
  ioMs = 260;

  autoTraffic = false;
  leak = false;
  pinning = false;

  time = 0;
  edenPct = 12;
  survivorPct = 10;
  oldGenMb = 220;
  leakedMb = 0;
  minorGcFlash = 0;
  fullGcFlash = 0;
  restartFlash = 0;
  autoGcCooldown = 0;
  oomRestartTimer = 0;
  gcCount = 0;
  sampleClock = 0;
  autoAcc = 0;

  // Real discrete in-flight requests & wait queue
  activeTasks: ActiveTask[] = [];
  waitQueue = 0;
  totalCompleted = 0;
  batchCount = 0;
  completedRecent = 0;
  completedClock = 0;
  measuredTput = 0;

  lanes: ThreadLane[] = Array.from({ length: PLATFORM_POOL_SIZE }, (_, i) => ({
    state: 'idle',
    phase: (i * 0.37) % 1,
  }));
  history: TimelinePoint[] = Array.from({ length: HISTORY_LEN }, () => ({
    heapPct: 22,
    oldPct: 21,
    gcSpike: 0,
  }));

  banner = 'Ready — click "Burst +50 Reqs", "Alloc +128M", or "Leak +128M" on the right to see JVM react.';

  private maxConcurrency(): number {
    if (this.threadModel === 'platform') return PLATFORM_POOL_SIZE;
    if (this.pinning) return CARRIER_COUNT;
    return 2000;
  }

  /** Fires `count` discrete HTTP requests into the JVM right now. */
  sendRequests(count: number): void {
    const oom = this.oldGenMb / this.heapMb >= 0.98;
    if (oom) {
      this.banner = '💥 OutOfMemoryError! Waiting for automatic JVM restart...';
      return;
    }
    this.waitQueue += count;
    this.batchCount += count;
    // Each request allocates a small DTO in Eden
    this.allocateEden(Math.min(45, count * 1.1));
    this.dispatchFromQueue();

    const active = this.activeTasks.length;
    if (this.ioMs === 0) {
      this.banner = `Sent ${count} req${count > 1 ? 's' : ''} → instant in-memory return (0ms DB I/O), no blocking!`;
    } else if (this.threadModel === 'platform') {
      this.banner =
        this.waitQueue > 0
          ? `Sent ${count} reqs → ${active}/${PLATFORM_POOL_SIZE} OS threads blocked on I/O, ${this.waitQueue} queued!`
          : `Sent ${count} req${count > 1 ? 's' : ''} → running on ${active} OS thread${active > 1 ? 's' : ''} (${this.ioMs}ms DB I/O).`;
    } else if (this.pinning) {
      this.banner = `Sent ${count} reqs → ${active}/${CARRIER_COUNT} OS Carriers PINNED on synchronized, ${this.waitQueue} queued!`;
    } else {
      this.banner = `Sent ${count} req${count > 1 ? 's' : ''} → ${active} vThreads parked in Heap, 0 OS threads blocked!`;
    }
  }

  allocateEden(pctDelta: number): void {
    this.edenPct += pctDelta;
    if (this.edenPct >= 100) {
      this.edenPct = 6;
      this.survivorPct = Math.min(85, this.survivorPct + 20);
      this.minorGcFlash = 1;
      this.gcCount++;
      this.banner = `Eden hit 100% → Minor GC swept short-lived objects (${this.gc.toUpperCase()}).`;
    }
  }

  leakMemory(mb: number): void {
    this.leak = true;
    this.leakedMb = Math.min(this.heapMb * 0.78, this.leakedMb + mb);
    this.oldGenMb = Math.min(this.heapMb, this.heapMb * 0.22 + this.leakedMb);
    const pct = Math.round((this.oldGenMb / this.heapMb) * 100);
    this.banner =
      pct >= 98
        ? 'OutOfMemoryError: Java heap space! STATIC_CACHE filled 100% of Old Gen.'
        : `Leaked +${mb} MB into STATIC_CACHE → Old Gen now ${pct}% (survives GC!).`;
  }

  restartJvm(): void {
    this.leak = false;
    this.leakedMb = 0;
    this.oldGenMb = Math.round(this.heapMb * 0.2);
    this.edenPct = 6;
    this.survivorPct = 8;
    this.activeTasks = [];
    this.waitQueue = 0;
    this.batchCount = 0;
    this.oomRestartTimer = 0;
    this.autoGcCooldown = 0;
    this.restartFlash = 1.8;
    this.banner = '🔄 JVM auto-restarted after OOMKilled — Heap reset to 20% baseline.';
  }

  resetIdle(): void {
    this.threadModel = 'virtual';
    this.gc = 'zgc';
    this.heapMb = 1024;
    this.baseRps = 80;
    this.ioMs = 260;
    this.leak = false;
    this.pinning = false;
    this.autoTraffic = false;
    this.leakedMb = 0;
    this.oldGenMb = Math.round(this.heapMb * 0.2);
    this.edenPct = 12;
    this.survivorPct = 10;
    this.activeTasks = [];
    this.waitQueue = 0;
    this.batchCount = 0;
    this.totalCompleted = 0;
    this.gcCount = 0;
    this.oomRestartTimer = 0;
    this.autoGcCooldown = 0;
    this.restartFlash = 0;
    this.banner = 'Reset to clean IDLE state — click any Trigger Input on the right to start.';
  }

  private dispatchFromQueue(): void {
    const cap = this.maxConcurrency();
    const usedLanes = new Set(this.activeTasks.map((t) => t.lane).filter((l) => l >= 0));
    // Visual duration slightly slowed (~3.5x) so human eyes see blocking I/O; 0ms returns almost immediately
    const dur = this.ioMs === 0 ? 0.18 : Math.max(0.45, (this.ioMs / 1000) * 3.5);

    while (this.waitQueue > 0 && this.activeTasks.length < cap) {
      this.waitQueue--;
      let lane = -1;
      if (this.threadModel === 'platform' || this.pinning) {
        const limit = this.threadModel === 'platform' ? PLATFORM_POOL_SIZE : CARRIER_COUNT;
        for (let i = 0; i < limit; i++) {
          if (!usedLanes.has(i)) {
            lane = i;
            usedLanes.add(i);
            break;
          }
        }
      }
      this.activeTasks.push({ remaining: dur, total: dur, lane });
    }
  }

  applyPreset(id: string): void {
    this.leak = false;
    this.pinning = false;
    this.autoTraffic = false;
    this.leakedMb = 0;
    this.activeTasks = [];
    this.waitQueue = 0;
    this.oomRestartTimer = 0;
    this.autoGcCooldown = 0;
    this.restartFlash = 0;
    if (id === 'loom') {
      this.threadModel = 'virtual';
      this.gc = 'zgc';
      this.heapMb = 1024;
      this.baseRps = 80;
      this.ioMs = 260;
      this.oldGenMb = 220;
      this.sendRequests(50);
    } else if (id === 'starve') {
      this.threadModel = 'platform';
      this.gc = 'g1';
      this.heapMb = 1024;
      this.baseRps = 120;
      this.ioMs = 300;
      this.oldGenMb = 260;
      this.sendRequests(50);
    } else if (id === 'pinning') {
      this.threadModel = 'virtual';
      this.gc = 'zgc';
      this.heapMb = 1024;
      this.baseRps = 120;
      this.ioMs = 300;
      this.pinning = true;
      this.oldGenMb = 240;
      this.sendRequests(50);
    } else if (id === 'leak') {
      this.threadModel = 'virtual';
      this.gc = 'parallel';
      this.heapMb = 512;
      this.baseRps = 100;
      this.ioMs = 160;
      this.oldGenMb = 112;
      this.leakMemory(256);
    }
  }

  clearLeakAndGc(): void {
    this.leak = false;
    this.leakedMb = 0;
    this.oldGenMb = Math.round(this.heapMb * 0.2);
    this.edenPct = 6;
    this.survivorPct = 8;
    this.fullGcFlash = 1;
    this.gcCount++;
    this.banner = 'Cleared STATIC_CACHE & ran Full GC — Old Gen reclaimed to 20%.';
  }

  snapshot() {
    const incomingRps = this.autoTraffic ? this.baseRps : 0;
    const maxConcurrency = this.maxConcurrency();
    const oldGenPct = Math.min(100, Math.round((this.oldGenMb / this.heapMb) * 100));
    const oom = oldGenPct >= 98;

    const gcBase = this.gc === 'zgc' ? 0.5 : this.gc === 'g1' ? 35 : 220;
    const gcPressureMult = oldGenPct > 85 ? 2.4 : oldGenPct > 70 ? 1.5 : 1;
    const gcPauseMs = Math.round(gcBase * gcPressureMult * 10) / 10;

    const activeThreads = this.activeTasks.length;
    const queuedReqs = this.waitQueue;
    const threadUtil =
      this.threadModel === 'virtual' && !this.pinning
        ? Math.min(0.65, activeThreads / 200)
        : Math.min(1.3, (activeThreads + queuedReqs) / maxConcurrency);

    const queueDelayMs =
      oom ? 9999 : queuedReqs > 0 ? Math.round((queuedReqs / Math.max(1, maxConcurrency)) * this.ioMs) : 0;
    const p99Ms = oom ? 0 : activeThreads === 0 && !this.autoTraffic ? 0 : Math.round(this.ioMs + gcPauseMs + queueDelayMs + 8);

    let status: 'HEALTHY' | 'STARVED' | 'PINNED' | 'GC PRESSURE' | 'OOM' = 'HEALTHY';
    if (oom) status = 'OOM';
    else if (this.threadModel === 'virtual' && this.pinning && queuedReqs > 0) status = 'PINNED';
    else if (this.threadModel === 'platform' && queuedReqs > 0) status = 'STARVED';
    else if (oldGenPct >= 80) status = 'GC PRESSURE';

    return {
      incomingRps,
      maxConcurrency,
      throughputRps: this.measuredTput,
      activeThreads,
      queuedReqs,
      threadUtil,
      oldGenPct,
      oom,
      gcPauseMs,
      p99Ms,
      status,
    };
  }

  step(dt: number): void {
    this.time += dt;
    this.minorGcFlash = Math.max(0, this.minorGcFlash - dt * 1.1);
    this.fullGcFlash = Math.max(0, this.fullGcFlash - dt * 0.9);
    this.restartFlash = Math.max(0, this.restartFlash - dt * 0.8);

    const oldGenPct = Math.min(100, Math.round((this.oldGenMb / this.heapMb) * 100));
    const oom = oldGenPct >= 98;
    let gcEvent = 0;
    const prevMinor = this.minorGcFlash;

    // Automatic Major GC when Old Gen crosses 80% threshold (IHOP)
    if (oldGenPct >= 80 && !oom) {
      this.autoGcCooldown -= dt;
      if (this.autoGcCooldown <= 0) {
        this.autoGcCooldown = 2.4;
        this.edenPct = 6;
        this.survivorPct = 8;
        this.fullGcFlash = 1;
        this.gcCount++;
        gcEvent = 1;
        this.banner =
          this.leakedMb > 0
            ? `Auto Major GC (${this.snapshot().gcPauseMs}ms STW) — ${Math.round(this.leakedMb)} MB still pinned in STATIC_CACHE!`
            : `Auto Major GC (${this.snapshot().gcPauseMs}ms STW) — Old Gen reclaimed.`;
      }
    } else if (!oom) {
      this.autoGcCooldown = 0;
    }

    // Automatic OOMKilled JVM restart after 3s countdown
    if (oom) {
      if (this.oomRestartTimer <= 0) this.oomRestartTimer = 3.0;
      this.oomRestartTimer -= dt;
      if (this.oomRestartTimer <= 0) {
        this.restartJvm();
        gcEvent = 1;
      } else {
        const secs = Math.ceil(this.oomRestartTimer);
        this.banner = `💥 OutOfMemoryError: Java heap space — auto-restarting JVM in ${secs}s...`;
      }
    } else {
      this.oomRestartTimer = 0;
    }

    // Optional continuous traffic generator
    if (this.autoTraffic && !oom) {
      this.autoAcc += this.baseRps * dt;
      const toSend = Math.floor(this.autoAcc);
      if (toSend > 0) {
        this.autoAcc -= toSend;
        this.waitQueue = Math.min(200, this.waitQueue + toSend);
        this.allocateEden(toSend * 0.45);
        if (this.leak) {
          this.leakedMb = Math.min(this.heapMb * 0.78, this.leakedMb + toSend * 0.2);
          this.oldGenMb = Math.min(this.heapMb, this.heapMb * 0.2 + this.leakedMb);
        }
      }
    }

    if (this.minorGcFlash > prevMinor) gcEvent = 1;

    // Advance active tasks
    const hadWork = this.activeTasks.length > 0 || this.waitQueue > 0;
    this.dispatchFromQueue();
    for (let i = this.activeTasks.length - 1; i >= 0; i--) {
      const task = this.activeTasks[i];
      task.remaining -= dt;
      if (task.remaining <= 0) {
        this.activeTasks.splice(i, 1);
        this.completedRecent++;
        this.totalCompleted++;
      }
    }
    this.dispatchFromQueue();

    if (hadWork && this.activeTasks.length === 0 && this.waitQueue === 0 && !this.autoTraffic) {
      const n = this.batchCount || 1;
      this.batchCount = 0;
      this.banner = `✓ Done! Returned 200 OK for ${n} req${n > 1 ? 's' : ''} (total ${this.totalCompleted}) — threads IDLE; dead DTOs wait in Eden until Minor GC.`;
    }

    // Update measured throughput every 0.5s
    this.completedClock += dt;
    if (this.completedClock >= 0.5) {
      this.measuredTput = Math.round(this.completedRecent / this.completedClock);
      this.completedRecent = 0;
      this.completedClock = 0;
    }

    this.survivorPct = Math.max(8, this.survivorPct - dt * 5);

    // Sync thread lane visualization strictly to real activeTasks!
    for (let i = 0; i < PLATFORM_POOL_SIZE; i++) {
      this.lanes[i].state = 'idle';
      this.lanes[i].phase = (this.lanes[i].phase + dt * 1.6) % 1;
    }

    if (this.threadModel === 'platform') {
      for (const task of this.activeTasks) {
        if (task.lane >= 0 && task.lane < PLATFORM_POOL_SIZE) {
          const progress = 1 - task.remaining / task.total;
          this.lanes[task.lane].state = progress < 0.14 || progress > 0.9 ? 'cpu' : 'io';
          this.lanes[task.lane].phase = progress;
        }
      }
    } else if (this.pinning) {
      for (const task of this.activeTasks) {
        if (task.lane >= 0 && task.lane < CARRIER_COUNT) {
          this.lanes[task.lane].state = 'pinned';
        }
      }
    } else {
      // Unpinned Loom: carriers only flash briefly during mount/unmount when tasks exist
      const busyCarriers = Math.min(CARRIER_COUNT, Math.ceil(this.activeTasks.length / 12));
      for (let i = 0; i < busyCarriers; i++) {
        this.lanes[i].state = this.lanes[i].phase < 0.45 ? 'cpu' : 'idle';
      }
    }

    // Record timeline point every 0.2s
    this.sampleClock += dt;
    if (this.sampleClock >= 0.2 || gcEvent > 0) {
      this.sampleClock = 0;
      const oldPct = Math.min(100, Math.round((this.oldGenMb / this.heapMb) * 100));
      const totalHeapPct = Math.min(100, Math.round(oldPct * 0.72 + this.edenPct * 0.28));
      this.history.push({ heapPct: totalHeapPct, oldPct, gcSpike: gcEvent });
      if (this.history.length > HISTORY_LEN) this.history.shift();
    }
  }
}

let teardown: (() => void) | null = null;

function stopLab(): void {
  teardown?.();
  teardown = null;
}

function initJvmLab(): void {
  stopLab();
  const root = document.getElementById('js-root');
  const canvas = document.getElementById('js-canvas') as HTMLCanvasElement | null;
  if (!root || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const model = new JvmProfilerModel();
  const controller = new AbortController();
  const { signal } = controller;

  let raf = 0;
  let last = performance.now();
  let hudClock = 0;
  let paused = false;
  let speedMult = 1;

  let cssW = 780;
  let cssH = 470;
  let dpr = 1;
  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    cssW = Math.round(rect.width);
    cssH = Math.round(rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  const $ = (id: string): HTMLElement | null => document.getElementById(id);
  const pauseBtn = $('js-pause');
  const speedBtn = $('js-speed');
  const rpsSlider = $('js-rps-slider') as HTMLInputElement | null;
  const ioSlider = $('js-io-slider') as HTMLInputElement | null;

  const presetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-js-preset]'));
  const threadBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-js-threads]'));
  const gcBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-js-gc]'));
  const heapBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-js-heap]'));
  const chaosBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-js-chaos]'));

  const colors = {
    fg: '#09090b',
    dim: '#71717a',
    faint: '#a1a1aa',
    border: '#e4e4e7',
    panel: '#ffffff',
    bg: '#f4f4f5',
    subtle: '#e4e4e7',
    accent: '#e11d48',
    dark: false,
  };
  let themeKey = '';
  const refreshColors = (): void => {
    const key = `${document.documentElement.className}|${document.documentElement.dataset.theme ?? ''}`;
    if (key === themeKey) return;
    themeKey = key;
    const cs = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string): string => cs.getPropertyValue(name).trim() || fallback;
    colors.fg = read('--fg', colors.fg);
    colors.dim = read('--fg-dim', colors.dim);
    colors.faint = read('--fg-faint', colors.faint);
    colors.border = read('--border', colors.border);
    colors.panel = read('--bg-alt', colors.panel);
    colors.bg = read('--bg', colors.bg);
    colors.subtle = read('--bg-subtle', colors.subtle);
    colors.accent = read('--accent', colors.accent);
    colors.dark = document.documentElement.classList.contains('dark');
  };

  const MONO = 'JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const drawPanelBox = (x: number, y: number, w: number, h: number, title: string, rightText: string, rightColor?: string): void => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1, 8);
    ctx.fillStyle = colors.bg;
    ctx.fill();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const compact = w < 460;
    ctx.font = `700 ${compact ? 9 : 10.5}px ${MONO}`;
    ctx.fillStyle = colors.dim;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const shortTitle = compact ? title.split('(')[0].replace('THREAD & CONCURRENCY PROFILER', 'THREADS').replace('JVM HEAP REGION MAP', 'HEAP MAP').replace('LIVE HEAP SAWTOOTH & GC EVENTS', 'HEAP SAWTOOTH').trim() : title;
    const rightW = ctx.measureText(rightText).width;
    const maxTitleW = Math.max(60, w - 32 - rightW);
    ctx.fillText(shortTitle, Math.round(x + 12), Math.round(y + 9), maxTitleW);

    ctx.textAlign = 'right';
    ctx.fillStyle = rightColor ?? colors.fg;
    ctx.fillText(rightText, Math.round(x + w - 12), Math.round(y + 9), Math.max(80, w - 32 - Math.min(maxTitleW, ctx.measureText(shortTitle).width)));
    ctx.restore();
  };

  const drawThreadsPanel = (snap: ReturnType<JvmProfilerModel['snapshot']>, y: number, h: number): void => {
    const x = 12;
    const w = cssW - 24;

    const isLoom = model.threadModel === 'virtual';
    const rightLabel = isLoom
      ? model.pinning
        ? `PINNED · ${CARRIER_COUNT}/${CARRIER_COUNT} CARRIERS STUCK`
        : `${CARRIER_COUNT} OS CARRIERS · ${snap.activeThreads} PARKED VTHREADS`
      : `${snap.activeThreads}/${PLATFORM_POOL_SIZE} OS THREADS · QUEUE ${snap.queuedReqs}`;
    const rightColor =
      snap.status === 'STARVED' || snap.status === 'PINNED' ? colors.accent : isLoom ? '#10b981' : colors.fg;

    drawPanelBox(x, y, w, h, '01 · THREAD & CONCURRENCY PROFILER', rightLabel, rightColor);

    if (!isLoom) {
      const compact = w < 460;
      const queueW = compact ? 76 : 114;
      const lanesAreaW = w - queueW - (compact ? 26 : 34);
      const colGap = compact ? 8 : 14;
      const colW = Math.floor((lanesAreaW - colGap) / 2);
      const startY = Math.round(y + 30);
      const rowH = Math.floor((h - 38) / 10);

      for (let i = 0; i < PLATFORM_POOL_SIZE; i++) {
        const col = i < 10 ? 0 : 1;
        const row = i % 10;
        const lx = Math.round(x + (compact ? 8 : 12) + col * (colW + colGap));
        const ly = Math.round(startY + row * rowH);
        const lane = model.lanes[i];

        ctx.font = `600 ${compact ? 9 : 10}px ${MONO}`;
        ctx.fillStyle = colors.dim;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`T${String(i + 1).padStart(2, '0')}`, lx, ly + 5);

        const labelOffset = compact ? 22 : 28;
        const statusReserve = compact ? 24 : 62;
        const barX = lx + labelOffset;
        const barW = Math.max(16, colW - labelOffset - statusReserve);
        ctx.beginPath();
        ctx.roundRect(barX, ly, barW, 10, 3);
        ctx.fillStyle = colors.subtle;
        ctx.fill();

        if (lane.state !== 'idle') {
          const colFill = lane.state === 'cpu' ? '#10b981' : '#f59e0b';
          const fillW = Math.round(lane.state === 'io' ? barW : barW * (0.35 + lane.phase * 0.6));
          ctx.beginPath();
          ctx.roundRect(barX, ly, fillW, 10, 3);
          ctx.fillStyle = colFill;
          ctx.fill();
        }

        ctx.font = `700 ${compact ? 8.5 : 9.5}px ${MONO}`;
        ctx.fillStyle = lane.state === 'cpu' ? '#10b981' : lane.state === 'io' ? '#f59e0b' : colors.faint;
        const statusLabel = compact
          ? lane.state === 'cpu'
            ? 'RUN'
            : lane.state === 'io'
              ? 'IO'
              : '—'
          : lane.state === 'cpu'
            ? 'RUN'
            : lane.state === 'io'
              ? 'I/O WAIT'
              : 'IDLE';
        ctx.fillText(statusLabel, barX + barW + (compact ? 4 : 6), ly + 5);
      }

      const qx = Math.round(x + w - queueW - (compact ? 8 : 12));
      const qy = Math.round(y + 30);
      const qh = Math.round(h - 42);
      ctx.beginPath();
      ctx.roundRect(qx + 0.5, qy + 0.5, queueW - 1, qh - 1, 6);
      ctx.fillStyle = colors.panel;
      ctx.fill();
      ctx.strokeStyle = snap.queuedReqs > 0 ? colors.accent : colors.border;
      ctx.stroke();

      ctx.font = `700 ${compact ? 8.5 : 10}px ${MONO}`;
      ctx.fillStyle = snap.queuedReqs > 0 ? colors.accent : colors.dim;
      ctx.textAlign = 'center';
      ctx.fillText(compact ? 'QUEUE' : 'WAIT QUEUE', Math.round(qx + queueW / 2), qy + 14);

      const qFill = Math.min(1, snap.queuedReqs / 35);
      const meterH = Math.max(40, qh - 52);
      const meterY = qy + 26;
      const meterW = compact ? 34 : 44;
      const meterX = Math.round(qx + (queueW - meterW) / 2);
      ctx.beginPath();
      ctx.roundRect(meterX, meterY, meterW, meterH, 4);
      ctx.fillStyle = colors.subtle;
      ctx.fill();
      if (qFill > 0) {
        const fh = Math.round(Math.max(6, meterH * qFill));
        ctx.beginPath();
        ctx.roundRect(meterX, meterY + meterH - fh, meterW, fh, 4);
        ctx.fillStyle = colors.accent;
        ctx.fill();
      }
      ctx.font = `800 ${compact ? 10.5 : 11.5}px ${MONO}`;
      ctx.fillStyle = snap.queuedReqs > 0 ? colors.accent : colors.fg;
      ctx.fillText(`${snap.queuedReqs} req`, Math.round(qx + queueW / 2), qy + qh - 12);
    } else {
      const compact = w < 460;
      const leftW = Math.round(w * (compact ? 0.42 : 0.45));
      const startY = Math.round(y + 32);
      const rowH = Math.floor((h - 40) / CARRIER_COUNT);

      for (let i = 0; i < CARRIER_COUNT; i++) {
        const ly = Math.round(startY + i * rowH);
        const lane = model.lanes[i];
        ctx.font = `600 ${compact ? 9.5 : 10.5}px ${MONO}`;
        ctx.fillStyle = colors.fg;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(compact ? `C-${i}` : `Carrier-${i}`, Math.round(x + 12), ly + 6);

        const barX = Math.round(x + (compact ? 38 : 84));
        const barW = Math.max(compact ? 34 : 60, leftW - (compact ? 74 : 152));
        ctx.beginPath();
        ctx.roundRect(barX, ly, barW, 12, 3);
        ctx.fillStyle = colors.subtle;
        ctx.fill();

        if (lane.state === 'pinned') {
          ctx.beginPath();
          ctx.roundRect(barX, ly, barW, 12, 3);
          ctx.fillStyle = colors.accent;
          ctx.fill();
        } else if (lane.state === 'cpu') {
          const segW = Math.min(30, Math.max(12, Math.round(barW * 0.45)));
          const sx = Math.round(barX + ((lane.phase * (barW - segW)) % Math.max(1, barW - segW)));
          ctx.beginPath();
          ctx.roundRect(sx, ly, segW, 12, 3);
          ctx.fillStyle = '#10b981';
          ctx.fill();
        }

        ctx.font = `700 ${compact ? 8.5 : 9.5}px ${MONO}`;
        ctx.fillStyle = lane.state === 'pinned' ? colors.accent : lane.state === 'cpu' ? '#10b981' : colors.faint;
        const stTxt = compact
          ? lane.state === 'pinned'
            ? 'PIN'
            : lane.state === 'cpu'
              ? 'RUN'
              : 'OK'
          : lane.state === 'pinned'
            ? 'PINNED!'
            : lane.state === 'cpu'
              ? 'MOUNT'
              : 'FREE';
        ctx.fillText(stTxt, barX + barW + (compact ? 5 : 8), ly + 6);
      }

      const px = Math.round(x + leftW + (compact ? 8 : 14));
      const py = Math.round(y + 30);
      const pw = Math.round(w - leftW - (compact ? 20 : 26));
      const ph = Math.round(h - 42);
      ctx.beginPath();
      ctx.roundRect(px + 0.5, py + 0.5, pw - 1, ph - 1, 6);
      ctx.fillStyle = colors.panel;
      ctx.fill();
      ctx.strokeStyle = model.pinning ? colors.accent : colors.border;
      ctx.stroke();

      ctx.font = `700 ${compact ? 9 : 10}px ${MONO}`;
      ctx.fillStyle = model.pinning ? colors.accent : '#0ea5e9';
      ctx.textAlign = 'left';
      ctx.fillText(
        model.pinning
          ? compact
            ? 'PINNED ON SYNC LOCK'
            : 'BLOCKED ON SYNCHRONIZED MONITOR'
          : compact
            ? 'PARKED VTHREADS (HEAP)'
            : 'PARKED VIRTUAL THREADS (HEAP)',
        px + 10,
        py + 15,
        pw - 20,
      );

      const cols = Math.max(5, Math.floor((pw - 20) / 18));
      const maxRows = Math.max(3, Math.floor((ph - 52) / 16));
      const dots = Math.min(cols * maxRows, snap.activeThreads);
      for (let d = 0; d < dots; d++) {
        const dc = d % cols;
        const dr = Math.floor(d / cols);
        const dx = Math.round(px + 16 + dc * 18);
        const dy = Math.round(py + 35 + dr * 16);
        const pulse = 0.72 + 0.28 * Math.sin(model.time * 4 + d * 0.7);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = model.pinning ? colors.accent : '#0ea5e9';
        ctx.beginPath();
        ctx.arc(dx, dy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.font = `600 ${compact ? 8.5 : 9.5}px ${MONO}`;
      ctx.fillStyle = colors.dim;
      ctx.fillText(
        model.pinning
          ? compact
            ? `${snap.queuedReqs} queued · use ReentrantLock`
            : `${snap.queuedReqs} queued · use ReentrantLock instead of synchronized`
          : compact
            ? `~2KB/stack · ${model.ioMs}ms I/O`
            : `~2 KB/stack · unmounted during ${model.ioMs}ms DB wait`,
        px + 10,
        py + ph - 12,
        pw - 20,
      );
    }
  };

  const drawHeapPanel = (snap: ReturnType<JvmProfilerModel['snapshot']>, y: number, h: number): void => {
    const x = 12;
    const w = cssW - 24;

    const gcTag =
      model.fullGcFlash > 0.15
        ? `STW FULL GC (${snap.gcPauseMs}ms)`
        : model.minorGcFlash > 0.15
          ? 'MINOR GC SWEEP'
          : `${model.gc.toUpperCase()} · ${model.gcCount} cycles`;

    drawPanelBox(
      x,
      y,
      w,
      h,
      '02 · JVM HEAP REGION MAP (EDEN → SURVIVOR → OLD GEN)',
      gcTag,
      model.fullGcFlash > 0.15 ? colors.accent : model.minorGcFlash > 0.15 ? '#10b981' : colors.fg,
    );

    const compact = w < 460;
    const innerW = w - 24;
    const gap = compact ? 2 : 3;
    const totalCols = 42; // 10 Eden + 4 S0/S1 + 28 Old Gen
    const sectionGaps = compact ? 14 : 28;
    const rows = 4;
    const cellByW = Math.floor((innerW - sectionGaps - (totalCols - 3) * gap) / totalCols);
    const cellByH = Math.floor((h - 60 - (rows - 1) * gap) / rows);
    const cell = Math.max(4, Math.min(14, cellByW, cellByH));

    const drawGrid = (
      gx: number,
      gy: number,
      cols: number,
      label: string,
      sub: string,
      cellColor: (idx: number, total: number) => string,
      flashColor?: string,
    ): number => {
      const gw = cols * (cell + gap) - gap;
      const gh = rows * (cell + gap) - gap;

      ctx.font = `700 ${compact ? 8.5 : 10}px ${MONO}`;
      ctx.fillStyle = colors.fg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, Math.round(gx), Math.round(gy), Math.max(24, gw - (compact ? 22 : 34)));

      ctx.textAlign = 'right';
      ctx.fillStyle = colors.dim;
      ctx.fillText(sub, Math.round(gx + gw), Math.round(gy), Math.max(20, gw * 0.55));

      const gridY = Math.round(gy + 17);
      const total = cols * rows;
      for (let i = 0; i < total; i++) {
        const c = i % cols;
        const r = Math.floor(i / cols);
        ctx.beginPath();
        ctx.roundRect(Math.round(gx + c * (cell + gap)), Math.round(gridY + r * (cell + gap)), cell, cell, 2.5);
        ctx.fillStyle = cellColor(i, total);
        ctx.fill();
      }

      if (flashColor) {
        ctx.beginPath();
        ctx.roundRect(Math.round(gx - 3) + 0.5, Math.round(gridY - 3) + 0.5, Math.round(gw + 6), Math.round(gh + 6), 5);
        ctx.strokeStyle = flashColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      return gw;
    };

    const gy = Math.round(y + 30);
    const edenTotal = 10 * rows;
    const edenFilled = Math.round((model.edenPct / 100) * edenTotal);
    const w1 = drawGrid(
      x + 14,
      gy,
      10,
      'EDEN',
      `${Math.round(model.edenPct)}%`,
      (i) => (i < edenFilled ? '#0ea5e9' : colors.subtle),
      model.minorGcFlash > 0.15 ? `rgba(16,185,129,${model.minorGcFlash})` : undefined,
    );

    const secGap = compact ? 7 : 14;
    const survTotal = 4 * rows;
    const survFilled = Math.round((model.survivorPct / 100) * survTotal);
    const w2 = drawGrid(
      x + 14 + w1 + secGap,
      gy,
      4,
      compact ? 'S0/S1' : 'S0/S1',
      compact ? '' : `${Math.round(model.survivorPct)}%`,
      (i) => (i < survFilled ? '#10b981' : colors.subtle),
    );

    const totalOldCells = 28 * rows;
    const baseOldCells = Math.round(((model.oldGenMb - model.leakedMb) / model.heapMb) * totalOldCells);
    const leakCells = Math.round((model.leakedMb / model.heapMb) * totalOldCells);
    drawGrid(
      x + 14 + w1 + secGap + w2 + secGap,
      gy,
      28,
      snap.oom ? 'OLD GEN · OOM!' : model.leak ? 'OLD GEN (LEAK!)' : compact ? 'OLD GEN' : 'OLD GEN (TENURED)',
      compact ? `${snap.oldGenPct}% (${Math.round(model.oldGenMb)}M)` : `${snap.oldGenPct}% · ${Math.round(model.oldGenMb)}/${model.heapMb} MB`,
      (i) => {
        if (i < baseOldCells) return '#6366f1';
        if (i < baseOldCells + leakCells) return colors.accent;
        return colors.subtle;
      },
      snap.oom ? colors.accent : model.fullGcFlash > 0.15 ? `rgba(225,29,72,${model.fullGcFlash})` : undefined,
    );
  };

  const drawSparklinePanel = (y: number, h: number): void => {
    const x = 12;
    const w = cssW - 24;

    drawPanelBox(x, y, w, h, '03 · LIVE HEAP SAWTOOTH & GC EVENTS', '0% — 100% (-Xmx)');

    const cx = Math.round(x + 14);
    const cy = Math.round(y + 28);
    const cw = Math.round(w - 28);
    const ch = Math.max(40, Math.round(h - 40));

    ctx.save();
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    for (const pct of [0.5, 0.8]) {
      const ly = Math.round(cy + ch * (1 - pct)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(cx, ly);
      ctx.lineTo(cx + cw, ly);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const pts = model.history;
    const stepX = cw / Math.max(1, HISTORY_LEN - 1);

    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const px = cx + idx * stepX;
      const py = cy + ch * (1 - pt.heapPct / 100);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineTo(cx + (pts.length - 1) * stepX, cy + ch);
    ctx.lineTo(cx, cy + ch);
    ctx.closePath();
    ctx.fillStyle = model.leak ? 'rgba(225,29,72,0.18)' : 'rgba(14,165,233,0.18)';
    ctx.fill();

    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const px = cx + idx * stepX;
      const py = cy + ch * (1 - pt.heapPct / 100);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = model.leak ? colors.accent : '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.stroke();

    pts.forEach((pt, idx) => {
      if (!pt.gcSpike) return;
      const px = Math.round(cx + idx * stepX) + 0.5;
      ctx.strokeStyle = pt.gcSpike === 2 ? colors.accent : '#10b981';
      ctx.lineWidth = pt.gcSpike === 2 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(px, cy + ch);
      ctx.lineTo(px, pt.gcSpike === 2 ? cy : cy + ch * 0.55);
      ctx.stroke();
    });
    ctx.restore();
  };

  const draw = (): void => {
    refreshColors();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const snap = model.snapshot();
    const pad = 10;
    const h1 = Math.round((cssH - pad * 4) * 0.40);
    const h2 = Math.round((cssH - pad * 4) * 0.34);
    const h3 = cssH - pad * 4 - h1 - h2;
    drawThreadsPanel(snap, pad, h1);
    drawHeapPanel(snap, pad * 2 + h1, h2);
    drawSparklinePanel(pad * 3 + h1 + h2, h3);
  };

  const setText = (id: string, text: string): void => {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  };

  const syncHud = (): void => {
    const s = model.snapshot();
    setText('js-tput', `${s.throughputRps}/s`);
    setText('js-req-foot', model.autoTraffic ? `auto ${s.incomingRps}/s` : `done ${model.totalCompleted}`);
    setText('js-threads', String(s.activeThreads));
    setText(
      'js-thread-foot',
      model.threadModel === 'virtual'
        ? model.pinning
          ? `${CARRIER_COUNT} pinned`
          : 'Loom parked'
        : `of ${PLATFORM_POOL_SIZE} OS`,
    );
    setText('js-heap', `${s.oldGenPct}%`);
    setText('js-heap-mb', `${Math.round(model.oldGenMb)} MB`);
    setText('js-gc-pause', s.gcPauseMs < 1 ? '<1ms' : `${s.gcPauseMs}ms`);
    setText('js-gc-name', model.gc.toUpperCase());
    setText('js-p99', s.oom ? 'OOM' : s.p99Ms === 0 ? 'idle' : `${s.p99Ms}ms`);
    setText('js-status', s.status);
    setText('js-banner', model.banner);

    const gcFlag = model.gc === 'zgc' ? '-XX:+UseZGC' : model.gc === 'g1' ? '-XX:+UseG1GC' : '-XX:+UseParallelGC';
    const heapFlag = model.heapMb >= 1024 ? `-Xmx${model.heapMb / 1024}g` : `-Xmx${model.heapMb}m`;
    setText('js-flags-hint', `${heapFlag} ${gcFlag}`);

    const heapBar = $('js-heap-bar');
    if (heapBar) {
      heapBar.style.width = `${s.oldGenPct}%`;
      heapBar.style.background = s.oldGenPct >= 85 ? 'var(--accent)' : s.oldGenPct >= 65 ? '#f59e0b' : '#10b981';
    }
    const statusEl = $('js-status');
    if (statusEl) {
      statusEl.style.color = s.status === 'HEALTHY' ? '#10b981' : 'var(--accent)';
    }

    if (rpsSlider) rpsSlider.value = String(model.baseRps);
    setText('js-rps-val', `${model.baseRps} req/s`);
    if (ioSlider) ioSlider.value = String(model.ioMs);
    setText('js-io-val', model.ioMs === 0 ? '0 ms (in-memory)' : `${model.ioMs} ms`);

    threadBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.jsThreads === model.threadModel));
    gcBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.jsGc === model.gc));
    heapBtns.forEach((b) => b.classList.toggle('is-active', Number(b.dataset.jsHeap) === model.heapMb));
    chaosBtns.forEach((b) => {
      const k = b.dataset.jsChaos;
      const on = k === 'auto' ? model.autoTraffic : k === 'pinning' ? model.pinning : model.leak;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });

    const gcInd = $('js-ind-gc');
    const gcPill = $('js-ind-gc-pill');
    if (gcInd && gcPill) {
      if (model.fullGcFlash > 0.08) {
        gcInd.dataset.state = 'major';
        gcPill.textContent = 'MAJOR GC';
      } else if (model.minorGcFlash > 0.08) {
        gcInd.dataset.state = 'minor';
        gcPill.textContent = 'MINOR GC';
      } else {
        gcInd.dataset.state = 'idle';
        gcPill.textContent = model.gcCount > 0 ? `AUTO (${model.gcCount})` : 'STANDBY';
      }
    }

    const oomInd = $('js-ind-oom');
    const oomPill = $('js-ind-oom-pill');
    if (oomInd && oomPill) {
      if (s.oom) {
        oomInd.dataset.state = 'oom';
        oomPill.textContent = `RESTART ${Math.max(1, Math.ceil(model.oomRestartTimer))}s`;
      } else if (model.restartFlash > 0.08) {
        oomInd.dataset.state = 'restarted';
        oomPill.textContent = 'RESTARTED';
      } else if (s.oldGenPct >= 80) {
        oomInd.dataset.state = 'major';
        oomPill.textContent = 'HIGH HEAP';
      } else {
        oomInd.dataset.state = 'idle';
        oomPill.textContent = 'HEALTHY';
      }
    }

    root.dataset.state = paused ? 'paused' : 'running';
    root.dataset.alert = String(s.status !== 'HEALTHY');
    if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (speedBtn) {
      speedBtn.textContent = `${speedMult}×`;
      speedBtn.dataset.active = String(speedMult > 1);
    }

    // Sync Live Java Code -> JVM Runtime mapping strip
    const setLine = (lineId: string, tone: 'none' | 'ok' | 'warn' | 'danger', codeText?: string, annotText?: string) => {
      const line = $(lineId);
      if (line) line.dataset.tone = tone;
      if (codeText !== undefined) setText(lineId.replace('line-', 'code-'), codeText);
      if (annotText !== undefined) setText(lineId.replace('line-', 'annot-'), annotText);
    };

    setLine(
      'js-line-alloc',
      model.minorGcFlash > 0.2 ? 'ok' : 'none',
      undefined,
      model.minorGcFlash > 0.2 ? '← Minor GC swept Eden!' : `→ allocates ~${Math.round(s.throughputRps * 0.4)} MB/s in Eden`,
    );

    if (model.leak) {
      setLine(
        'js-line-leak',
        'danger',
        'STATIC_CACHE.put(userId, dto);',
        s.oom ? '← OOM! Old Gen 100% full' : '← promotes & leaks into Old Gen!',
      );
    } else {
      setLine('js-line-leak', 'none', '// no static ref (dto dies after return)', '→ short-lived, freed in Eden');
    }

    if (model.threadModel === 'virtual' && model.pinning) {
      setLine('js-line-lock', 'danger', 'synchronized (lock) {', `← PINS all ${CARRIER_COUNT} OS Carriers!`);
    } else if (model.threadModel === 'virtual') {
      setLine('js-line-lock', 'ok', 'reentrantLock.lock(); // Loom-safe', '→ unmounts carrier on I/O');
    } else {
      setLine('js-line-lock', 'none', '// Platform thread holds OS stack (1 MB)', `→ pool cap ${PLATFORM_POOL_SIZE} OS threads`);
    }

    const ioBlocked = model.ioMs > 0 && model.threadModel === 'platform' && s.threadUtil >= 0.95;
    if (model.ioMs === 0) {
      setLine('js-line-io', 'ok', 'return List.of(dto); // 0ms (in-memory)', '→ instant return, no I/O block');
    } else {
      setLine(
        'js-line-io',
        ioBlocked ? 'warn' : model.threadModel === 'virtual' && model.pinning ? 'danger' : 'none',
        `return orderRepo.findByUserId(userId); // ${model.ioMs}ms`,
        ioBlocked
          ? `← STARVED! ${s.queuedReqs} reqs waiting`
          : model.threadModel === 'virtual' && model.pinning
            ? `← Carrier stuck ${model.ioMs}ms`
            : model.threadModel === 'virtual'
              ? `→ ${s.activeThreads} vThreads parked in Heap`
              : `→ blocks OS thread ${model.ioMs}ms`,
      );
    }
  };

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000) * speedMult;
    last = now;
    if (!paused) model.step(dt);
    draw();
    hudClock += dt;
    if (hudClock >= 0.12) {
      hudClock = 0;
      syncHud();
    }
    raf = requestAnimationFrame(frame);
  };

  const clearPresets = (): void => presetBtns.forEach((b) => b.classList.remove('is-active'));

  presetBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        presetBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        model.applyPreset(btn.dataset.jsPreset ?? 'loom');
        syncHud();
      },
      { signal },
    ),
  );

  root.querySelectorAll<HTMLButtonElement>('[data-js-exp]').forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        const id = btn.dataset.jsExp ?? 'loom';
        presetBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.jsPreset === id));
        model.applyPreset(id);
        syncHud();
        root.querySelector('.js-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      { signal },
    ),
  );

  threadBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.threadModel = b.dataset.jsThreads === 'platform' ? 'platform' : 'virtual';
        model.banner =
          model.threadModel === 'virtual'
            ? 'Switched to Virtual Threads (Loom) — blocking I/O unmounts cleanly.'
            : 'Switched to Platform Thread Pool (20 OS threads) — blocking I/O holds OS threads.';
        syncHud();
      },
      { signal },
    ),
  );

  gcBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.gc = (b.dataset.jsGc as GcKind) || 'zgc';
        model.banner = `GC Collector switched to ${model.gc.toUpperCase()}.`;
        syncHud();
      },
      { signal },
    ),
  );

  heapBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.heapMb = Number(b.dataset.jsHeap) || 1024;
        model.oldGenMb = Math.min(model.oldGenMb, model.heapMb);
        model.leakedMb = Math.min(model.leakedMb, model.oldGenMb);
        syncHud();
      },
      { signal },
    ),
  );

  $('js-send-1')?.addEventListener('click', () => { clearPresets(); model.sendRequests(1); syncHud(); }, { signal });
  $('js-send-50')?.addEventListener('click', () => { clearPresets(); model.sendRequests(50); syncHud(); }, { signal });
  $('js-alloc-eden')?.addEventListener('click', () => { clearPresets(); model.allocateEden(25); syncHud(); }, { signal });
  $('js-leak-128')?.addEventListener('click', () => { clearPresets(); model.leakMemory(128); syncHud(); }, { signal });

  chaosBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        const k = b.dataset.jsChaos;
        if (k === 'auto') {
          model.autoTraffic = !model.autoTraffic;
          if (!model.autoTraffic) {
            model.waitQueue = 0;
            model.autoAcc = 0;
          }
          model.banner = model.autoTraffic
            ? `Continuous traffic ON (${model.baseRps} req/s).`
            : 'Continuous traffic OFF — queue cleared, finishing in-flight requests.';
        } else if (k === 'pinning') {
          model.pinning = !model.pinning;
          model.banner = model.pinning
            ? 'synchronized Carrier Pinning ON — click "Burst +50 Reqs" to see 8 OS Carriers jam!'
            : 'Carrier Pinning OFF — Loom unmounts cleanly again.';
        } else if (k === 'leak') {
          if (!model.leak) {
            model.leakMemory(128);
          } else {
            model.leak = false;
            model.leakedMb = 0;
            model.oldGenMb = Math.round(model.heapMb * 0.2);
            model.edenPct = 6;
            model.fullGcFlash = 1;
            model.gcCount++;
            model.banner = 'Static Map Leak OFF — removed STATIC_CACHE ref, Auto GC reclaimed Old Gen to 20%.';
          }
        }
        syncHud();
      },
      { signal },
    ),
  );

  rpsSlider?.addEventListener('input', () => { clearPresets(); model.baseRps = Number(rpsSlider.value) || 80; syncHud(); }, { signal });
  ioSlider?.addEventListener('input', () => { clearPresets(); const v = Number(ioSlider.value); model.ioMs = Number.isFinite(v) ? v : 120; syncHud(); }, { signal });
  pauseBtn?.addEventListener('click', () => { paused = !paused; if (!paused) last = performance.now(); syncHud(); }, { signal });
  speedBtn?.addEventListener('click', () => { speedMult = speedMult === 1 ? 2 : 1; syncHud(); }, { signal });
  $('js-reset')?.addEventListener('click', () => { clearPresets(); model.resetIdle(); syncHud(); }, { signal });

  syncHud();
  raf = requestAnimationFrame(frame);

  teardown = () => {
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    controller.abort();
  };
}

initJvmLab();
document.addEventListener('astro:page-load', initJvmLab);
document.addEventListener('astro:before-swap', stopLab);
