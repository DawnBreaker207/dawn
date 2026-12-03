// Load Balancer Simulator powered by Dawn Blog's 2.5D Isometric StageEngine.
// Dynamically builds StageScene graphs obeying docs/agents/simulator.md geometry rules
// (D >= 140px between all nodes, zero dogleg links, s >= 4.8 / h >= 54, sub <= 14 chars).

import { StageEngine, type EntityProps, type FlowSpec, type LinkSpec, type StageScene } from '@/lib/simulator/stage';
import {
  DEAD_STATE,
  fromScreen,
  makeBalancer,
  makeBlock,
  makeCool,
  makeCrowd,
  makeHot,
  makeLink,
} from '@/lib/simulator/scene-builders';

export {};

interface NodeState {
  index: number;
  alive: boolean;
}

const MAX_SERVERS = 6;
const SPIKE_MULT = 2.5;
const DDOS_BOT_RPS = 25;
const CACHE_HIT_RATE = 0.45;
const LIMITER_BLOCK_RATE = 0.85;

const POS_WAF = fromScreen(-250, 28);
const POS_LB = fromScreen(-60, 28);
const POS_CACHE = fromScreen(-60, -145);

/** Computes staggered arc positions (D >= 140px) so LB -> server links never pass through other nodes. */
function computeServerPositions(count: number): Array<{ x: number; y: number }> {
  if (count === 1) return [fromScreen(140, 28)];
  if (count === 2) return [fromScreen(140, -52), fromScreen(140, 108)];
  if (count === 3) return [fromScreen(145, -120), fromScreen(165, 28), fromScreen(145, 176)];
  if (count === 4) {
    return [
      fromScreen(125, -135),
      fromScreen(155, -20),
      fromScreen(155, 105),
      fromScreen(125, 220),
    ];
  }
  // 5–6 nodes: staggered 2-column fan so every link from LB has a clear lane
  const fan: Array<{ x: number; y: number }> = [
    fromScreen(135, -135),
    fromScreen(135, 28),
    fromScreen(135, 190),
    fromScreen(295, -205),
    fromScreen(295, -52),
    fromScreen(295, 112),
  ];
  return fan.slice(0, count);
}

class SandboxModel {
  nodes: NodeState[] = [
    { index: 0, alive: true },
    { index: 1, alive: true },
  ];
  nodeCapacity = 4;
  cache = false;
  leastConn = false;
  healthChecks = false;
  limiter = false;

  baseRps = 6;
  readRatio = 0.7;
  spike = false;
  ddos = false;
  slowNode = false;

  // Live observability counters
  ok = 0;
  dropped = 0;
  blocked = 0;
  cacheHits = 0;
  latencyMs = 42;
  banner = 'Live 2.5D simulator — toggle nodes, caching, health checks, or chaos below.';

  setNodeCount(count: number): void {
    const target = Math.max(1, Math.min(MAX_SERVERS, count));
    while (this.nodes.length < target) {
      this.nodes.push({ index: this.nodes.length, alive: true });
    }
    while (this.nodes.length > target) {
      this.nodes.pop();
    }
  }

  killNode(): void {
    const alive = this.nodes.filter((n) => n.alive);
    if (alive.length === 0) return;
    const victim = alive[alive.length - 1];
    victim.alive = false;
    this.banner = this.healthChecks
      ? `node-0${victim.index + 1} crashed — Health Checks draining traffic around it.`
      : `node-0${victim.index + 1} crashed — Health Checks OFF, LB still routing to dead node!`;
  }

  reviveAll(): void {
    const dead = this.nodes.filter((n) => !n.alive);
    if (dead.length === 0) return;
    for (const n of dead) n.alive = true;
    this.banner = `Recovered ${dead.length} ${dead.length === 1 ? 'node' : 'nodes'} — full compute pool online.`;
  }

  toggleNode(index: number): void {
    const n = this.nodes[index];
    if (!n) return;
    n.alive = !n.alive;
    this.banner = n.alive
      ? `node-0${index + 1} recovered and rejoined the pool.`
      : this.healthChecks
        ? `node-0${index + 1} crashed — Health Checks draining traffic around it.`
        : `node-0${index + 1} crashed — Health Checks OFF, traffic still routed to it!`;
  }

  resetStats(): void {
    this.ok = 0;
    this.dropped = 0;
    this.blocked = 0;
    this.cacheHits = 0;
  }

  applyPreset(id: string): void {
    this.resetStats();
    this.spike = false;
    this.ddos = false;
    this.slowNode = false;
    if (id === 'normal') {
      this.baseRps = 6;
      this.readRatio = 0.7;
      this.setNodeCount(2);
      this.nodeCapacity = 4;
      this.leastConn = false;
      this.cache = false;
      this.healthChecks = false;
      this.limiter = false;
      for (const n of this.nodes) n.alive = true;
      this.banner = 'Preset: Normal traffic (6 req/s on 2 nodes · 8/s cap). Drag RPS up or trigger chaos!';
    } else if (id === 'spike') {
      this.baseRps = 12;
      this.readRatio = 0.8;
      this.spike = true;
      this.setNodeCount(2);
      this.nodeCapacity = 4;
      this.leastConn = false;
      this.cache = false;
      this.healthChecks = true;
      this.limiter = false;
      for (const n of this.nodes) n.alive = true;
      this.banner = 'Preset: Flash Sale (30 req/s) — nodes overloaded! Scale out or enable Redis Cache.';
    } else if (id === 'crash') {
      this.baseRps = 14;
      this.readRatio = 0.7;
      this.setNodeCount(3);
      this.nodeCapacity = 6;
      this.leastConn = false;
      this.cache = false;
      this.healthChecks = false;
      this.limiter = false;
      for (const n of this.nodes) n.alive = true;
      this.nodes[2].alive = false;
      this.banner = 'Preset: node-03 is DOWN with Health Checks OFF — flip Health Checks ON to recover.';
    } else if (id === 'ddos') {
      this.baseRps = 12;
      this.readRatio = 0.7;
      this.ddos = true;
      this.setNodeCount(3);
      this.nodeCapacity = 6;
      this.leastConn = true;
      this.cache = false;
      this.healthChecks = true;
      this.limiter = false;
      for (const n of this.nodes) n.alive = true;
      this.banner = 'Preset: DDoS Bot Flood (+25 bot/s) — enable WAF / Rate Limit to shed bots at edge!';
    }
  }

  /** Instantaneous steady-state traffic & capacity metrics for both KPIs and 2.5D visual heat. */
  snapshot(): {
    goodRps: number;
    botRps: number;
    blockedRps: number;
    cacheHitRps: number;
    computeGoodRps: number;
    computeBotRps: number;
    aliveCount: number;
    totalCap: number;
    perNodeLoad: number[];
    dropRps: number;
    servedRps: number;
    successPct: number;
    latencyMs: number;
  } {
    const goodRps = this.baseRps * (this.spike ? SPIKE_MULT : 1);
    const botRps = this.ddos ? DDOS_BOT_RPS : 0;
    const blockedRps = this.limiter ? botRps * LIMITER_BLOCK_RATE : 0;
    const leakingBotRps = botRps - blockedRps;

    const cacheHitRps = this.cache ? goodRps * this.readRatio * CACHE_HIT_RATE : 0;
    const computeGoodRps = goodRps - cacheHitRps;
    const computeBotRps = leakingBotRps;
    const totalToPool = computeGoodRps + computeBotRps;

    const aliveNodes = this.nodes.filter((n) => n.alive);
    const aliveCount = aliveNodes.length;
    const effCapOf = (idx: number): number =>
      this.slowNode && idx === 0 ? this.nodeCapacity / 3 : this.nodeCapacity;
    const totalCap = aliveNodes.reduce((sum, n) => sum + effCapOf(n.index), 0);

    // Routing share per node:
    // - Health Checks OFF: balancer routes to all nodes (dead nodes drop 100%).
    // - Least Conn ON: traffic distributes proportionally to each node's effective capacity
    //   (automatically relieving a slow straggler node).
    // - Round Robin: equal share per routed node (slow node gets overloaded first!).
    const routedNodes = this.healthChecks ? aliveNodes : this.nodes;
    const routedCount = routedNodes.length;
    const routedWeightSum = routedNodes.reduce(
      (sum, n) => sum + (n.alive ? effCapOf(n.index) : this.nodeCapacity),
      0,
    );

    let dropRps = 0;
    const perNodeLoad: number[] = this.nodes.map((node, idx) => {
      if (routedCount === 0) return 0;
      if (this.healthChecks && !node.alive) return 0;

      const cap = effCapOf(idx);
      const share = this.leastConn
        ? totalToPool * ((node.alive ? cap : this.nodeCapacity) / Math.max(1, routedWeightSum))
        : (totalToPool / routedCount) * (0.94 + (idx % 3) * 0.06);
      const goodShare = totalToPool > 0 ? share * (computeGoodRps / totalToPool) : 0;

      if (!node.alive) {
        dropRps += goodShare;
        return 1;
      }
      const util = share / cap;
      if (util > 1) {
        const overflowRatio = (util - 1) / util;
        dropRps += goodShare * overflowRatio;
      }
      return Math.min(1.2, util);
    });

    if (routedCount === 0) dropRps = computeGoodRps;

    const servedRps = Math.max(0, goodRps - dropRps);
    const successPct = goodRps > 0 ? Math.max(0, Math.min(100, Math.round((servedRps / goodRps) * 100))) : 100;

    const maxAliveUtil = this.nodes.reduce((m, n, i) => (n.alive ? Math.max(m, perNodeLoad[i] ?? 0) : m), 0);
    const baseLatency = this.cache ? 28 : 42;
    const queuePenalty = maxAliveUtil > 0.95 ? 820 : maxAliveUtil > 0.7 ? Math.round((maxAliveUtil - 0.5) * 650) : Math.round(maxAliveUtil * 90);
    const latencyMs = aliveCount === 0 && !this.cache ? 0 : baseLatency + queuePenalty;

    return {
      goodRps,
      botRps,
      blockedRps,
      cacheHitRps,
      computeGoodRps,
      computeBotRps,
      aliveCount,
      totalCap,
      perNodeLoad,
      dropRps,
      servedRps,
      successPct,
      latencyMs,
    };
  }

  tickStats(dt: number): void {
    const s = this.snapshot();
    this.ok += s.servedRps * dt;
    this.dropped += s.dropRps * dt;
    this.blocked += s.blockedRps * dt;
    this.cacheHits += s.cacheHitRps * dt;
    this.latencyMs = s.latencyMs;
  }

  isAlertActive(): boolean {
    const s = this.snapshot();
    return this.ddos || this.spike || this.slowNode || s.aliveCount < this.nodes.length || s.successPct < 90;
  }

  /** Builds a standards-compliant 2.5D StageScene reflecting the current sandbox topology. */
  buildScene(): StageScene {
    const snap = this.snapshot();
    const totalIngress = Math.round(snap.goodRps + snap.botRps);
    const clientLabel = this.ddos
      ? `${totalIngress} req/s · DDoS`
      : this.spike
        ? `${totalIngress} req/s · Spike`
        : `${totalIngress} req/s`;

    const entities: Record<string, EntityProps> = {
      users: makeCrowd({ x0: -18, x1: -13, y0: -20, y1: -15 }, this.ddos || this.spike ? 16 : 11, clientLabel),
      lb: makeBalancer(POS_LB.x, POS_LB.y, {
        s: 5.2,
        h: 56,
        sub: this.leastConn ? 'least conn' : 'round robin',
        tags: this.healthChecks
          ? [{ text: 'HC ON', tone: 'green' }]
          : [{ text: 'HC OFF', tone: 'gray' }],
      }),
    };

    const links: Record<string, LinkSpec> = {};
    const flows: FlowSpec[] = [];

    // Edge WAF / Rate Limiter
    if (this.limiter) {
      entities.waf = makeBlock(POS_WAF.x, POS_WAF.y, {
        color: 'purple',
        glyph: 'shield',
        label: ['WAF / RL'],
        sub: this.ddos ? '85% blocked' : 'edge active',
        s: 4.8,
        h: 54,
      });
      links.uw = makeLink('users', 'waf', ['users', 'waf']);
      links.wl = makeLink('waf', 'lb', ['waf', 'lb']);
    } else {
      links.ul = makeLink('users', 'lb', ['users', 'lb']);
    }

    // Redis Cache
    if (this.cache) {
      entities.cache = makeBlock(POS_CACHE.x, POS_CACHE.y, {
        color: 'green',
        glyph: 'zap',
        label: ['Redis', 'Cache'],
        sub: '45% read hit',
        s: 4.8,
        h: 54,
      });
      links.lc = makeLink('lb', 'cache', ['lb', 'cache'], { heads: 'both' });
    }

    // Compute Pool Servers (1..6)
    const positions = computeServerPositions(this.nodes.length);
    const activeLinkIds: string[] = [];
    const deadLinkIds: string[] = [];

    this.nodes.forEach((node, idx) => {
      const id = `s${idx}`;
      const pos = positions[idx];
      const util = snap.perNodeLoad[idx] ?? 0;
      const pct = Math.min(100, Math.round(util * 100));

      if (!node.alive) {
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`node-0${idx + 1}`],
          sub: 'DOWN',
          s: 4.8,
          h: 54,
          ...DEAD_STATE,
          tags: [{ text: 'CRASHED', tone: 'red' }],
        });
      } else {
        const isSlow = this.slowNode && idx === 0;
        const capText = isSlow ? `${(this.nodeCapacity / 3).toFixed(1)}/s` : `${this.nodeCapacity}/s`;
        const heat = util >= 0.85 ? makeHot(Math.min(1, util)) : makeCool(util);
        const tags: Array<{ text: string; tone: string }> = [];
        if (isSlow) tags.push({ text: 'SLOW 3×', tone: 'amber' });
        if (util > 1) tags.push({ text: '503 DROP', tone: 'red' });
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`node-0${idx + 1}`],
          sub: `${pct}% · ${capText}`,
          s: 4.8,
          h: 54,
          ...heat,
          ...(tags.length > 0 ? { tags } : {}),
        });
      }

      const linkId = `ls${idx}`;
      const skipped = !node.alive && this.healthChecks;
      const failing = (!node.alive && !this.healthChecks) || (node.alive && util > 1);
      links[linkId] = makeLink('lb', id, ['lb', id], {
        ...(skipped ? { style: 'dashed', muted: true } : {}),
        ...(failing ? { fail: !node.alive ? 0.95 : Math.min(0.75, (util - 1) / util + 0.15) } : {}),
      });

      if (!skipped) {
        if (node.alive) activeLinkIds.push(linkId);
        else deadLinkIds.push(linkId);
      }
    });

    // Dynamic packet flows
    const entryLinks = this.limiter ? ['uw', 'wl'] : ['ul'];
    const targetPool = [...activeLinkIds, ...deadLinkIds];
    const reqRate = Math.max(2.6, Math.min(12, snap.goodRps / 2.2));

    if (targetPool.length > 0) {
      flows.push({
        route: [...entryLinks, targetPool],
        pick: 'rr',
        rate: reqRate,
      });
    } else {
      flows.push({
        route: entryLinks,
        rate: reqRate,
        kind: 'fail',
      });
    }

    if (this.cache && snap.cacheHitRps > 0.5) {
      flows.push({
        route: [...entryLinks, 'lc'],
        rate: Math.max(1.2, Math.min(5, snap.cacheHitRps / 3)),
        kind: 'res',
      });
    }

    if (this.ddos) {
      if (this.limiter) {
        // Most bots stop at WAF; a small trickle leaks through
        flows.push({ route: ['uw'], rate: 6.5, kind: 'attack' });
        if (targetPool.length > 0) {
          flows.push({ route: ['wl', targetPool], pick: 'rr', rate: 1.2, kind: 'attack' });
        }
      } else if (targetPool.length > 0) {
        flows.push({ route: ['ul', targetPool], pick: 'rr', rate: 6.5, kind: 'attack' });
      }
    }

    if (this.healthChecks && activeLinkIds.length > 0) {
      flows.push({
        route: [activeLinkIds],
        pick: 'rr',
        rate: 1.2,
        kind: 'ping',
      });
    }

    return { entities, links, flows };
  }
}

let teardown: (() => void) | null = null;

function stopLab(): void {
  teardown?.();
  teardown = null;
}

function initLab(): void {
  stopLab();
  const root = document.getElementById('lbd-root');
  const stageHost = document.getElementById('lbd-canvas');
  if (!root || !stageHost) return;

  stageHost.innerHTML = '';
  const model = new SandboxModel();
  const engine = new StageEngine(stageHost);
  const controller = new AbortController();
  const { signal } = controller;

  const $ = (id: string): HTMLElement | null => document.getElementById(id);
  const fitBtn = $('lbd-fit');
  const pauseBtn = $('lbd-pause');
  const speedBtn = $('lbd-speed');
  const rpsSlider = $('lbd-rps-slider') as HTMLInputElement | null;
  const readSlider = $('lbd-read-slider') as HTMLInputElement | null;
  const nodeMinusBtn = $('lbd-node-minus') as HTMLButtonElement | null;
  const nodePlusBtn = $('lbd-node-plus') as HTMLButtonElement | null;
  const nodePillsEl = $('lbd-node-pills');
  const killBtn = $('lbd-kill-node') as HTMLButtonElement | null;
  const reviveBtn = $('lbd-revive-all') as HTMLButtonElement | null;
  const presetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-lbd-preset]'));
  const capBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lbd-cap]'));
  const algoBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lbd-algo]'));
  const toggleBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lbd-toggle]'));
  const chaosBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-lbd-chaos]'));

  let speedMult = 1;
  let paused = false;

  engine.onView = (zoomed: boolean) => {
    if (fitBtn) fitBtn.classList.toggle('hidden', !zoomed);
  };

  const setText = (id: string, text: string): void => {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  };

  const syncHud = (): void => {
    const snap = model.snapshot();
    setText('lbd-rps', `${Math.round(snap.goodRps + snap.botRps)}/s`);
    setText('lbd-bot-rps', `Bots: ${Math.round(snap.botRps)}/s`);
    setText('lbd-cap', `${snap.totalCap.toFixed(1)}/s`);
    setText('lbd-nodes-foot', `${snap.aliveCount}/${model.nodes.length} nodes up`);
    setText('lbd-success-rate', `${snap.successPct}%`);
    setText('lbd-drop', String(Math.floor(model.dropped)));
    setText('lbd-ok-foot', `Served: ${Math.floor(model.ok)}`);
    setText('lbd-blocked', String(Math.floor(model.blocked)));
    setText('lbd-cache-foot', `Cache hits: ${Math.floor(model.cacheHits)}`);
    setText('lbd-latency', snap.latencyMs > 0 ? `${snap.latencyMs}ms` : 'DOWN');
    setText('lbd-banner', model.banner);

    setText('lbd-node-count', String(model.nodes.length));
    setText('lbd-node-count-label', `${snap.aliveCount} / ${model.nodes.length} healthy (max ${MAX_SERVERS})`);
    if (nodeMinusBtn) nodeMinusBtn.disabled = model.nodes.length <= 1;
    if (nodePlusBtn) nodePlusBtn.disabled = model.nodes.length >= MAX_SERVERS;

    if (rpsSlider) rpsSlider.value = String(model.baseRps);
    setText(
      'lbd-rps-val',
      `${model.baseRps} req/s${model.spike ? ` (×${SPIKE_MULT} = ${Math.round(model.baseRps * SPIKE_MULT)}/s)` : ''}`,
    );
    const readPct = Math.round(model.readRatio * 100);
    if (readSlider) readSlider.value = String(readPct);
    setText('lbd-read-val', `${readPct}% read · ${100 - readPct}% write`);

    const healthBar = $('lbd-health-bar');
    if (healthBar) {
      healthBar.style.width = `${snap.successPct}%`;
      healthBar.style.background = snap.successPct >= 95 ? '#10b981' : snap.successPct >= 75 ? '#f59e0b' : 'var(--accent)';
    }

    capBtns.forEach((b) => b.classList.toggle('is-active', Number(b.dataset.lbdCap) === model.nodeCapacity));
    algoBtns.forEach((b) => b.classList.toggle('is-active', (b.dataset.lbdAlgo === 'lc') === model.leastConn));

    toggleBtns.forEach((b) => {
      const key = b.dataset.lbdToggle;
      const on = key === 'cache' ? model.cache : key === 'health' ? model.healthChecks : model.limiter;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });

    chaosBtns.forEach((b) => {
      const key = b.dataset.lbdChaos;
      const on = key === 'spike' ? model.spike : key === 'ddos' ? model.ddos : model.slowNode;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });

    const deadCount = model.nodes.length - snap.aliveCount;
    if (killBtn) killBtn.disabled = snap.aliveCount === 0;
    if (reviveBtn) {
      reviveBtn.disabled = deadCount === 0;
      const span = reviveBtn.querySelector('span');
      if (span) span.textContent = deadCount > 0 ? `💚 Revive (${deadCount})` : '💚 Revive All';
    }

    if (nodePillsEl) {
      const pillKey = model.nodes.map((n) => `${n.index}:${n.alive ? 1 : 0}`).join(',') + `|${model.slowNode ? 1 : 0}`;
      if (nodePillsEl.dataset.key !== pillKey) {
        nodePillsEl.dataset.key = pillKey;
        nodePillsEl.textContent = '';
        for (const n of model.nodes) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'lbd-node-pill';
          btn.dataset.nodeIdx = String(n.index);
          btn.dataset.alive = String(n.alive);
          btn.dataset.slow = String(model.slowNode && n.index === 0);
          btn.title = n.alive ? `Click to crash node-0${n.index + 1}` : `Click to revive node-0${n.index + 1}`;
          const dot = document.createElement('i');
          const txt = document.createElement('span');
          txt.textContent = `N${n.index + 1}`;
          btn.append(dot, txt);
          nodePillsEl.append(btn);
        }
      }
    }

    root.dataset.state = paused ? 'paused' : 'running';
    root.dataset.alert = String(model.isAlertActive());
    if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (speedBtn) {
      speedBtn.textContent = `${speedMult}×`;
      speedBtn.dataset.active = String(speedMult > 1);
    }
  };

  const applyScene = (instant = false): void => {
    const scene = model.buildScene();
    engine.goTo(scene, { instant });
    syncHud();
  };

  // Frame initial bounding box with full 6-node + WAF + Cache layout so camera stays stable
  const initialScene = model.buildScene();
  engine.frame([initialScene]);
  engine.goTo(initialScene, { instant: true });
  syncHud();

  const themeObserver = new MutationObserver(() => engine.retheme());
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });

  // Live observability counter loop
  const timer = window.setInterval(() => {
    if (paused) return;
    model.tickStats(0.25 * speedMult);
    syncHud();
  }, 250);

  const clearPresetHighlight = (): void => {
    presetBtns.forEach((b) => b.classList.remove('is-active'));
  };

  presetBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        presetBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        model.applyPreset(btn.dataset.lbdPreset ?? 'normal');
        applyScene();
      },
      { signal },
    ),
  );

  nodeMinusBtn?.addEventListener(
    'click',
    () => {
      clearPresetHighlight();
      model.setNodeCount(model.nodes.length - 1);
      model.banner = `Scaled in to ${model.nodes.length} compute nodes.`;
      applyScene();
    },
    { signal },
  );

  nodePlusBtn?.addEventListener(
    'click',
    () => {
      clearPresetHighlight();
      model.setNodeCount(model.nodes.length + 1);
      model.banner = `Scaled out to ${model.nodes.length} compute nodes.`;
      applyScene();
    },
    { signal },
  );

  capBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        clearPresetHighlight();
        model.nodeCapacity = Number(btn.dataset.lbdCap) || 4;
        model.banner = `Per-node capacity set to ${model.nodeCapacity} req/s.`;
        applyScene();
      },
      { signal },
    ),
  );

  algoBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        clearPresetHighlight();
        model.leastConn = btn.dataset.lbdAlgo === 'lc';
        model.banner = `Routing switched to ${model.leastConn ? 'Least Connections' : 'Round Robin'}.`;
        applyScene();
      },
      { signal },
    ),
  );

  toggleBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        clearPresetHighlight();
        const key = btn.dataset.lbdToggle;
        if (key === 'cache') {
          model.cache = !model.cache;
          model.banner = `Redis Cache ${model.cache ? 'enabled (45% read offload)' : 'disabled'}.`;
        } else if (key === 'health') {
          model.healthChecks = !model.healthChecks;
          model.banner = `Health Checks ${model.healthChecks ? 'enabled — draining dead nodes' : 'disabled'}.`;
        } else if (key === 'limiter') {
          model.limiter = !model.limiter;
          model.banner = `WAF / Rate Limiter ${model.limiter ? 'enabled — blocking 85% of bot traffic' : 'disabled'}.`;
        }
        applyScene();
      },
      { signal },
    ),
  );

  chaosBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        clearPresetHighlight();
        const key = btn.dataset.lbdChaos;
        if (key === 'spike') {
          model.spike = !model.spike;
          model.banner = model.spike ? `Traffic spike ×${SPIKE_MULT} active!` : 'Traffic spike ended.';
        } else if (key === 'ddos') {
          model.ddos = !model.ddos;
          model.banner = model.ddos ? `DDoS Bot Flood (+${DDOS_BOT_RPS} bot/s) active!` : 'DDoS Bot Flood ended.';
        } else if (key === 'slow') {
          model.slowNode = !model.slowNode;
          model.banner = model.slowNode
            ? 'Gray failure: node-01 is 3× slower! Compare Round Robin vs Least Conn.'
            : 'node-01 speed restored to normal.';
        }
        applyScene();
      },
      { signal },
    ),
  );

  killBtn?.addEventListener(
    'click',
    () => {
      clearPresetHighlight();
      model.killNode();
      applyScene();
    },
    { signal },
  );

  reviveBtn?.addEventListener(
    'click',
    () => {
      clearPresetHighlight();
      model.reviveAll();
      applyScene();
    },
    { signal },
  );

  nodePillsEl?.addEventListener(
    'click',
    (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('[data-node-idx]');
      if (!btn) return;
      clearPresetHighlight();
      model.toggleNode(Number(btn.dataset.nodeIdx));
      applyScene();
    },
    { signal },
  );

  rpsSlider?.addEventListener(
    'input',
    () => {
      clearPresetHighlight();
      model.baseRps = Number(rpsSlider.value) || 10;
      applyScene();
    },
    { signal },
  );

  readSlider?.addEventListener(
    'input',
    () => {
      clearPresetHighlight();
      model.readRatio = (Number(readSlider.value) || 0) / 100;
      applyScene();
    },
    { signal },
  );

  fitBtn?.addEventListener('click', () => engine.fit(), { signal });

  pauseBtn?.addEventListener(
    'click',
    () => {
      paused = !paused;
      engine.paused = paused;
      syncHud();
    },
    { signal },
  );

  speedBtn?.addEventListener(
    'click',
    () => {
      speedMult = speedMult === 1 ? 2 : 1;
      engine.speed = speedMult;
      syncHud();
    },
    { signal },
  );

  $('lbd-reset')?.addEventListener(
    'click',
    () => {
      model.resetStats();
      syncHud();
    },
    { signal },
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === ' ') {
        e.preventDefault();
        paused = !paused;
        engine.paused = paused;
        syncHud();
      }
    },
    { signal },
  );

  teardown = () => {
    window.clearInterval(timer);
    themeObserver.disconnect();
    controller.abort();
    engine.destroy();
  };
}

initLab();
document.addEventListener('astro:page-load', initLab);
document.addEventListener('astro:before-swap', stopLab);
