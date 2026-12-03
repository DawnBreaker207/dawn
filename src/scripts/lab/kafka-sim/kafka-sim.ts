// Kafka Partitions & Consumer Lag Simulator powered by StageEngine (2.5D Isometric).
// Obeys docs/agents/simulator.md: D >= 150px between all nodes, zero dogleg links, s >= 4.8 / h >= 54, sub <= 14 chars.

import { StageEngine, type EntityProps, type FlowSpec, type LinkSpec, type StageScene } from '@/lib/simulator/stage';
import {
  DEAD_STATE,
  fromScreen,
  makeBlock,
  makeCool,
  makeCrowd,
  makeHot,
  makeLink,
} from '@/lib/simulator/scene-builders';

export {};

interface ConsumerNode {
  index: number;
  alive: boolean;
}

const MAX_PARTS = 4;
const MAX_CONS = 4;

function columnY(count: number): number[] {
  if (count === 1) return [20];
  if (count === 2) return [-60, 100];
  if (count === 3) return [-135, 20, 175];
  return [-200, -55, 90, 235];
}

class KafkaModel {
  partitions = 3;
  consumers: ConsumerNode[] = [
    { index: 0, alive: true },
    { index: 1, alive: true },
    { index: 2, alive: true },
  ];
  consumerSpeed = 8;
  produceRps = 18;
  saltedKey = false;
  dlq = false;
  batch = false;
  hotKey = false;
  poison = false;

  // Counters
  lag = 0;
  processed = 0;
  dlqCount = 0;
  banner = 'Balanced 3 partitions × 3 consumers — each consumer owns 1 partition.';

  setPartitions(n: number): void {
    this.partitions = Math.max(1, Math.min(MAX_PARTS, n));
  }

  setConsumers(n: number): void {
    const target = Math.max(1, Math.min(MAX_CONS, n));
    while (this.consumers.length < target) {
      this.consumers.push({ index: this.consumers.length, alive: true });
    }
    while (this.consumers.length > target) {
      this.consumers.pop();
    }
  }

  killConsumer(): void {
    const alive = this.consumers.filter((c) => c.alive);
    if (alive.length === 0) return;
    const victim = alive[alive.length - 1];
    victim.alive = false;
    this.banner = `C${victim.index + 1} crashed — Kafka Consumer Group rebalanced partitions to surviving consumers.`;
  }

  reviveAll(): void {
    const dead = this.consumers.filter((c) => !c.alive);
    if (dead.length === 0) return;
    for (const c of dead) c.alive = true;
    this.banner = `Recovered ${dead.length} ${dead.length === 1 ? 'consumer' : 'consumers'} — group rebalanced.`;
  }

  toggleConsumer(idx: number): void {
    const c = this.consumers[idx];
    if (!c) return;
    c.alive = !c.alive;
    this.banner = c.alive
      ? `C${idx + 1} rejoined group — partitions rebalanced.`
      : `C${idx + 1} crashed — partitions reassigned to remaining consumers.`;
  }

  resetStats(): void {
    this.lag = 0;
    this.processed = 0;
    this.dlqCount = 0;
  }

  applyPreset(id: string): void {
    this.resetStats();
    this.hotKey = false;
    this.poison = false;
    this.saltedKey = false;
    this.dlq = false;
    this.batch = false;
    if (id === 'balanced') {
      this.setPartitions(3);
      this.setConsumers(3);
      for (const c of this.consumers) c.alive = true;
      this.consumerSpeed = 8;
      this.produceRps = 18;
      this.banner = 'Balanced 3 partitions × 3 consumers — each consumer owns 1 partition.';
    } else if (id === 'over') {
      this.setPartitions(2);
      this.setConsumers(4);
      for (const c of this.consumers) c.alive = true;
      this.consumerSpeed = 8;
      this.produceRps = 14;
      this.banner = '2 Partitions / 4 Consumers — C3 and C4 sit IDLE (max parallelism = partitions).';
    } else if (id === 'hotkey') {
      this.setPartitions(3);
      this.setConsumers(3);
      for (const c of this.consumers) c.alive = true;
      this.consumerSpeed = 8;
      this.produceRps = 18;
      this.hotKey = true;
      this.banner = 'Hot Partition Key: 80% of events hit P0! Enable Salted Key to rebalance.';
    } else if (id === 'poison') {
      this.setPartitions(3);
      this.setConsumers(3);
      for (const c of this.consumers) c.alive = true;
      this.consumerSpeed = 8;
      this.produceRps = 16;
      this.poison = true;
      this.banner = 'Poison Message stuck in P1! Enable Dead Letter Queue (DLQ) to unblock consumer.';
    }
  }

  snapshot(): {
    aliveConsumers: ConsumerNode[];
    assignments: Map<number, number[]>; // consumerIdx -> partition indices
    idleCount: number;
    partRates: number[];
    partLagRates: number[];
    consUtils: Map<number, number>;
    effectiveCap: number;
    totalLagRate: number;
    totalConsumedRate: number;
    dlqRate: number;
  } {
    const aliveConsumers = this.consumers.filter((c) => c.alive);
    const assignments = new Map<number, number[]>();
    for (const c of aliveConsumers) assignments.set(c.index, []);

    // Round-robin partition assignment across alive consumers (up to partition count)
    if (aliveConsumers.length > 0) {
      for (let p = 0; p < this.partitions; p++) {
        const owner = aliveConsumers[p % aliveConsumers.length];
        assignments.get(owner.index)?.push(p);
      }
    }

    let idleCount = 0;
    for (const c of aliveConsumers) {
      if ((assignments.get(c.index)?.length ?? 0) === 0) idleCount++;
    }

    const perConsumerCap = this.consumerSpeed * (this.batch ? 1.5 : 1);

    // Compute per-partition produce rate
    const partRates: number[] = [];
    for (let p = 0; p < this.partitions; p++) {
      if (this.hotKey && !this.saltedKey && this.partitions > 1) {
        partRates.push(p === 0 ? this.produceRps * 0.8 : (this.produceRps * 0.2) / (this.partitions - 1));
      } else {
        partRates.push(this.produceRps / this.partitions);
      }
    }

    const poisonPart = this.partitions > 1 ? 1 : 0;
    const partLagRates = new Array<number>(this.partitions).fill(0);
    const consUtils = new Map<number, number>();
    let totalConsumedRate = 0;
    let dlqRate = 0;

    if (aliveConsumers.length === 0) {
      for (let p = 0; p < this.partitions; p++) partLagRates[p] = partRates[p];
    } else {
      for (const c of aliveConsumers) {
        const owned = assignments.get(c.index) ?? [];
        if (owned.length === 0) {
          consUtils.set(c.index, 0);
          continue;
        }
        const blockedByPoison = this.poison && !this.dlq && owned.includes(poisonPart);
        if (blockedByPoison) {
          consUtils.set(c.index, 1.15);
          for (const p of owned) partLagRates[p] = partRates[p];
          continue;
        }
        const totalIn = owned.reduce((s, p) => s + partRates[p], 0);
        const util = totalIn / perConsumerCap;
        consUtils.set(c.index, Math.min(1.2, util));
        const consumed = Math.min(totalIn, perConsumerCap);
        totalConsumedRate += consumed;
        if (this.poison && this.dlq && owned.includes(poisonPart)) {
          dlqRate += 1.5;
        }
        if (totalIn > perConsumerCap) {
          const excessRatio = (totalIn - perConsumerCap) / totalIn;
          for (const p of owned) partLagRates[p] = partRates[p] * excessRatio;
        }
      }
    }

    const totalLagRate = partLagRates.reduce((s, x) => s + x, 0);
    const activeWorkers = aliveConsumers.length - idleCount;
    const effectiveCap = activeWorkers * perConsumerCap;

    return {
      aliveConsumers,
      assignments,
      idleCount,
      partRates,
      partLagRates,
      consUtils,
      effectiveCap,
      totalLagRate,
      totalConsumedRate,
      dlqRate,
    };
  }

  tick(dt: number): void {
    const s = this.snapshot();
    if (s.totalLagRate > 0.05) {
      this.lag += s.totalLagRate * dt;
    } else {
      // Drain existing lag when spare capacity exists
      const spare = Math.max(0, s.effectiveCap - this.produceRps);
      this.lag = Math.max(0, this.lag - Math.max(2, spare) * dt);
    }
    this.processed += s.totalConsumedRate * dt;
    this.dlqCount += s.dlqRate * dt;
  }

  isAlert(): boolean {
    const s = this.snapshot();
    return s.totalLagRate > 0.5 || (this.poison && !this.dlq) || s.aliveConsumers.length < this.consumers.length;
  }

  buildScene(): StageScene {
    const snap = this.snapshot();
    const entities: Record<string, EntityProps> = {
      producers: makeCrowd(
        { x0: -17, x1: -12, y0: -19, y1: -14 },
        this.produceRps > 28 ? 16 : 10,
        `${this.produceRps} msg/s`,
      ),
    };
    const links: Record<string, LinkSpec> = {};
    const flows: FlowSpec[] = [];

    const partYs = columnY(this.partitions);
    const consYs = columnY(this.consumers.length);
    const poisonPart = this.partitions > 1 ? 1 : 0;

    // Partitions column (sx = -115)
    for (let p = 0; p < this.partitions; p++) {
      const id = `p${p}`;
      const pos = fromScreen(-115, partYs[p]);
      const lagging = snap.partLagRates[p] > 0.3;
      const isHot = this.hotKey && !this.saltedKey && p === 0 && this.partitions > 1;
      const isPoison = this.poison && p === poisonPart;
      const tags: Array<{ text: string; tone: string }> = [];
      if (isHot) tags.push({ text: 'HOT KEY', tone: 'red' });
      if (isPoison) tags.push({ text: this.dlq ? 'DLQ ROUTE' : 'POISON', tone: this.dlq ? 'violet' : 'red' });
      if (lagging && !isPoison) tags.push({ text: `+${Math.round(snap.partLagRates[p])}/s LAG`, tone: 'amber' });

      entities[id] = makeBlock(pos.x, pos.y, {
        color: lagging || isHot ? 'orange' : 'blue',
        glyph: 'queue',
        label: [`Partition ${p}`],
        sub: `${snap.partRates[p].toFixed(1)} msg/s`,
        s: 4.8,
        h: 54,
        ...(tags.length ? { tags } : {}),
      });

      const inLink = `up${p}`;
      links[inLink] = makeLink('producers', id, ['producers', id]);
      flows.push({
        route: [inLink],
        rate: Math.max(1.2, Math.min(8, snap.partRates[p] / 2.2)),
        ...(isPoison ? { kind: 'attack' } : {}),
      });
    }

    // Consumers column (sx = +160)
    const activeLinks: string[] = [];
    for (let i = 0; i < this.consumers.length; i++) {
      const c = this.consumers[i];
      const id = `c${i}`;
      const pos = fromScreen(160, consYs[i]);
      const owned = snap.assignments.get(i) ?? [];
      const util = snap.consUtils.get(i) ?? 0;
      const stuck = this.poison && !this.dlq && owned.includes(poisonPart);

      if (!c.alive) {
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`Consumer ${i + 1}`],
          sub: 'OFFLINE',
          s: 4.8,
          h: 54,
          ...DEAD_STATE,
          tags: [{ text: 'CRASHED', tone: 'red' }],
        });
      } else if (owned.length === 0) {
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`Consumer ${i + 1}`],
          sub: '0 partitions',
          s: 4.8,
          h: 54,
          color: 'gray',
          tags: [{ text: 'IDLE', tone: 'gray' }],
        });
      } else if (stuck) {
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`Consumer ${i + 1}`],
          sub: 'RETRY LOOP',
          s: 4.8,
          h: 54,
          ...makeHot(1),
          tags: [{ text: 'STUCK', tone: 'red' }],
        });
      } else {
        const pct = Math.min(100, Math.round(util * 100));
        const heat = util >= 0.88 ? makeHot(Math.min(1, util)) : makeCool(util);
        entities[id] = makeBlock(pos.x, pos.y, {
          label: [`Consumer ${i + 1}`],
          sub: `${pct}% · ${owned.length}P`,
          s: 4.8,
          h: 54,
          ...heat,
        });
      }

      for (const p of owned) {
        const lId = `pc_${p}_${i}`;
        links[lId] = makeLink(`p${p}`, id, [`p${p}`, id], {
          ...(stuck ? { fail: 0.9 } : util > 1 ? { fail: 0.45 } : {}),
        });
        activeLinks.push(lId);
        flows.push({
          route: [lId],
          rate: Math.max(1.2, Math.min(7, snap.partRates[p] / 2.4)),
          ...(stuck ? { kind: 'fail' } : {}),
        });
      }
    }

    // DLQ node when enabled (placed cleanly below-right of consumers, D >= 165px)
    if (this.dlq) {
      const dlqPos = fromScreen(340, 20);
      entities.dlq = makeBlock(dlqPos.x, dlqPos.y, {
        color: 'purple',
        glyph: 'shield',
        label: ['DLQ Topic'],
        sub: this.poison ? 'poison routed' : 'standby',
        s: 4.8,
        h: 54,
      });
      const poisonOwner = snap.aliveConsumers.find((c) => (snap.assignments.get(c.index) ?? []).includes(poisonPart));
      if (poisonOwner) {
        const dlqLink = `c${poisonOwner.index}_dlq`;
        links[dlqLink] = makeLink(`c${poisonOwner.index}`, 'dlq', [`c${poisonOwner.index}`, 'dlq'], {
          style: 'dashed',
        });
        if (this.poison) {
          flows.push({ route: [dlqLink], rate: 2.5, kind: 'attack' });
        }
      }
    }

    return { entities, links, flows };
  }
}

let teardown: (() => void) | null = null;

function stopLab(): void {
  teardown?.();
  teardown = null;
}

function initKafkaLab(): void {
  stopLab();
  const root = document.getElementById('ks-root');
  const host = document.getElementById('ks-canvas');
  if (!root || !host) return;

  host.innerHTML = '';
  const model = new KafkaModel();
  const engine = new StageEngine(host);
  const controller = new AbortController();
  const { signal } = controller;

  const $ = (id: string): HTMLElement | null => document.getElementById(id);
  const fitBtn = $('ks-fit');
  const pauseBtn = $('ks-pause');
  const speedBtn = $('ks-speed');
  const rpsSlider = $('ks-rps-slider') as HTMLInputElement | null;
  const partMinus = $('ks-part-minus') as HTMLButtonElement | null;
  const partPlus = $('ks-part-plus') as HTMLButtonElement | null;
  const consMinus = $('ks-cons-minus') as HTMLButtonElement | null;
  const consPlus = $('ks-cons-plus') as HTMLButtonElement | null;
  const consPills = $('ks-cons-pills');
  const killBtn = $('ks-kill-cons') as HTMLButtonElement | null;
  const reviveBtn = $('ks-revive-all') as HTMLButtonElement | null;

  const presetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-ks-preset]'));
  const capBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-ks-cap]'));
  const toggleBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-ks-toggle]'));
  const chaosBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-ks-chaos]'));

  let paused = false;
  let speedMult = 1;

  engine.onView = (zoomed: boolean) => {
    if (fitBtn) fitBtn.classList.toggle('hidden', !zoomed);
  };

  const setText = (id: string, text: string): void => {
    const el = $(id);
    if (el && el.textContent !== text) el.textContent = text;
  };

  const syncHud = (): void => {
    const snap = model.snapshot();
    setText('ks-produce', `${model.produceRps}/s`);
    setText('ks-parts-foot', `${model.partitions} ${model.partitions === 1 ? 'partition' : 'partitions'}`);
    setText('ks-cap', `${Math.round(snap.effectiveCap)}/s`);
    setText('ks-cons-foot', `${snap.aliveConsumers.length}/${model.consumers.length} alive`);
    setText('ks-lag', String(Math.round(model.lag)));
    setText('ks-lag-rate', snap.totalLagRate > 0.2 ? `+${snap.totalLagRate.toFixed(1)}/s` : 'draining');
    setText('ks-idle', String(snap.idleCount));
    setText('ks-ok', String(Math.floor(model.processed)));
    setText('ks-dlq', String(Math.floor(model.dlqCount)));
    setText('ks-dlq-foot', model.dlq ? 'DLQ active' : 'DLQ off');
    setText('ks-banner', model.banner);

    setText('ks-group-label', `${model.partitions}P · ${model.consumers.length}C`);
    setText('ks-part-count', String(model.partitions));
    setText('ks-cons-count', String(model.consumers.length));
    if (partMinus) partMinus.disabled = model.partitions <= 1;
    if (partPlus) partPlus.disabled = model.partitions >= MAX_PARTS;
    if (consMinus) consMinus.disabled = model.consumers.length <= 1;
    if (consPlus) consPlus.disabled = model.consumers.length >= MAX_CONS;

    if (rpsSlider) rpsSlider.value = String(model.produceRps);
    setText('ks-rps-val', `${model.produceRps} msg/s`);

    capBtns.forEach((b) => b.classList.toggle('is-active', Number(b.dataset.ksCap) === model.consumerSpeed));
    toggleBtns.forEach((b) => {
      const k = b.dataset.ksToggle;
      const on = k === 'salt' ? model.saltedKey : k === 'dlq' ? model.dlq : model.batch;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });
    chaosBtns.forEach((b) => {
      const k = b.dataset.ksChaos;
      const on = k === 'hotkey' ? model.hotKey : model.poison;
      b.setAttribute('aria-pressed', String(on));
      const pill = b.querySelector('[data-pill]');
      if (pill) pill.textContent = on ? 'ON' : 'OFF';
    });

    const deadCount = model.consumers.length - snap.aliveConsumers.length;
    if (killBtn) killBtn.disabled = snap.aliveConsumers.length === 0;
    if (reviveBtn) {
      reviveBtn.disabled = deadCount === 0;
      const span = reviveBtn.querySelector('span');
      if (span) span.textContent = deadCount > 0 ? `💚 Revive (${deadCount})` : '💚 Revive All';
    }

    if (consPills) {
      const key = model.consumers
        .map((c) => `${c.index}:${c.alive ? 1 : 0}:${(snap.assignments.get(c.index)?.length ?? 0) === 0 ? 1 : 0}`)
        .join(',');
      if (consPills.dataset.key !== key) {
        consPills.dataset.key = key;
        consPills.textContent = '';
        for (const c of model.consumers) {
          const idle = c.alive && (snap.assignments.get(c.index)?.length ?? 0) === 0;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ks-node-pill';
          btn.dataset.consIdx = String(c.index);
          btn.dataset.alive = String(c.alive);
          btn.dataset.idle = String(idle);
          btn.title = c.alive ? `Click to kill C${c.index + 1}` : `Click to revive C${c.index + 1}`;
          const dot = document.createElement('i');
          const txt = document.createElement('span');
          txt.textContent = idle ? `C${c.index + 1} idle` : `C${c.index + 1}`;
          btn.append(dot, txt);
          consPills.append(btn);
        }
      }
    }

    root.dataset.state = paused ? 'paused' : 'running';
    root.dataset.alert = String(model.isAlert());
    if (pauseBtn) pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (speedBtn) {
      speedBtn.textContent = `${speedMult}×`;
      speedBtn.dataset.active = String(speedMult > 1);
    }
  };

  const applyScene = (instant = false): void => {
    engine.goTo(model.buildScene(), { instant });
    syncHud();
  };

  const initScene = model.buildScene();
  engine.frame([initScene]);
  engine.goTo(initScene, { instant: true });
  syncHud();

  const themeObserver = new MutationObserver(() => engine.retheme());
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme'],
  });

  const timer = window.setInterval(() => {
    if (paused) return;
    model.tick(0.25 * speedMult);
    syncHud();
  }, 250);

  const clearPresets = (): void => presetBtns.forEach((b) => b.classList.remove('is-active'));

  presetBtns.forEach((btn) =>
    btn.addEventListener(
      'click',
      () => {
        presetBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        model.applyPreset(btn.dataset.ksPreset ?? 'balanced');
        applyScene();
      },
      { signal },
    ),
  );

  partMinus?.addEventListener('click', () => { clearPresets(); model.setPartitions(model.partitions - 1); applyScene(); }, { signal });
  partPlus?.addEventListener('click', () => { clearPresets(); model.setPartitions(model.partitions + 1); applyScene(); }, { signal });
  consMinus?.addEventListener('click', () => { clearPresets(); model.setConsumers(model.consumers.length - 1); applyScene(); }, { signal });
  consPlus?.addEventListener('click', () => { clearPresets(); model.setConsumers(model.consumers.length + 1); applyScene(); }, { signal });

  capBtns.forEach((b) =>
    b.addEventListener('click', () => { clearPresets(); model.consumerSpeed = Number(b.dataset.ksCap) || 8; applyScene(); }, { signal }),
  );

  toggleBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        const k = b.dataset.ksToggle;
        if (k === 'salt') model.saltedKey = !model.saltedKey;
        else if (k === 'dlq') model.dlq = !model.dlq;
        else if (k === 'batch') model.batch = !model.batch;
        applyScene();
      },
      { signal },
    ),
  );

  chaosBtns.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        clearPresets();
        const k = b.dataset.ksChaos;
        if (k === 'hotkey') model.hotKey = !model.hotKey;
        else if (k === 'poison') model.poison = !model.poison;
        applyScene();
      },
      { signal },
    ),
  );

  killBtn?.addEventListener('click', () => { clearPresets(); model.killConsumer(); applyScene(); }, { signal });
  reviveBtn?.addEventListener('click', () => { clearPresets(); model.reviveAll(); applyScene(); }, { signal });
  consPills?.addEventListener(
    'click',
    (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>('[data-cons-idx]');
      if (!btn) return;
      clearPresets();
      model.toggleConsumer(Number(btn.dataset.consIdx));
      applyScene();
    },
    { signal },
  );

  rpsSlider?.addEventListener('input', () => { clearPresets(); model.produceRps = Number(rpsSlider.value) || 18; applyScene(); }, { signal });
  fitBtn?.addEventListener('click', () => engine.fit(), { signal });
  pauseBtn?.addEventListener('click', () => { paused = !paused; engine.paused = paused; syncHud(); }, { signal });
  speedBtn?.addEventListener('click', () => { speedMult = speedMult === 1 ? 2 : 1; engine.speed = speedMult; syncHud(); }, { signal });
  $('ks-reset')?.addEventListener('click', () => { model.resetStats(); syncHud(); }, { signal });

  teardown = () => {
    window.clearInterval(timer);
    themeObserver.disconnect();
    controller.abort();
    engine.destroy();
  };
}

initKafkaLab();
document.addEventListener('astro:page-load', initKafkaLab);
document.addEventListener('astro:before-swap', stopLab);
