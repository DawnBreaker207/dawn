// Live 2D Database Storage & Query Engine Profiler (PostgreSQL vs MySQL InnoDB · Full 4-Mode CRUD)

type DbEngine = 'postgres' | 'innodb';
type LookupKey = 'secondary' | 'primary';
type CrudMode = 'insert' | 'select' | 'update' | 'delete';
type PageState = 'clean' | 'dirty' | 'dead' | 'cold';

interface QueryPulse {
  crud: CrudMode;
  progress: number; // 0..1
  duration: number;
  targetPage: number;
  hit: boolean;
}

interface TimelinePoint {
  walPct: number;
  mvccPct: number;
  event: 0 | 1 | 2; // 1 = vacuum/purge, 2 = checkpoint
}

const TOTAL_PAGES = 120;
const HISTORY_LEN = 110;

class DbModel {
  engine: DbEngine = 'postgres';
  lookupKey: LookupKey = 'secondary';
  crudMode: CrudMode = 'select';
  hasIndex = true;
  ramMb = 128; // 16..256 MB (table working set ~128 MB)
  autoWorkload = false;
  longRunningTx = false;
  autoQps = 40;

  time = 0;
  walPct = 8; // 0..100 (auto checkpoint at >= 75%)
  mvccPct = 4; // 0..100 (auto vacuum/purge at >= 25%)
  dirtyCount = 4;
  deadCount = 5;

  opsDone = 0;
  lastLatencyMs = 0;
  lastPagesRead = 0;
  lastScanLabel = 'B-Tree';
  cacheHitRatio = 96;

  vacuumCount = 0;
  checkpointCount = 0;
  vacuumFlash = 0;
  checkpointFlash = 0;

  autoAcc = 0;
  sampleClock = 0;
  pulseCooldown = 0;
  pulses: QueryPulse[] = [];

  pages: PageState[] = Array.from({ length: TOTAL_PAGES }, (_, i) => {
    if (i < 4) return 'dirty';
    if (i < 9) return 'dead';
    if (i < 104) return 'clean';
    return 'cold';
  });

  pageFlash: number[] = Array(TOTAL_PAGES).fill(0);

  history: TimelinePoint[] = Array.from({ length: HISTORY_LEN }, () => ({
    walPct: 8,
    mvccPct: 4,
    event: 0,
  }));

  banner = 'Ready — switch C·INSERT / R·SELECT / U·UPDATE / D·DELETE and PostgreSQL ↔ MySQL InnoDB.';

  private effectiveHitProb(): number {
    const ratio = Math.min(0.99, Math.max(0.22, this.ramMb / 132));
    return this.crudMode === 'select' && !this.hasIndex && this.lookupKey === 'secondary'
      ? Math.max(0.18, ratio - 0.35)
      : ratio;
  }

  execute(count: number, mode: CrudMode = this.crudMode): void {
    this.crudMode = mode;
    if (mode === 'insert') this.runInsert(count);
    else if (mode === 'select') this.runSelect(count);
    else if (mode === 'update') this.runUpdate(count);
    else this.runDelete(count);
  }

  private spawnPulse(crud: CrudMode, duration: number, targetPage: number, hit: boolean): void {
    if (this.pulses.length >= 6) return;
    if (this.autoWorkload && this.pulseCooldown > 0) return;
    this.pulses.push({ crud, progress: 0, duration, targetPage, hit });
    if (this.autoWorkload) this.pulseCooldown = 0.24;
  }

  private runInsert(count: number): void {
    const hitProb = this.effectiveHitProb();
    const target = Math.floor(Math.random() * TOTAL_PAGES);
    for (let i = 0; i < count; i++) {
      const p = i === 0 ? target : Math.floor(Math.random() * TOTAL_PAGES);
      this.pages[p] = 'dirty';
      this.pageFlash[p] = 1;
    }
    this.spawnPulse('insert', this.autoWorkload ? 0.75 : 1.05, target, Math.random() < hitProb);

    this.walPct = Math.min(100, this.walPct + count * 2.3);
    this.syncPageCounters();

    const miss = 1 - hitProb;
    this.lastLatencyMs = Math.round((0.85 + miss * 3.8) * 10) / 10;
    this.lastPagesRead = this.engine === 'postgres' ? 3 : 4;
    this.lastScanLabel = this.engine === 'postgres' ? 'Heap Append' : 'Clustered Insert';
    this.opsDone += count;

    this.banner =
      this.engine === 'postgres'
        ? `INSERT (${count}×): appended pg_wal, wrote new Heap tuple (xmin=tx) & updated B-Tree idx_user_id (${this.lastLatencyMs}ms).`
        : `INSERT (${count}×): appended Redo Log, inserted into Clustered PK B+Tree & buffered idx_user_id in Change Buffer (${this.lastLatencyMs}ms).`;
  }

  private runSelect(count: number): void {
    const isPk = this.lookupKey === 'primary';
    const seq = !isPk && !this.hasIndex;
    const hitProb = this.effectiveHitProb();
    let hits = 0;
    let firstTarget = 0;
    let firstHit = true;

    for (let i = 0; i < count; i++) {
      const hit = Math.random() < hitProb;
      if (hit) hits++;
      const target = Math.floor(Math.random() * TOTAL_PAGES);
      if (i === 0) {
        firstTarget = target;
        firstHit = hit;
      }
      if (seq) {
        for (let p = 0; p < TOTAL_PAGES; p++) this.pageFlash[p] = Math.max(this.pageFlash[p], 0.85);
      } else {
        this.pageFlash[target] = 1;
        if (this.pages[target] === 'cold') this.pages[target] = 'clean';
      }
    }
    const dur = this.autoWorkload ? (seq ? 0.95 : 0.7) : seq ? 1.35 : this.engine === 'innodb' && !isPk ? 1.15 : 0.95;
    this.spawnPulse('select', dur, firstTarget, firstHit);

    this.cacheHitRatio = Math.round(this.cacheHitRatio * 0.65 + Math.round((hits / count) * 100) * 0.35);
    const miss = 1 - hitProb;
    const isDouble = this.engine === 'innodb' && !isPk && this.hasIndex;
    const isInnoPk = this.engine === 'innodb' && isPk;

    this.lastPagesRead = seq ? TOTAL_PAGES : isDouble ? 6 : isInnoPk ? 3 : 4;
    const baseMs = seq
      ? 42 + miss * 78
      : isDouble
        ? 1.1 + miss * 6.5
        : isInnoPk
          ? 0.35 + miss * 2.6
          : 0.6 + miss * 4.2;

    this.lastLatencyMs = Math.round(baseMs * 10) / 10;
    this.lastScanLabel = seq ? 'Seq Scan!' : isDouble ? 'Double Lookup' : isInnoPk ? 'Clustered PK' : 'B-Tree + CTID';
    this.opsDone += count;

    if (seq) {
      this.banner = `⚠ SELECT Seq Scan! Read all ${TOTAL_PAGES} pages (${this.lastLatencyMs}ms) — enable idx_user_id to avoid full table scan.`;
    } else if (isDouble) {
      this.banner = `InnoDB SELECT (${count}×): Double Lookup idx_user_id → PK → Clustered Page + JOIN (${this.lastPagesRead} pages, ${this.lastLatencyMs}ms).`;
    } else if (isInnoPk) {
      this.banner = `InnoDB SELECT by PK (${count}×): full row inline in PK leaf — 0 Heap hops (${this.lastPagesRead} pages, ${this.lastLatencyMs}ms)!`;
    } else {
      this.banner = `Postgres SELECT (${count}×): B-Tree (3 hops) + CTID → Heap MVCC check + JOIN (${this.lastPagesRead} pages, ${this.lastLatencyMs}ms).`;
    }
  }

  private runUpdate(count: number): void {
    const hitProb = this.effectiveHitProb();
    const target = Math.floor(Math.random() * TOTAL_PAGES);
    for (let i = 0; i < count; i++) {
      const p = i === 0 ? target : Math.floor(Math.random() * TOTAL_PAGES);
      this.pages[p] = 'dirty';
      this.pageFlash[p] = 1;
      if (this.engine === 'postgres') {
        const deadSlot = (p + 7) % TOTAL_PAGES;
        if (this.pages[deadSlot] === 'clean') this.pages[deadSlot] = 'dead';
      }
    }
    this.spawnPulse('update', this.autoWorkload ? 0.78 : 1.1, target, Math.random() < hitProb);

    this.walPct = Math.min(100, this.walPct + count * 2.5);
    this.mvccPct = Math.min(100, this.mvccPct + count * (this.engine === 'postgres' ? 1.85 : 1.55));
    this.syncPageCounters();

    const miss = 1 - hitProb;
    this.lastLatencyMs = Math.round((1.3 + miss * 5.4) * 10) / 10;
    this.lastPagesRead = this.engine === 'postgres' ? 5 : 4;
    this.lastScanLabel = this.engine === 'postgres' ? 'COW + Dead Tuple' : 'In-Place + Undo';
    this.opsDone += count;

    this.banner =
      this.engine === 'postgres'
        ? `UPDATE (${count}×): pg_wal + copy-on-write new Heap tuple & marked old Dead Tuple (${Math.round(this.mvccPct)}% → Auto VACUUM @25%).`
        : `UPDATE (${count}×): Redo Log + in-place Clustered PK overwrite & pushed old row to Undo Log (${Math.round(this.mvccPct)}% → Auto Purge @25%).`;
  }

  private runDelete(count: number): void {
    const hitProb = this.effectiveHitProb();
    const target = Math.floor(Math.random() * TOTAL_PAGES);
    for (let i = 0; i < count; i++) {
      const p = i === 0 ? target : Math.floor(Math.random() * TOTAL_PAGES);
      this.pages[p] = this.engine === 'postgres' ? 'dead' : 'dirty';
      this.pageFlash[p] = 1;
    }
    this.spawnPulse('delete', this.autoWorkload ? 0.78 : 1.05, target, Math.random() < hitProb);

    this.walPct = Math.min(100, this.walPct + count * 2.0);
    this.mvccPct = Math.min(100, this.mvccPct + count * (this.engine === 'postgres' ? 2.1 : 1.7));
    this.syncPageCounters();

    const miss = 1 - hitProb;
    this.lastLatencyMs = Math.round((1.1 + miss * 4.8) * 10) / 10;
    this.lastPagesRead = this.hasIndex ? 4 : TOTAL_PAGES;
    this.lastScanLabel = this.engine === 'postgres' ? 'Stamp xmax' : 'Delete-Mark Bit';
    this.opsDone += count;

    this.banner =
      this.engine === 'postgres'
        ? `DELETE (${count}×): NOT erased yet! Stamped xmax on Heap tuples (${Math.round(this.mvccPct)}% Dead Tuples wait for Auto VACUUM).`
        : `DELETE (${count}×): NOT erased yet! Set Delete-Mark bit in PK leaf + Undo Log (${Math.round(this.mvccPct)}% wait for Auto Purge).`;
  }

  private syncPageCounters(): void {
    let dirty = 0;
    let dead = 0;
    const cachedTarget = Math.min(TOTAL_PAGES, Math.round((this.ramMb / 132) * TOTAL_PAGES));
    for (let i = 0; i < TOTAL_PAGES; i++) {
      if (this.pages[i] === 'dirty') dirty++;
      else if (this.pages[i] === 'dead') dead++;
      else this.pages[i] = i < cachedTarget ? 'clean' : 'cold';
    }
    this.dirtyCount = dirty;
    this.deadCount = dead;
  }

  applyRamSize(mb: number): void {
    this.ramMb = mb;
    this.cacheHitRatio = Math.round(this.effectiveHitProb() * 100);
    this.syncPageCounters();
  }

  applyPreset(id: string): void {
    this.autoWorkload = false;
    this.longRunningTx = false;
    this.pulses = [];
    this.vacuumFlash = 0;
    this.checkpointFlash = 0;
    if (id === 'pg-btree') {
      this.engine = 'postgres';
      this.lookupKey = 'secondary';
      this.hasIndex = true;
      this.crudMode = 'select';
      this.applyRamSize(128);
      this.walPct = 8;
      this.mvccPct = 4;
      this.execute(1, 'select');
    } else if (id === 'seq-scan') {
      this.engine = 'postgres';
      this.lookupKey = 'secondary';
      this.hasIndex = false;
      this.crudMode = 'select';
      this.applyRamSize(64);
      this.execute(1, 'select');
    } else if (id === 'innodb-sec') {
      this.engine = 'innodb';
      this.lookupKey = 'secondary';
      this.hasIndex = true;
      this.crudMode = 'select';
      this.applyRamSize(128);
      this.execute(1, 'select');
    } else if (id === 'mvcc-storm') {
      this.engine = 'postgres';
      this.lookupKey = 'secondary';
      this.hasIndex = true;
      this.crudMode = 'update';
      this.applyRamSize(128);
      this.walPct = 14;
      this.mvccPct = 6;
      this.execute(30, 'update');
    }
  }

  resetIdle(): void {
    this.engine = 'postgres';
    this.lookupKey = 'secondary';
    this.crudMode = 'select';
    this.hasIndex = true;
    this.autoWorkload = false;
    this.longRunningTx = false;
    this.autoQps = 40;
    this.walPct = 8;
    this.mvccPct = 4;
    this.opsDone = 0;
    this.lastLatencyMs = 0;
    this.lastPagesRead = 0;
    this.lastScanLabel = 'B-Tree';
    this.vacuumCount = 0;
    this.checkpointCount = 0;
    this.vacuumFlash = 0;
    this.checkpointFlash = 0;
    this.pulses = [];
    this.pages = Array.from({ length: TOTAL_PAGES }, (_, i) => (i < 104 ? 'clean' : 'cold'));
    this.pageFlash.fill(0);
    this.applyRamSize(128);
    this.banner = 'Reset to clean IDLE state — pick C·INSERT / R·SELECT / U·UPDATE / D·DELETE and execute.';
  }

  snapshot() {
    const seqScan = this.crudMode === 'select' && !this.hasIndex && this.lookupKey === 'secondary';
    let status: 'HEALTHY' | 'SEQ SCAN' | 'DISK THRASH' | 'MVCC BLOAT' = 'HEALTHY';
    if (seqScan && this.opsDone > 0) status = 'SEQ SCAN';
    else if (this.cacheHitRatio < 65) status = 'DISK THRASH';
    else if (this.mvccPct >= 22) status = 'MVCC BLOAT';

    return {
      status,
      seqScan,
      walPct: Math.round(this.walPct),
      mvccPct: Math.round(this.mvccPct),
      hitRatio: this.cacheHitRatio,
    };
  }

  step(dt: number): void {
    this.time += dt;
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.vacuumFlash = Math.max(0, this.vacuumFlash - dt * 0.9);
    this.checkpointFlash = Math.max(0, this.checkpointFlash - dt * 0.9);

    for (let i = 0; i < TOTAL_PAGES; i++) {
      if (this.pageFlash[i] > 0) this.pageFlash[i] = Math.max(0, this.pageFlash[i] - dt * 1.9);
    }

    if (this.autoWorkload) {
      this.autoAcc += this.autoQps * dt;
      const toRun = Math.floor(this.autoAcc);
      if (toRun > 0) {
        this.autoAcc -= toRun;
        this.execute(toRun, this.crudMode);
      }
    }

    const hadPulses = this.pulses.length > 0;
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      this.pulses[i].progress += dt / this.pulses[i].duration;
      if (this.pulses[i].progress >= 1) this.pulses.splice(i, 1);
    }
    if (hadPulses && this.pulses.length === 0 && !this.autoWorkload && this.vacuumFlash < 0.5 && this.checkpointFlash < 0.5) {
      this.banner = `✓ Done! ${this.crudMode.toUpperCase()} finished in ${this.lastLatencyMs}ms (total ${this.opsDone}) — warm pages stay cached in Buffer Pool (${this.cacheHitRatio}% hit).`;
    }

    let event: 0 | 1 | 2 = 0;

    if (this.mvccPct >= 25 && !this.longRunningTx && this.vacuumFlash <= 0.05) {
      this.mvccPct = 3;
      this.vacuumFlash = 1.4;
      this.vacuumCount++;
      event = 1;
      for (let i = 0; i < TOTAL_PAGES; i++) {
        if (this.pages[i] === 'dead') this.pages[i] = 'clean';
      }
      this.syncPageCounters();
      this.banner =
        this.engine === 'postgres'
          ? `🧹 Auto VACUUM ran (#${this.vacuumCount}) — swept Heap Dead Tuples back to 3%!`
          : `🧹 InnoDB Auto Purge ran (#${this.vacuumCount}) — reclaimed Undo Log & Delete-Marked slots!`;
    }

    if (this.walPct >= 75 && this.checkpointFlash <= 0.05) {
      this.walPct = 6;
      this.checkpointFlash = 1.4;
      this.checkpointCount++;
      event = 2;
      for (let i = 0; i < TOTAL_PAGES; i++) {
        if (this.pages[i] === 'dirty') this.pages[i] = 'clean';
      }
      this.syncPageCounters();
      this.banner =
        this.engine === 'postgres'
          ? `💾 Auto Checkpoint (#${this.checkpointCount}) — flushed Dirty Pages to Disk & rotated pg_wal.`
          : `💾 InnoDB Auto Checkpoint (#${this.checkpointCount}) — flushed Dirty Pages to Disk & rotated Redo Log.`;
    }

    this.sampleClock += dt;
    if (this.sampleClock >= 0.12) {
      this.sampleClock = 0;
      this.history.push({ walPct: this.walPct, mvccPct: this.mvccPct, event });
      if (this.history.length > HISTORY_LEN) this.history.shift();
    }
  }
}

let teardown: (() => void) | null = null;
function stopLab(): void {
  teardown?.();
  teardown = null;
}

function getThemeColors() {
  const dark =
    document.documentElement.classList.contains('dark') ||
    document.documentElement.getAttribute('data-theme') === 'dark';
  return dark
    ? { bg: '#0c0d11', panel: '#12141b', border: '#252936', fg: '#e6e8ef', dim: '#9ca3af', faint: '#6b7280', cold: '#1f2330' }
    : { bg: '#f7f7f9', panel: '#ffffff', border: '#e2e4ea', fg: '#111827', dim: '#4b5563', faint: '#6b7280', cold: '#e5e7eb' };
}

function initDbLab(): void {
  stopLab();
  const root = document.getElementById('db-root') as HTMLElement | null;
  const canvas = document.getElementById('db-canvas') as HTMLCanvasElement | null;
  if (!root || !canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const controller = new AbortController();
  const { signal } = controller;

  const model = new DbModel();
  let paused = false;
  let speedMult = 1;
  let raf = 0;
  let last = performance.now();
  let hudClock = 0;

  const $ = (id: string) => document.getElementById(id);
  const setText = (id: string, text: string) => {
    const el = $(id);
    if (el) el.textContent = text;
  };

  const presetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-db-preset]'));
  const crudBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-db-crud]'));
  const engineBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-db-engine]'));
  const keyBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-db-key]'));
  const toggleBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-db-toggle]'));
  const ramSlider = $('db-ram-slider') as HTMLInputElement | null;
  const qpsSlider = $('db-qps-slider') as HTMLInputElement | null;
  const pauseBtn = $('db-pause') as HTMLButtonElement | null;
  const speedBtn = $('db-speed') as HTMLButtonElement | null;

  let cssW = 780;
  let cssH = 440;
  let dpr = Math.min(2, window.devicePixelRatio || 1);

  const resize = (): void => {
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 100) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cssW = Math.round(rect.width);
    cssH = Math.max(430, Math.round(rect.height));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  if (canvas.parentElement) resizeObserver.observe(canvas.parentElement);

  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  const drawNode = (
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    sub: string,
    accent: string,
    active: boolean,
    t: ReturnType<typeof getThemeColors>,
  ) => {
    rr(x, y, w, h, 7);
    ctx.fillStyle = active ? `${accent}22` : t.bg;
    ctx.fill();
    ctx.strokeStyle = active ? accent : t.border;
    ctx.lineWidth = active ? 1.8 : 1;
    ctx.stroke();

    ctx.fillStyle = active ? accent : t.fg;
    ctx.font = `700 ${w < 110 ? 9.5 : 10.5}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + h / 2 - 2, w - 10);
    ctx.fillStyle = t.faint;
    ctx.font = `500 ${w < 110 ? 8 : 9}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(sub, x + w / 2, y + h / 2 + 10, w - 10);
    ctx.textAlign = 'left';
  };

  const drawArrow = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    progress: number | null,
    t: ReturnType<typeof getThemeColors>,
  ) => {
    ctx.strokeStyle = progress !== null ? color : t.border;
    ctx.lineWidth = progress !== null ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.fillStyle = progress !== null ? color : t.faint;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 6, y2 - 3.5);
    ctx.lineTo(x2 - 6, y2 + 3.5);
    ctx.closePath();
    ctx.fill();

    if (progress !== null) {
      const px = x1 + (x2 - x1) * progress;
      const py = y1 + (y2 - y1) * progress;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const getPipeline = () => {
    const isPg = model.engine === 'postgres';
    const isPk = model.lookupKey === 'primary';

    if (model.crudMode === 'insert') {
      return isPg
        ? {
            badge: 'INSERT · pg_wal → HEAP APPEND → B-TREE',
            color: '#10b981',
            stages: [
              { title: 'Append pg_wal', sub: 'crash safety', accent: '#f59e0b' },
              { title: 'Heap Page', sub: 'new tuple xmin', accent: '#10b981' },
              { title: 'idx_user_id', sub: 'insert ctid', accent: '#0ea5e9' },
              { title: 'RETURNING id', sub: 'commit OK', accent: '#10b981' },
            ],
          }
        : {
            badge: 'INSERT · REDO → CLUSTERED PK → CHANGE BUF',
            color: '#10b981',
            stages: [
              { title: 'Redo Log', sub: 'sequential write', accent: '#f59e0b' },
              { title: 'Clustered PK', sub: 'leaf insert/split', accent: '#10b981' },
              { title: 'Change Buffer', sub: 'defer sec idx', accent: '#0ea5e9' },
              { title: 'Commit OK', sub: 'dirty page RAM', accent: '#10b981' },
            ],
          };
    }

    if (model.crudMode === 'update') {
      return isPg
        ? {
            badge: 'UPDATE · COPY-ON-WRITE HEAP + DEAD TUPLE',
            color: '#f59e0b',
            stages: [
              { title: 'idx_user_id', sub: 'locate ctid', accent: '#0ea5e9' },
              { title: 'Append pg_wal', sub: 'log delta', accent: '#f59e0b' },
              { title: 'New Heap Row', sub: 'copy-on-write', accent: '#10b981' },
              { title: 'Old Dead Tuple', sub: 'xmax → VACUUM', accent: '#8b5cf6' },
            ],
          }
        : {
            badge: 'UPDATE · IN-PLACE PK + UNDO LOG (NO BLOAT)',
            color: '#f59e0b',
            stages: [
              { title: 'Sec → PK Hop', sub: 'find row', accent: '#0ea5e9' },
              { title: 'Redo Log', sub: 'crash safety', accent: '#f59e0b' },
              { title: 'In-Place PK', sub: 'overwrite page', accent: '#10b981' },
              { title: 'Undo Log', sub: 'old ver → Purge', accent: '#8b5cf6' },
            ],
          };
    }

    if (model.crudMode === 'delete') {
      return isPg
        ? {
            badge: 'DELETE · STAMP xmax ONLY (VACUUM RECLAIMS)',
            color: '#e11d48',
            stages: [
              { title: 'Scan Expired', sub: 'status=CANCEL', accent: '#0ea5e9' },
              { title: 'Append pg_wal', sub: 'log delete', accent: '#f59e0b' },
              { title: 'Stamp xmax', sub: 'NOT erased!', accent: '#e11d48' },
              { title: 'Dead Tuples', sub: 'Auto VACUUM', accent: '#8b5cf6' },
            ],
          }
        : {
            badge: 'DELETE · DELETE-MARK BIT + UNDO (AUTO PURGE)',
            color: '#e11d48',
            stages: [
              { title: 'Locate PK', sub: 'Clustered leaf', accent: '#0ea5e9' },
              { title: 'Redo + Undo', sub: 'snapshot copy', accent: '#f59e0b' },
              { title: 'Delete-Mark', sub: 'flag bit = 1', accent: '#e11d48' },
              { title: 'Auto Purge', sub: 'frees slot later', accent: '#8b5cf6' },
            ],
          };
    }

    // SELECT (Complex CTE + Multi-JOIN + EXISTS + GROUP BY/HAVING + Window + UNION)
    if (!isPk && !model.hasIndex) {
      return {
        badge: 'SELECT · SEQ SCAN 120 PAGES + HASH JOIN + UNION SORT!',
        color: '#e11d48',
        stages: [
          { title: 'CTE + Seq Scan', sub: '120 pages red!', accent: '#e11d48' },
          { title: '4× Hash Join', sub: '+ EXISTS loop', accent: '#e11d48' },
          { title: 'HashAgg + Win', sub: 'work_mem spill', accent: '#f59e0b' },
          { title: 'UNION + Sort', sub: 'dedup → LIMIT 10', accent: '#10b981' },
        ],
      };
    }
    if (!isPg && !isPk) {
      return {
        badge: 'SELECT · INNODB DOUBLE LOOKUP + 4× JOIN + WINDOW',
        color: '#f59e0b',
        stages: [
          { title: 'Sec → PK Hop', sub: 'Double Lookup!', accent: '#f59e0b' },
          { title: '4× JOIN + Semi', sub: 'EXISTS reviews', accent: '#0ea5e9' },
          { title: 'Group + Window', sub: 'ROW_NUMBER()', accent: '#8b5cf6' },
          { title: 'UNION + Sort', sub: 'dedup → LIMIT 10', accent: '#10b981' },
        ],
      };
    }
    if (!isPg && isPk) {
      return {
        badge: 'SELECT · INNODB CLUSTERED PK (0 HEAP HOPS) + WINDOW',
        color: '#10b981',
        stages: [
          { title: 'Clustered PK', sub: 'row inline!', accent: '#10b981' },
          { title: '4× JOIN + Semi', sub: 'EXISTS reviews', accent: '#0ea5e9' },
          { title: 'Group + Window', sub: 'ROW_NUMBER()', accent: '#8b5cf6' },
          { title: 'UNION + Sort', sub: 'dedup → LIMIT 10', accent: '#10b981' },
        ],
      };
    }
    return {
      badge: 'SELECT · CTE + B-TREE/CTID + 4× JOIN + WINDOW + UNION',
      color: '#0ea5e9',
      stages: [
        { title: 'CTE + B-Tree', sub: isPk ? 'orders_pkey' : 'idx_user_id', accent: '#0ea5e9' },
        { title: 'Heap + 4× JOIN', sub: 'ctid + EXISTS', accent: '#8b5cf6' },
        { title: 'HashAgg + Win', sub: 'HAVING + OVER()', accent: '#0ea5e9' },
        { title: 'UNION + Sort', sub: 'dedup → LIMIT 10', accent: '#10b981' },
      ],
    };
  };

  const draw = (): void => {
    const t = getThemeColors();
    const W = cssW;
    const H = cssH;
    const s = model.snapshot();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, W, H);

    const pad = 12;
    const innerW = W - pad * 2;
    const gap = 10;
    const topH = Math.round((H - pad * 2 - gap * 2) * 0.34);
    const midH = Math.round((H - pad * 2 - gap * 2) * 0.4);
    const botH = H - pad * 2 - gap * 2 - topH - midH;

    // ── PANEL 01: QUERY EXECUTION PATH ──
    const p1Y = pad;
    rr(pad, p1Y, innerW, topH, 9);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.strokeStyle = t.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const pipe = getPipeline();
    const compact = W < 500;
    ctx.fillStyle = t.faint;
    ctx.font = `700 ${compact ? 9 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(compact ? `01 · ${model.crudMode.toUpperCase()} PLAN` : `01 · ${model.crudMode.toUpperCase()} EXECUTION PIPELINE`, pad + 12, p1Y + 18);

    ctx.textAlign = 'right';
    ctx.fillStyle = pipe.color;
    ctx.fillText(pipe.badge, pad + innerW - 12, p1Y + 18, compact ? innerW - 125 : innerW - 220);
    ctx.textAlign = 'left';

    const n = pipe.stages.length;
    if (compact) {
      // 2×2 clean mobile grid so stage labels never overflow!
      const arrowW = 18;
      const boxW = Math.floor((innerW - 24 - arrowW) / 2);
      const boxH = Math.min(36, Math.floor((topH - 36) / 2));
      const rowGap = Math.max(6, Math.floor((topH - 32 - boxH * 2) / 2));
      const startX = pad + 12;
      const topRowY = p1Y + 26;

      for (let i = 0; i < n; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const bx = startX + col * (boxW + arrowW);
        const by = topRowY + row * (boxH + rowGap);
        const segStart = i / n;
        const segEnd = (i + 1) / n;
        const isActive = model.pulses.some((pl) => pl.progress >= segStart && pl.progress <= segEnd + 0.08);
        drawNode(bx, by, boxW, boxH, pipe.stages[i].title, pipe.stages[i].sub, pipe.stages[i].accent, isActive, t);
        if (col === 0 && i + 1 < n) {
          const ax1 = bx + boxW + 2;
          const ax2 = bx + boxW + arrowW - 2;
          const ay = by + boxH / 2;
          const matchingPulse = model.pulses.find((pl) => pl.progress >= segStart && pl.progress <= segEnd);
          const segProg = matchingPulse ? (matchingPulse.progress - segStart) / (segEnd - segStart) : null;
          drawArrow(ax1, ay, ax2, ay, pipe.stages[i].accent, segProg, t);
        }
      }
    } else {
      const rowY = p1Y + Math.round((topH - 24) / 2) + 6;
      const boxH = Math.min(48, topH - 42);
      const boxY = Math.round(rowY - boxH / 2);
      const arrowW = 28;
      const boxW = Math.floor((innerW - 28 - arrowW * (n - 1)) / n);
      const startX = pad + 14;

      for (let i = 0; i < n; i++) {
        const bx = startX + i * (boxW + arrowW);
        const segStart = i / n;
        const segEnd = (i + 1) / n;
        const isActive = model.pulses.some((pl) => pl.progress >= segStart && pl.progress <= segEnd + 0.08);
        drawNode(bx, boxY, boxW, boxH, pipe.stages[i].title, pipe.stages[i].sub, pipe.stages[i].accent, isActive, t);
        if (i < n - 1) {
          const ax1 = bx + boxW + 2;
          const ax2 = bx + boxW + arrowW - 2;
          const ay = boxY + boxH / 2;
          const matchingPulse = model.pulses.find((pl) => pl.progress >= segStart && pl.progress <= segEnd);
          const segProg = matchingPulse ? (matchingPulse.progress - segStart) / (segEnd - segStart) : null;
          drawArrow(ax1, ay, ax2, ay, pipe.stages[i].accent, segProg, t);
        }
      }
    }

    // ── PANEL 02: BUFFER POOL (RAM) & ENGINE-SPECIFIC STORAGE LAYOUT ──
    const p2Y = p1Y + topH + gap;
    rr(pad, p2Y, innerW, midH, 9);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.strokeStyle = t.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    const isPg = model.engine === 'postgres';
    ctx.fillStyle = t.faint;
    ctx.font = `700 ${compact ? 9 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      compact
        ? isPg
          ? '02 · HEAP (8KB)'
          : '02 · PK + UNDO'
        : isPg
          ? '02 · POSTGRES SHARED BUFFERS · UNORDERED HEAP (8 KB — DEAD TUPLES IN-PAGE)'
          : '02 · INNODB BUFFER POOL · CLUSTERED PK LEAVES (16 KB) + SEPARATE UNDO LOG',
      pad + 12,
      p2Y + 18,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = s.hitRatio < 65 ? '#e11d48' : '#10b981';
    ctx.fillText(
      isPg
        ? `${s.hitRatio}% HIT · ${model.dirtyCount} DIRTY · ${model.deadCount} DEAD`
        : `${s.hitRatio}% HIT · ${model.dirtyCount} DIRTY · ${s.mvccPct}% UNDO`,
      pad + innerW - 12,
      p2Y + 18,
      compact ? innerW - 120 : undefined,
    );
    ctx.textAlign = 'left';

    // On desktop, InnoDB shows UNDO LOG side-by-side; on mobile (<500px), stack UNDO LOG cleanly below the grid!
    const sideUndoW = !isPg && !compact ? Math.min(185, Math.round(innerW * 0.27)) : 0;
    const bottomUndoH = !isPg && compact ? 34 : 0;
    const gridAvailW = innerW - 24 - (sideUndoW > 0 ? sideUndoW + 10 : 0);
    const cols = isPg ? (compact ? 24 : 30) : 24;
    const rows = isPg ? (compact ? 5 : 4) : 5;
    const cellGap = compact ? 2 : 3;
    const gridX = pad + 12;
    const gridY = p2Y + 28;
    const availH = midH - 46 - bottomUndoH;
    const cell = Math.max(
      5,
      Math.min(
        19,
        Math.floor((gridAvailW - (cols - 1) * cellGap) / cols),
        Math.floor((availH - (rows - 1) * cellGap) / rows),
      ),
    );
    const offsetX = gridX + Math.floor((gridAvailW - (cols * cell + (cols - 1) * cellGap)) / 2);

    for (let i = 0; i < TOTAL_PAGES; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cx = offsetX + c * (cell + cellGap);
      const cy = gridY + r * (cell + cellGap);
      const st = model.pages[i];
      const flash = model.pageFlash[i];

      let fill = t.cold;
      if (st === 'clean') fill = '#10b981';
      else if (st === 'dirty') fill = '#f59e0b';
      else if (st === 'dead') fill = isPg ? '#8b5cf6' : '#e11d48';
      if (flash > 0.1) {
        fill = model.crudMode === 'select' && !model.hasIndex && model.lookupKey === 'secondary' ? '#e11d48' : '#0ea5e9';
      }

      rr(cx, cy, cell, cell, 2.5);
      ctx.fillStyle = fill;
      ctx.globalAlpha = st === 'cold' && flash <= 0.1 ? 0.55 : 0.92;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (!isPg && sideUndoW > 0) {
      const ux = pad + innerW - 12 - sideUndoW;
      const uy = p2Y + 27;
      const uh = midH - 45;
      rr(ux, uy, sideUndoW, uh, 6);
      ctx.fillStyle = t.bg;
      ctx.fill();
      ctx.strokeStyle = s.mvccPct >= 18 ? '#e11d48' : '#8b5cf6';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#8b5cf6';
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('SEPARATE UNDO LOG', ux + 8, uy + 14, sideUndoW - 16);
      ctx.fillStyle = t.faint;
      ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('old row versions (off-page)', ux + 8, uy + 25, sideUndoW - 16);

      const uCols = 8;
      const uRows = 3;
      const uTotal = uCols * uRows;
      const filled = Math.min(uTotal, Math.round((s.mvccPct / 25) * uTotal));
      const uCell = Math.max(8, Math.min(14, Math.floor((sideUndoW - 16 - (uCols - 1) * 3) / uCols)));
      for (let i = 0; i < uTotal; i++) {
        const ur = Math.floor(i / uCols);
        const uc = i % uCols;
        rr(ux + 8 + uc * (uCell + 3), uy + 33 + ur * (uCell + 3), uCell, uCell, 2);
        ctx.fillStyle = i < filled ? '#8b5cf6' : t.cold;
        ctx.globalAlpha = i < filled ? 0.95 : 0.45;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (!isPg && bottomUndoH > 0) {
      const uy = p2Y + midH - 46;
      const uw = innerW - 24;
      rr(pad + 12, uy, uw, 24, 5);
      ctx.fillStyle = t.bg;
      ctx.fill();
      ctx.strokeStyle = s.mvccPct >= 18 ? '#e11d48' : '#8b5cf6';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = '#8b5cf6';
      ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('UNDO LOG:', pad + 18, uy + 15);
      const barX = pad + 76;
      const barW = uw - 84;
      rr(barX, uy + 8, barW, 8, 3);
      ctx.fillStyle = t.cold;
      ctx.fill();
      const fillW = Math.round(barW * Math.min(1, s.mvccPct / 25));
      if (fillW > 0) {
        rr(barX, uy + 8, fillW, 8, 3);
        ctx.fillStyle = s.mvccPct >= 25 ? '#e11d48' : '#8b5cf6';
        ctx.fill();
      }
    }

    ctx.font = `600 ${compact ? 8.5 : 9.5}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = t.faint;
    const legText = compact
      ? isPg
        ? 'Green=RAM · Amber=Dirty · Grey=Cold · Purple=Dead'
        : 'Green=RAM · Amber=Dirty · Grey=Cold · Undo=Off-page'
      : `Green = RAM Hit   ·   Amber = Dirty Page   ·   Grey = Disk Cold   ·   ${isPg ? 'Purple = Dead Tuple inside Heap (VACUUM)' : 'Red = Delete-Mark · Undo lives off-page (Purge)'}`;
    ctx.fillText(legText, pad + 12, p2Y + midH - 8, innerW - 24);

    // ── PANEL 03: WAL / REDO & MVCC TIMELINE ──
    const p3Y = p2Y + midH + gap;
    rr(pad, p3Y, innerW, botH, 9);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.strokeStyle = t.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = t.faint;
    ctx.font = `700 ${compact ? 9 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(
      compact
        ? isPg
          ? '03 · pg_wal & DEAD TUPLES'
          : '03 · REDO & UNDO LOG'
        : isPg
          ? '03 · LIVE pg_wal & DEAD TUPLES TIMELINE (AUTO CHECKPOINT @75% · VACUUM @25%)'
          : '03 · LIVE REDO LOG & UNDO LOG TIMELINE (AUTO CHECKPOINT @75% · PURGE @25%)',
      pad + 12,
      p3Y + 17,
      innerW - 24,
    );

    const chartX = pad + 12;
    const chartY = p3Y + 24;
    const chartW = innerW - 24;
    const chartH = Math.max(24, botH - 34);

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + chartH * 0.25);
    ctx.lineTo(chartX + chartW, chartY + chartH * 0.25);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(139, 92, 246, 0.35)';
    ctx.beginPath();
    ctx.moveTo(chartX, chartY + chartH * 0.75);
    ctx.lineTo(chartX + chartW, chartY + chartH * 0.75);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    model.history.forEach((pt, idx) => {
      const px = chartX + (idx / (HISTORY_LEN - 1)) * chartW;
      const py = chartY + chartH * (1 - Math.min(100, pt.walPct) / 100);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.strokeStyle = '#8b5cf6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    model.history.forEach((pt, idx) => {
      const px = chartX + (idx / (HISTORY_LEN - 1)) * chartW;
      const py = chartY + chartH * (1 - Math.min(100, pt.mvccPct) / 100);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    model.history.forEach((pt, idx) => {
      if (pt.event === 0) return;
      const px = chartX + (idx / (HISTORY_LEN - 1)) * chartW;
      ctx.strokeStyle = pt.event === 1 ? '#10b981' : '#0ea5e9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, chartY);
      ctx.lineTo(px, chartY + chartH);
      ctx.stroke();
    });
  };

  const syncHud = (): void => {
    const s = model.snapshot();
    const isPg = model.engine === 'postgres';
    const isPk = model.lookupKey === 'primary';
    const crudUp = model.crudMode.toUpperCase();

    setText('db-latency', model.lastLatencyMs === 0 ? 'idle' : `${model.lastLatencyMs}ms`);
    setText('db-ops-done', `done ${model.opsDone}`);
    setText('db-hit', `${s.hitRatio}%`);
    setText('db-ram-foot', `${model.ramMb} MB RAM`);
    setText('db-pages', String(model.lastPagesRead));
    setText('db-scan-type', model.lastScanLabel);
    setText('db-wal', `${s.walPct}%`);
    setText('db-wal-name', isPg ? 'pg_wal' : 'Redo Log');
    setText('db-mvcc', `${s.mvccPct}%`);
    setText('db-mvcc-foot', isPg ? 'Heap MVCC' : 'Undo Log');
    setText('db-status', s.status);
    setText('db-banner', model.banner);
    setText('db-engine-hint', isPg ? 'PostgreSQL 16' : 'MySQL 8 · InnoDB');
    setText('db-sql-engine', isPg ? 'PostgreSQL 16 · Heap + CTID' : 'MySQL InnoDB · Clustered PK');

    setText('db-exec-one-label', `▶ Run ${crudUp}`);
    setText('db-exec-burst-label', `🚀 Burst +30 ${crudUp}`);

    const mvccLabel = $('db-mvcc-label');
    if (mvccLabel) mvccLabel.innerHTML = isPg ? 'Dead Tuples <i>?</i>' : 'Undo Log <i>?</i>';

    const hitBar = $('db-hit-bar');
    if (hitBar) {
      hitBar.style.width = `${s.hitRatio}%`;
      hitBar.style.background = s.hitRatio < 65 ? '#e11d48' : s.hitRatio < 85 ? '#f59e0b' : '#10b981';
    }
    const walBar = $('db-wal-bar');
    if (walBar) {
      walBar.style.width = `${s.walPct}%`;
      walBar.style.background = s.walPct >= 65 ? '#f59e0b' : '#0ea5e9';
    }
    const mvccBar = $('db-mvcc-bar');
    if (mvccBar) {
      mvccBar.style.width = `${Math.min(100, s.mvccPct * 3)}%`;
      mvccBar.style.background = s.mvccPct >= 20 ? '#e11d48' : '#8b5cf6';
    }

    const statusEl = $('db-status');
    if (statusEl) statusEl.style.color = s.status === 'HEALTHY' ? '#10b981' : 'var(--accent)';

    if (ramSlider) ramSlider.value = String(model.ramMb);
    setText('db-ram-val', `${model.ramMb} MB`);
    if (qpsSlider) qpsSlider.value = String(model.autoQps);
    setText('db-qps-val', `${model.autoQps} q/s`);

    crudBtns.forEach((b) => {
      const active = b.dataset.dbCrud === model.crudMode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    engineBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.dbEngine === model.engine));
    keyBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.dbKey === model.lookupKey));
    toggleBtns.forEach((b) => {
      const k = b.dataset.dbToggle;
      const on = k === 'index' ? model.hasIndex : k === 'auto' ? model.autoWorkload : model.longRunningTx;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });

    const vacInd = $('db-ind-vac');
    const vacName = $('db-ind-vac-name');
    const vacPill = $('db-ind-vac-pill');
    if (vacInd && vacName && vacPill) {
      vacName.textContent = isPg ? '🧹 Auto VACUUM' : '🧹 Auto Purge';
      if (model.longRunningTx && s.mvccPct >= 25) {
        vacInd.dataset.state = 'blocked';
        vacPill.textContent = 'BLOCKED BY TX';
      } else if (model.vacuumFlash > 0.08) {
        vacInd.dataset.state = 'vacuum';
        vacPill.textContent = isPg ? 'VACUUMED!' : 'PURGED!';
      } else if (s.mvccPct >= 18) {
        vacInd.dataset.state = 'warn';
        vacPill.textContent = `${s.mvccPct}% / 25%`;
      } else {
        vacInd.dataset.state = 'idle';
        vacPill.textContent = model.vacuumCount > 0 ? `AUTO (${model.vacuumCount})` : 'STANDBY';
      }
    }

    const chkInd = $('db-ind-chk');
    const chkPill = $('db-ind-chk-pill');
    if (chkInd && chkPill) {
      if (model.checkpointFlash > 0.08) {
        chkInd.dataset.state = 'checkpoint';
        chkPill.textContent = 'FLUSHED!';
      } else if (s.walPct >= 55) {
        chkInd.dataset.state = 'warn';
        chkPill.textContent = `${s.walPct}% / 75%`;
      } else {
        chkInd.dataset.state = 'idle';
        chkPill.textContent = model.checkpointCount > 0 ? `AUTO (${model.checkpointCount})` : 'CLEAN';
      }
    }

    root.dataset.state = paused ? 'paused' : 'running';
    root.dataset.alert = String(s.status !== 'HEALTHY');
    if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (speedBtn) {
      speedBtn.textContent = `${speedMult}×`;
      speedBtn.dataset.active = String(speedMult > 1);
    }

    // Render properly indented, syntax-highlighted multi-line SQL (IDE / DataGrip style)
    const sqlBody = $('db-sql-body');
    if (sqlBody) {
      type SqlRow = { code: string; annot?: string; tone?: 'none' | 'ok' | 'warn' | 'danger' };
      const highlightSql = (raw: string): string => {
        const esc = raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const cmtIdx = esc.indexOf('--');
        const mainPart = cmtIdx >= 0 ? esc.slice(0, cmtIdx) : esc;
        const cmtPart = cmtIdx >= 0 ? `<span class="db-cmt">${esc.slice(cmtIdx)}</span>` : '';
        const styled = mainPart
          .replace(/'[^']*'/g, (m) => `<span class="db-str">${m}</span>`)
          .replace(/\b(SUM|COUNT|ROW_NUMBER|NOW|VALUES|LAST_INSERT_ID)\b/g, '<span class="db-fn">$1</span>')
          .replace(
            /\b(WITH|AS|MATERIALIZED|SELECT|FROM|JOIN|ON|WHERE|AND|EXISTS|NOT|IS|DISTINCT|FILTER|CASE|WHEN|THEN|ELSE|END|GROUP|BY|HAVING|UNION|ORDER|DESC|NULLS|LAST|LIMIT|INSERT|INTO|DEFAULT|CONFLICT|DO|UPDATE|SET|DUPLICATE|KEY|RETURNING|DELETE|USING|OVER|PARTITION|INTERVAL|DAY|IN|TRUE)\b/g,
            '<span class="db-kw">$1</span>',
          )
          .replace(/\b(\d+)\b/g, '<span class="db-num">$1</span>');
        return styled + cmtPart;
      };

      let rows: SqlRow[] = [];
      if (model.crudMode === 'insert') {
        rows = [
          { code: 'WITH staged AS (', annot: '→ CTE staging batch' },
          { code: '  SELECT user_id, total_cents FROM cart_items WHERE checked_out = TRUE' },
          { code: ')' },
          { code: 'INSERT INTO orders (id, user_id, status, total_cents, created_at)', annot: isPg ? '→ append pg_wal first' : '→ append Redo Log first' },
          { code: "SELECT DEFAULT, user_id, 'PENDING', total_cents, NOW()", tone: 'ok', annot: isPg ? '→ Heap append (xmin=tx)' : '→ Clustered PK leaf insert' },
          { code: 'FROM   staged' },
          {
            code: isPg
              ? 'ON CONFLICT (id) DO UPDATE SET total_cents = EXCLUDED.total_cents'
              : 'ON DUPLICATE KEY UPDATE total_cents = VALUES(total_cents)',
            annot: isPg ? '→ unique B-Tree probe' : '→ Change Buffer updates idx',
          },
          {
            code: isPg ? 'RETURNING id, created_at;' : '; -- SELECT LAST_INSERT_ID();',
            tone: model.checkpointFlash > 0.15 ? 'ok' : 'none',
            annot: model.checkpointFlash > 0.15 ? '← Auto Checkpoint flushed!' : `→ WAL ${s.walPct}% · Dirty in RAM`,
          },
        ];
      } else if (model.crudMode === 'update') {
        rows = [
          { code: 'UPDATE orders o', annot: isPg ? '→ pg_wal + Dirty Page' : '→ Redo Log + Dirty Page' },
          { code: "SET    status = 'PAID', paid_at = NOW(), discount = u.tier_discount", tone: 'warn', annot: isPg ? '→ COW new Heap tuple' : '→ in-place PK overwrite' },
          {
            code: isPg ? 'FROM   users u' : 'JOIN   users u ON u.id = o.user_id',
            annot: isPg ? '→ Nested Loop Join' : '→ Sec → PK Double Lookup',
          },
          {
            code: isPg ? "WHERE  u.id = o.user_id AND o.user_id = 42 AND o.status = 'PENDING'" : "WHERE  o.user_id = 42 AND o.status = 'PENDING'",
            tone: !model.hasIndex ? 'danger' : 'none',
            annot: !model.hasIndex ? '← Seq Scan (no idx_user_id!)' : '→ idx_user_id lookup',
          },
          { code: '  AND  EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.ok)', annot: '→ Semi-Join payment check' },
          { code: isPg ? "  AND  o.created_at >= NOW() - INTERVAL '1 day'" : '  AND  o.created_at >= NOW() - INTERVAL 1 DAY' },
          {
            code: isPg ? 'RETURNING o.id, o.status;' : '; -- old row version pushed to Undo Log',
            tone: model.vacuumFlash > 0.15 ? 'ok' : s.mvccPct >= 18 ? 'warn' : 'none',
            annot: model.vacuumFlash > 0.15 ? (isPg ? '← Auto VACUUM swept!' : '← Auto Purge cleaned!') : isPg ? `→ Dead Tuple (${s.mvccPct}% / 25%)` : `→ Undo Log (${s.mvccPct}% / 25%)`,
          },
        ];
      } else if (model.crudMode === 'delete') {
        rows = [
          { code: 'WITH stale_ids AS (', annot: '→ CTE expired batch' },
          { code: "  SELECT o.id FROM orders o WHERE o.status = 'CANCELLED'" },
          { code: isPg ? "    AND  o.created_at < NOW() - INTERVAL '30 days'" : '    AND  o.created_at < NOW() - INTERVAL 30 DAY' },
          { code: '    AND  NOT EXISTS (SELECT 1 FROM refunds r WHERE r.order_id = o.id)', annot: '→ Anti-Join skips refunded' },
          { code: '  LIMIT  500' },
          { code: ')' },
          { code: 'DELETE FROM orders o', tone: 'danger', annot: isPg ? '→ stamp xmax (NOT erased!)' : '→ Delete-Mark bit = 1' },
          { code: isPg ? 'USING  stale_ids s WHERE o.id = s.id' : 'WHERE  o.id IN (SELECT id FROM stale_ids)', annot: '→ old snapshots still see rows' },
          {
            code: isPg ? 'RETURNING o.id;' : '; -- Auto Purge unlinks slots later',
            tone: model.vacuumFlash > 0.15 ? 'ok' : s.mvccPct >= 18 ? 'warn' : 'none',
            annot: model.vacuumFlash > 0.15 ? (isPg ? '← Auto VACUUM freed space!' : '← Auto Purge freed slots!') : isPg ? `→ ${s.mvccPct}% Dead Tuples` : `→ ${s.mvccPct}% Undo Log`,
          },
        ];
      } else {
        const seq = !isPk && !model.hasIndex;
        rows = isPg
          ? [
              { code: 'WITH top_products AS MATERIALIZED (', annot: '→ PG CTE barrier (materialized)' },
              { code: '  SELECT   product_id, SUM(qty) AS sold' },
              { code: '  FROM     order_items' },
              { code: '  GROUP BY product_id HAVING SUM(qty) > 500' },
              { code: ')' },
              { code: 'SELECT   c.name,' },
              { code: "         SUM(oi.qty * oi.price) FILTER (WHERE o.status = 'PAID') AS rev,", annot: '→ PG FILTER (WHERE)' },
              { code: '         ROW_NUMBER() OVER (PARTITION BY c.country ORDER BY 2 DESC) AS rn', annot: '→ Window (after HAVING)' },
              { code: 'FROM     orders o', tone: seq ? 'warn' : 'none', annot: seq ? '→ 4× Hash Join (work_mem!)' : '→ 4-table Join pipeline' },
              { code: 'JOIN     order_items oi   ON oi.order_id   = o.id' },
              { code: 'JOIN     top_products tp  ON tp.product_id = oi.product_id' },
              { code: 'JOIN     customers c      ON c.id          = o.customer_id' },
              {
                code: isPk
                  ? "WHERE    c.country = 'VN' AND o.id = 101 AND o.status IS DISTINCT FROM 'CANCELLED'"
                  : "WHERE    c.country = 'VN' AND o.user_id = 42 AND o.status IS DISTINCT FROM 'CANCELLED'",
                tone: seq ? 'danger' : 'ok',
                annot: seq ? '← SEQ SCAN! 120 pages' : '→ PG IS DISTINCT FROM + B-Tree/CTID',
              },
              { code: '  AND    EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = o.id AND r.rating >= 4)', annot: '→ Semi-Join EXISTS' },
              { code: 'GROUP BY c.name, c.country', annot: '→ HashAggregate' },
              { code: 'HAVING   SUM(oi.qty * oi.price) > 1000000 AND COUNT(*) > 3' },
              { code: "UNION    SELECT '— (no segment)', 0, 0", annot: '→ UNION dedup Sort/Hash' },
              {
                code: 'ORDER BY rev DESC NULLS LAST LIMIT 10;',
                tone: s.hitRatio < 65 ? 'danger' : 'none',
                annot: s.hitRatio < 65 ? `← DISK THRASH (${s.hitRatio}% hit)` : `→ PG NULLS LAST (${s.hitRatio}% hit)`,
              },
            ]
          : [
              { code: 'WITH top_products AS (', annot: '→ MySQL 8 CTE (derived merge)' },
              { code: '  SELECT   product_id, SUM(qty) AS sold' },
              { code: '  FROM     `order_items`' },
              { code: '  GROUP BY product_id HAVING SUM(qty) > 500' },
              { code: ')' },
              { code: 'SELECT   c.name,' },
              { code: "         SUM(CASE WHEN o.status = 'PAID' THEN oi.qty * oi.price ELSE 0 END) AS rev,", annot: '→ MySQL CASE (no FILTER)' },
              { code: '         ROW_NUMBER() OVER (PARTITION BY c.country ORDER BY 2 DESC) AS rn', annot: '→ Window (after HAVING)' },
              { code: 'FROM     `orders` o', tone: seq ? 'warn' : 'none', annot: seq ? '→ 4× Hash Join (buffer!)' : '→ Clustered PK table scan/join' },
              { code: 'JOIN     `order_items` oi  ON oi.order_id   = o.id' },
              { code: 'JOIN     top_products tp   ON tp.product_id = oi.product_id' },
              { code: 'JOIN     `customers` c     ON c.id          = o.customer_id' },
              {
                code: isPk
                  ? "WHERE    c.country = 'VN' AND o.id = 101 AND NOT (o.status <=> 'CANCELLED')"
                  : "WHERE    c.country = 'VN' AND o.user_id = 42 AND NOT (o.status <=> 'CANCELLED')",
                tone: seq ? 'danger' : !isPk ? 'warn' : 'ok',
                annot: seq ? '← SEQ SCAN! 120 pages' : isPk ? '→ Clustered PK inline (0 Heap hops!)' : '→ MySQL <=> + Double Lookup (Sec→PK)',
              },
              { code: '  AND    EXISTS (SELECT 1 FROM `reviews` r WHERE r.order_id = o.id AND r.rating >= 4)', annot: '→ Semi-Join EXISTS' },
              { code: 'GROUP BY c.name, c.country', annot: '→ Temp Table / Filesort' },
              { code: 'HAVING   SUM(oi.qty * oi.price) > 1000000 AND COUNT(*) > 3' },
              { code: "UNION    SELECT '— (no segment)', 0, 0", annot: '→ UNION dedup Temp Table' },
              {
                code: 'ORDER BY rev IS NULL, rev DESC LIMIT 10;',
                tone: s.hitRatio < 65 ? 'danger' : 'none',
                annot: s.hitRatio < 65 ? `← DISK THRASH (${s.hitRatio}% hit)` : `→ MySQL NULL-last idiom (${s.hitRatio}% hit)`,
              },
            ];
      }

      const key = `${model.crudMode}|${model.engine}|${model.lookupKey}|${model.hasIndex}|${s.hitRatio}|${s.walPct}|${s.mvccPct}|${model.vacuumFlash > 0.15}|${model.checkpointFlash > 0.15}`;
      if (sqlBody.dataset.renderKey !== key) {
        sqlBody.dataset.renderKey = key;
        sqlBody.innerHTML = rows
          .map(
            (r, i) =>
              `<div class="db-code-line" data-tone="${r.tone ?? 'none'}"><span class="db-ln">${i + 1}</span><code>${highlightSql(r.code)}</code>${r.annot ? `<span class="db-annot">${r.annot}</span>` : ''}</div>`,
          )
          .join('');
      }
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
        model.applyPreset(btn.dataset.dbPreset ?? 'pg-btree');
        syncHud();
      },
      { signal },
    ),
  );

  root.querySelectorAll<HTMLButtonElement>('[data-db-exp]').forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        const id = btn.dataset.dbExp ?? 'pg-btree';
        presetBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.dbPreset === id));
        model.applyPreset(id);
        syncHud();
        root.querySelector('.db-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      { signal },
    ),
  );

  crudBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.crudMode = (b.dataset.dbCrud as CrudMode) || 'select';
        model.banner = `Switched SQL mode to ${model.crudMode.toUpperCase()} — click "Run ${model.crudMode.toUpperCase()}" to execute.`;
        syncHud();
      },
      { signal },
    ),
  );

  engineBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.engine = b.dataset.dbEngine === 'innodb' ? 'innodb' : 'postgres';
        if (model.engine === 'innodb') {
          // InnoDB keeps old MVCC versions in the separate Undo Log, not as in-page dead tuples
          for (let i = 0; i < TOTAL_PAGES; i++) {
            if (model.pages[i] === 'dead') model.pages[i] = 'clean';
          }
        }
        model.banner =
          model.engine === 'innodb'
            ? 'Switched to MySQL InnoDB — Clustered PK (16KB) + Separate Undo Log + <=> / CASE syntax.'
            : 'Switched to PostgreSQL 16 — Heap (8KB) + CTID + Dead Tuples + FILTER / IS DISTINCT FROM syntax.';
        syncHud();
      },
      { signal },
    ),
  );

  keyBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        model.lookupKey = b.dataset.dbKey === 'primary' ? 'primary' : 'secondary';
        model.banner =
          model.lookupKey === 'primary'
            ? 'Lookup key switched to Primary Key (id = 101).'
            : 'Lookup key switched to Secondary Index (user_id = 42).';
        syncHud();
      },
      { signal },
    ),
  );

  $('db-exec-one')?.addEventListener('click', () => { clearPresets(); model.execute(1); syncHud(); }, { signal });
  $('db-exec-burst')?.addEventListener('click', () => { clearPresets(); model.execute(30); syncHud(); }, { signal });

  toggleBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        const k = b.dataset.dbToggle;
        if (k === 'index') {
          model.hasIndex = !model.hasIndex;
          model.banner = model.hasIndex
            ? 'B-Tree Index (idx_user_id) ON — SELECT jumps in 3–6 hops.'
            : 'B-Tree Index OFF — run SELECT to see a 120-page Seq Scan!';
        } else if (k === 'auto') {
          model.autoWorkload = !model.autoWorkload;
          if (!model.autoWorkload) model.autoAcc = 0;
          model.banner = model.autoWorkload
            ? `Continuous ${model.crudMode.toUpperCase()} workload ON (${model.autoQps} q/s).`
            : 'Continuous workload OFF — use SQL Trigger buttons above.';
        } else if (k === 'longtx') {
          model.longRunningTx = !model.longRunningTx;
          model.banner = model.longRunningTx
            ? `⏳ Long-Running Tx ON — old snapshot holds MVCC horizon, blocking ${model.engine === 'postgres' ? 'Auto VACUUM' : 'Auto Purge'}!`
            : `✓ Long-Running Tx committed — ${model.engine === 'postgres' ? 'Auto VACUUM' : 'Auto Purge'} unblocked!`;
        }
        syncHud();
      },
      { signal },
    ),
  );

  ramSlider?.addEventListener(
    'input',
    () => {
      clearPresets();
      const v = Number(ramSlider.value);
      model.applyRamSize(Number.isFinite(v) ? v : 128);
      syncHud();
    },
    { signal },
  );

  qpsSlider?.addEventListener(
    'input',
    () => {
      clearPresets();
      const v = Number(qpsSlider.value);
      model.autoQps = Number.isFinite(v) ? v : 40;
      syncHud();
    },
    { signal },
  );

  pauseBtn?.addEventListener('click', () => { paused = !paused; if (!paused) last = performance.now(); syncHud(); }, { signal });
  speedBtn?.addEventListener('click', () => { speedMult = speedMult === 1 ? 2 : 1; syncHud(); }, { signal });
  $('db-reset')?.addEventListener('click', () => { clearPresets(); model.resetIdle(); syncHud(); }, { signal });

  syncHud();
  raf = requestAnimationFrame(frame);

  teardown = () => {
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    controller.abort();
  };
}

initDbLab();
document.addEventListener('astro:page-load', initDbLab);
document.addEventListener('astro:before-swap', stopLab);
