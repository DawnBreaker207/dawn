// Global Pixel Achievements engine (client-side, persisted in localStorage).
import { ACHIEVEMENTS, type AchievementDef } from '@/data/achievements';

const STORAGE_KEY = 'dawn:achievements:v1';
const LABS_KEY = 'dawn:visited-labs:v1';
const GAME_PATHS = new Set([
  '/lab/2048',
  '/lab/boids',
  '/lab/pathfinding',
  '/lab/typing',
  '/lab/quiz',
  '/lab/lb-defense',
]);

export function getUnlockedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveUnlockedIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function playUnlockChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.04, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.14);
    });
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch {
    // Ignore audio policy errors
  }
}

function showAchievementToast(def: AchievementDef): void {
  const existing = document.getElementById('px-ach-toast');
  if (existing) existing.remove();

  const toast = document.createElement('a');
  toast.id = 'px-ach-toast';
  toast.href = '/arcade';
  toast.className = 'px-ach-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = `
    <span class="px-ach-toast__badge" aria-hidden="true">★</span>
    <span class="px-ach-toast__body">
      <span class="px-ach-toast__eyebrow">ACHIEVEMENT UNLOCKED · +${def.xp} XP</span>
      <span class="px-ach-toast__title">${def.title}</span>
      <span class="px-ach-toast__desc">${def.desc}</span>
    </span>
  `;
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('is-visible'));
  setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 260);
  }, 4200);
}

export function unlockAchievement(id: string): boolean {
  if (typeof window === 'undefined') return false;
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return false;
  const unlocked = getUnlockedIds();
  if (unlocked.includes(id)) return false;

  unlocked.push(id);
  saveUnlockedIds(unlocked);
  playUnlockChime();
  showAchievementToast(def);
  window.dispatchEvent(new CustomEvent('dawn:achievement-unlocked', { detail: { id, unlocked } }));
  return true;
}

function checkPageAchievements(): void {
  const path = window.location.pathname;
  if (path === '/arcade') {
    unlockAchievement('arcade-visitor');
  }
  if (GAME_PATHS.has(path)) {
    unlockAchievement('game-player');
  }
  if (path.startsWith('/lab/') && path !== '/lab/') {
    try {
      const raw = localStorage.getItem(LABS_KEY);
      const visited: string[] = raw ? JSON.parse(raw) : [];
      if (!visited.includes(path)) {
        visited.push(path);
        localStorage.setItem(LABS_KEY, JSON.stringify(visited));
      }
      if (visited.length >= 3) {
        unlockAchievement('lab-explorer');
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (document.documentElement.getAttribute('data-theme') === 'matrix') {
    unlockAchievement('matrix-hacker');
  }
}

let listenersAttached = false;

function initAchievements(): void {
  checkPageAchievements();
  if (listenersAttached) return;
  listenersAttached = true;

  // Watch Matrix theme and Zen Mode changes on <html>
  const obs = new MutationObserver(() => {
    const root = document.documentElement;
    if (root.getAttribute('data-theme') === 'matrix') {
      unlockAchievement('matrix-hacker');
    }
    if (root.classList.contains('zen-mode')) {
      unlockAchievement('zen-reader');
    }
  });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });

  // Custom event hook for other scripts (Konami, Vim, Terminal commands)
  window.addEventListener('dawn:unlock-achievement', (ev) => {
    const id = (ev as CustomEvent<{ id?: string }>).detail?.id;
    if (id) unlockAchievement(id);
  });

  // Weather & Confetti custom events
  window.addEventListener('dawn:toggle-weather', () => unlockAchievement('storm-chaser'));
  window.addEventListener('dawn:set-weather', () => unlockAchievement('storm-chaser'));
  window.addEventListener('dawn:confetti', () => unlockAchievement('konami-code'));

  // Watch clicks on coin, weather, sound, terminal, and blog reactions
  document.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('#px-insert-coin')) {
      unlockAchievement('first-coin');
    } else if (target.closest('#btn-global-weather')) {
      unlockAchievement('storm-chaser');
    } else if (target.closest('#btn-keyboard-sound')) {
      unlockAchievement('thock-enjoyer');
    } else if (target.closest('[data-open-terminal], #hero-cmdk-btn')) {
      unlockAchievement('terminal-pilot');
    } else if (target.closest('[data-reaction]')) {
      unlockAchievement('blog-reactor');
    } else if (target.closest('#btn-modal-easter-egg')) {
      unlockAchievement('konami-code');
    }
  });

  // Watch drawing on the guestbook pixel signature canvas
  document.addEventListener('pointerdown', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target?.id === 'px-sig-canvas') {
      unlockAchievement('pixel-artist');
    }
  });

  // Watch Ctrl+K, Vim j/k, and ? shortcut modal
  window.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      unlockAchievement('terminal-pilot');
      return;
    }
    const ae = document.activeElement;
    const isTyping =
      ae instanceof HTMLInputElement ||
      ae instanceof HTMLTextAreaElement ||
      (ae instanceof HTMLElement && ae.isContentEditable);
    if (isTyping || ev.ctrlKey || ev.metaKey || ev.altKey) return;

    if (ev.key === 'j' || ev.key === 'k') {
      unlockAchievement('vim-navigator');
    } else if (ev.key === '?') {
      unlockAchievement('shortcut-master');
    }
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initAchievements();
  document.addEventListener('astro:page-load', checkPageAchievements);
}
