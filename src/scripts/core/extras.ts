// Code-copy buttons + language badges, reading-progress bar, and global
// keyboard shortcuts. Mounted globally via BaseLayout; re-installed on every
// Astro View Transition (astro:page-load). Global listeners are tracked so a
// re-install never leaves duplicates behind.

interface GlobalHandlers {
  progressWin: null | (() => void);
  keydoc: null | ((e: KeyboardEvent) => void);
}

const state: GlobalHandlers = { progressWin: null, keydoc: null };

// Lazily loaded features — pages only download the code they actually use.
function addCopyButtons(): void {
  if (document.querySelector('pre')) void import('./extras/code-blocks.ts').then((m) => m.addCopyButtons());
}

let readingProgressLoaded = false;
function setupReadingProgress(): void {
  if (!readingProgressLoaded && !document.querySelector('[data-post-page]')) {
    document.getElementById('reading-progress')?.remove();
    return;
  }
  readingProgressLoaded = true;
  void import('./extras/reading-progress.ts').then((m) => m.setupReadingProgress());
}

// Hover Preview for internal blog links
interface PostPreview {
  id: string;
  title: string;
  summary: string;
  date: string;
  minutes: number;
  tags: string[];
}
let postsCache: PostPreview[] | null = null;
let previewTooltip: HTMLElement | null = null;
let previewTimeout: number = 0;
let previewCleanupBound = false;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hideLinkPreview(): void {
  clearTimeout(previewTimeout);
  previewTooltip?.classList.remove('is-visible');
}

function setupLinkPreview(): void {
  if (typeof window === 'undefined') return;

  if (!previewTooltip) {
    previewTooltip = document.createElement('div');
    previewTooltip.className = 'link-preview-card';
    previewTooltip.setAttribute('role', 'tooltip');
    document.body.append(previewTooltip);
  }
  if (!previewCleanupBound) {
    previewCleanupBound = true;
    document.addEventListener('astro:before-swap', hideLinkPreview);
    document.addEventListener('scroll', hideLinkPreview, true);
  }

  async function ensurePosts(): Promise<PostPreview[]> {
    if (postsCache) return postsCache;
    try {
      const res = await fetch('/api/posts.json');
      if (res.ok) postsCache = (await res.json()) as PostPreview[];
    } catch {
      postsCache = [];
    }
    return postsCache || [];
  }

  const currentPath = window.location.pathname;

  document.querySelectorAll<HTMLAnchorElement>('a[href^="/blog/"]').forEach((link) => {
    if (link.dataset.hasPreview) return;
    link.dataset.hasPreview = '1';

    const href = link.getAttribute('href') ?? '';
    const slug = href.replace(/^\/blog\/?/, '').replace(/\/$/, '').split('#')[0];
    if (!slug || href === currentPath) return;

    const showForLink = () => {
      clearTimeout(previewTimeout);
      previewTimeout = window.setTimeout(async () => {
        const posts = await ensurePosts();
        const post = posts.find((p) => p.id === slug);
        if (!post || !previewTooltip) return;

        const dateStr = new Date(post.date).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });

        previewTooltip.innerHTML = `
          <div class="link-preview-title">${escapeHtml(post.title)}</div>
          <div class="link-preview-meta">${escapeHtml(dateStr)} · ${post.minutes} min read</div>
          <div class="link-preview-summary">${escapeHtml(post.summary)}</div>
        `;

        const rect = link.getBoundingClientRect();
        const tooltipW = Math.min(280, window.innerWidth - 20);
        let left = rect.left + rect.width / 2 - tooltipW / 2;
        if (left < 10) left = 10;
        if (left + tooltipW > window.innerWidth - 10) left = window.innerWidth - tooltipW - 10;

        let top = rect.bottom + 8;
        if (top + 140 > window.innerHeight) {
          top = Math.max(10, rect.top - 120);
        }

        previewTooltip.style.left = `${left}px`;
        previewTooltip.style.top = `${top}px`;
        previewTooltip.classList.add('is-visible');
      }, 220);
    };

    link.addEventListener('mouseenter', showForLink);
    link.addEventListener('focus', showForLink);
    link.addEventListener('mouseleave', hideLinkPreview);
    link.addEventListener('blur', hideLinkPreview);
  });
}

// ---------------------------------------------------------------------------
// Bulletproof Easter Egg Engine: Konami Code, 'konami' word & Click Trigger
// ---------------------------------------------------------------------------
const keyHistory: string[] = [];

let confettiModule: Promise<typeof import('./extras/confetti.ts')> | null = null;
export function launchConfetti(): void {
  window.dispatchEvent(new CustomEvent('dawn:unlock-achievement', { detail: { id: 'konami-code' } }));
  void (confettiModule ??= import('./extras/confetti.ts')).then((m) => m.launchConfetti());
}

// Global debug helper for dev console
if (typeof window !== 'undefined') {
  window.__dawn_easter_egg = launchConfetti;
}

let lastRecordedTime = 0;
let lastRecordedNorm = '';

function recordKeyForEasterEgg(key: string, code: string): void {
  let norm = (key || '').toLowerCase();

  // Match Up
  if (norm === 'arrowup' || norm === 'up' || code === 'ArrowUp') {
    norm = 'up';
  }
  // Match Down
  else if (norm === 'arrowdown' || norm === 'down' || code === 'ArrowDown') {
    norm = 'down';
  }
  // Match Left
  else if (norm === 'arrowleft' || norm === 'left' || code === 'ArrowLeft') {
    norm = 'left';
  }
  // Match Right
  else if (norm === 'arrowright' || norm === 'right' || code === 'ArrowRight') {
    norm = 'right';
  }
  // Match B
  else if (norm === 'b' || code === 'KeyB') {
    norm = 'b';
  }
  // Match A
  else if (norm === 'a' || code === 'KeyA') {
    norm = 'a';
  }
  // Keep physical letters like KeyK -> 'k', KeyO -> 'o', KeyN -> 'n', KeyM -> 'm', KeyI -> 'i'
  else if (code && code.startsWith('Key')) {
    norm = code.slice(3).toLowerCase();
  }

  // Prevent double events within 70ms for identical key
  const now = Date.now();
  if (norm === lastRecordedNorm && now - lastRecordedTime < 70) {
    return;
  }
  lastRecordedTime = now;
  lastRecordedNorm = norm;

  keyHistory.push(norm);
  if (keyHistory.length > 30) keyHistory.shift();

  const joined = keyHistory.join(',');

  const patterns = [
    'up,up,down,down,left,right,left,right,b,a',
    'up,up,down,down,left,right,left,right,a,b',
    'up,up,down,down,left,right,left,right,b,a,enter',
    'up,up,down,down,left,right,left,right,a,b,enter',
    'k,o,n,a,m,i',
    'c,h,e,a,t',
    'e,a,s,t,e,r',
    'd,a,w,n',
  ];

  // Collapse consecutive duplicates so even spammed keys match perfectly
  const collapsed: string[] = [];
  for (let i = 0; i < keyHistory.length; i++) {
    const k = keyHistory[i];
    if (
      collapsed.length >= 2 &&
      collapsed[collapsed.length - 1] === k &&
      collapsed[collapsed.length - 2] === k
    ) {
      continue;
    }
    if (
      k !== 'up' &&
      k !== 'down' &&
      collapsed.length >= 1 &&
      collapsed[collapsed.length - 1] === k
    ) {
      continue;
    }
    collapsed.push(k);
  }
  const collapsedStr = collapsed.join(',');

  const matched = patterns.some((p) => joined.endsWith(p) || collapsedStr.endsWith(p));

  if (matched) {
    keyHistory.length = 0;
    launchConfetti();
  }
}

let helpModalRestoreEl: HTMLElement | null = null;

function closeKeyboardHelpModal(): void {
  const modal = document.getElementById('keyboard-help-modal');
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (helpModalRestoreEl && helpModalRestoreEl.isConnected) {
    helpModalRestoreEl.focus();
  }
  helpModalRestoreEl = null;
}

function showKeyboardHelpModal(forceOpen?: boolean): void {
  let modal = document.getElementById('keyboard-help-modal');
  if (modal) {
    const isHidden = modal.classList.contains('hidden');
    if (forceOpen === true || isHidden) {
      helpModalRestoreEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modal.classList.remove('hidden');
      modal.querySelector<HTMLButtonElement>('#close-keyboard-help')?.focus();
    } else {
      closeKeyboardHelpModal();
    }
    return;
  }

  helpModalRestoreEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  modal = document.createElement('div');
  modal.id = 'keyboard-help-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'keyboard-help-title');
  modal.className =
    'fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150';
  modal.innerHTML = `
    <div class="w-full max-w-md rounded-xl border border-(--border) bg-(--bg) p-6 shadow-2xl font-mono text-xs">
      <div class="flex items-center justify-between border-b border-(--border) pb-3 mb-4">
        <span id="keyboard-help-title" class="font-bold text-(--fg) text-sm flex items-center gap-2">
          <span>Keyboard Shortcuts</span>
          <span class="rounded bg-(--accent)/10 text-(--accent-dim) px-1.5 py-0.5 text-xs">VIM</span>
        </span>
        <button type="button" id="close-keyboard-help" aria-label="Close keyboard shortcuts" data-track-event="help-modal-close" class="inline-flex h-7 w-7 items-center justify-center rounded cursor-pointer text-(--fg-faint) hover:bg-(--bg-hover) hover:text-(--fg)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="space-y-2.5 text-(--fg-dim)">
        <div class="flex justify-between items-center"><span class="text-(--fg)">Navigation</span></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Scroll down / up</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">j / k</kbd></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Half page down / up</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">d / u</kbd></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Top / Bottom of page</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">gg / G</kbd></div>
        <div class="mt-4 flex justify-between items-center"><span class="text-(--fg)">Quick Jump</span></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Go Home / Blog / Projects</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">g h / g b / g p</kbd></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Go Lab / Playground / Now</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">g l / g y / g n</kbd></div>
        <div class="mt-4 flex justify-between items-center"><span class="text-(--fg)">Actions</span></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Command Search</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">/ or Ctrl+K</kbd></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Toggle Dark / Light theme</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">t</kbd></div>
        <div class="flex justify-between py-1 border-b border-(--border)/60"><span>Toggle Zen Reading Mode</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">z</kbd></div>
        <div class="flex justify-between py-1"><span>Show this cheat sheet</span><kbd class="rounded border border-(--border) px-1.5 py-0.5 text-xs bg-(--bg-alt) text-(--fg)">?</kbd></div>
        <div class="mt-4 pt-3 border-t border-(--border)/60 flex items-center justify-between">
          <span class="text-xs text-(--fg-faint)">Secret Easter Egg</span>
          <button type="button" id="btn-modal-easter-egg" data-track-event="easter-egg-test" class="cursor-pointer text-amber-500 hover:text-amber-400 text-xs font-semibold underline">
            Test Fireworks & Chime
          </button>
        </div>
      </div>
    </div>
  `;

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeKeyboardHelpModal();
  });
  modal.querySelector('#close-keyboard-help')?.addEventListener('click', closeKeyboardHelpModal);
  modal.querySelector('#btn-modal-easter-egg')?.addEventListener('click', () => {
    closeKeyboardHelpModal();
    launchConfetti();
  });

  document.body.append(modal);
  modal.querySelector<HTMLButtonElement>('#close-keyboard-help')?.focus();
}

function updateStatusbarVimMode(mode: 'NORMAL' | 'INSERT'): void {
  const el = document.getElementById('statusbar-vim-mode');
  if (!el) return;
  el.textContent = mode;
  if (mode === 'INSERT') {
    el.className = 'rounded border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500 bg-emerald-500/10 select-none';
  } else {
    el.className = 'rounded border border-(--border) px-1.5 py-0.5 text-[10px] font-semibold text-(--accent) bg-(--bg) select-none';
  }
}

function updateFooterTokens(): void {
  const el = document.querySelector<HTMLElement>('[data-footer-tokens]');
  if (!el) return;
  fetch('/api/token-burn.json')
    .then((r) => r.ok ? r.json() : null)
    .then((data) => {
      if (!data || !data.allTime) return;
      const tokens = data.allTime.tokens ?? 0;
      let label = `${tokens.toLocaleString()} tokens`;
      if (tokens >= 1e9) label = `${(tokens / 1e9).toFixed(2)}B`;
      else if (tokens >= 1e6) label = `${(tokens / 1e6).toFixed(1)}M`;
      el.textContent = label;
    })
    .catch(() => {});
}

let extrasGlobalBound = false;

function setupKeymap(): void {
  if (state.keydoc) {
    try {
      window.removeEventListener('keydown', state.keydoc);
    } catch {}
  }
  state.keydoc = null;

  updateFooterTokens();

  if (!extrasGlobalBound) {
    extrasGlobalBound = true;
    // Listen to focus changes to toggle NORMAL vs INSERT in status bar
    document.addEventListener('focusin', (e) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
        updateStatusbarVimMode('INSERT');
      }
    });
    document.addEventListener('focusout', () => {
      updateStatusbarVimMode('NORMAL');
    });
    window.addEventListener('dawn:confetti', () => launchConfetti());
  }

  const helpBtn = document.getElementById('btn-keyboard-help');
  if (helpBtn && !helpBtn.dataset.bound) {
    helpBtn.dataset.bound = '1';
    helpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      showKeyboardHelpModal();
    });
  }

  // Zen Mode Controller: Focus reading layout + floating exit pill (no forced fullscreen)
  const ensureZenPill = (): void => {
    let pill = document.getElementById('zen-exit-pill');
    if (!pill) {
      const button = document.createElement('button');
      button.type = 'button';
      pill = button;
      pill.id = 'zen-exit-pill';
      pill.className = 'zen-exit-pill';
      pill.setAttribute('aria-label', 'Exit Zen Mode');
      pill.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg><span>Exit Zen Mode</span><kbd class="rounded border border-(--border) bg-(--bg) px-1 text-xs text-(--fg-dim)">Esc</kbd>`;
      pill.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleZenMode(false);
      });
      document.body.appendChild(pill);
    } else {
      pill.style.display = 'flex';
    }
  };

  const toggleZenMode = (force?: boolean): void => {
    const isCurrentlyZen = document.documentElement.classList.contains('zen-mode');
    const targetState = typeof force === 'boolean' ? force : !isCurrentlyZen;

    if (targetState === isCurrentlyZen) return;

    if (targetState) {
      document.documentElement.classList.add('zen-mode');
      ensureZenPill();

      showMicroToast('Zen Mode enabled · Press Esc to exit');
    } else {
      document.documentElement.classList.remove('zen-mode');

      const pill = document.getElementById('zen-exit-pill');
      if (pill) pill.remove();

      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }

      showMicroToast('Default layout restored');
    }
  };

  // Sync when user exits browser native fullscreen (F11 / browser Esc)
  if (!window.__dawn_fullscreen_bound) {
    window.__dawn_fullscreen_bound = true;
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && document.documentElement.classList.contains('zen-mode')) {
        toggleZenMode(false);
      }
    });
  }

  // Bind clickable Zen Mode buttons on page (Post Header & Footer)
  const articleZenBtn = document.getElementById('btn-article-zen');
  if (articleZenBtn && !articleZenBtn.dataset.bound) {
    articleZenBtn.dataset.bound = '1';
    articleZenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleZenMode();
    });
  }

  const footerZenBtn = document.getElementById('btn-footer-zen');
  if (footerZenBtn && !footerZenBtn.dataset.bound) {
    footerZenBtn.dataset.bound = '1';
    footerZenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleZenMode();
    });
  }

  // View-transition swaps replace <body>, so restore the exit pill if Zen mode carried over.
  if (document.documentElement.classList.contains('zen-mode')) ensureZenPill();

  const isTyping = (t: EventTarget | null): boolean =>
    t instanceof HTMLElement &&
    (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

  let gAt = 0;

  let hasShownVimToast = false;
  const notifyVimScroll = (): void => {
    if (!hasShownVimToast) {
      hasShownVimToast = true;
      showMicroToast('✦ Vim Navigation Active · Press ? for help');
    }
  };

  let microToastTimer: ReturnType<typeof setTimeout> | undefined;
  const showMicroToast = (text: string): void => {
    clearTimeout(microToastTimer);
    const existing = document.querySelector('.dawn-micro-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.className = 'dawn-micro-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.textContent = text;
    document.body.appendChild(toast);
    microToastTimer = setTimeout(() => toast.remove(), 2200);
  };

  let vimClickCount = 0;
  let vimClickTimer: ReturnType<typeof setTimeout> | undefined;
  document.getElementById('statusbar-vim-mode')?.addEventListener('click', () => {
    vimClickCount++;
    clearTimeout(vimClickTimer);
    vimClickTimer = setTimeout(() => { vimClickCount = 0; }, 2000);
    if (vimClickCount >= 3) {
      vimClickCount = 0;
      launchConfetti();
    }
  });

  const onKey = (e?: KeyboardEvent): void => {
    if (!e) return;
    if (e.repeat) return; // Ignore hold-down repeat spam

    const key = e.key || '';
    const code = e.code || '';
    const kLower = key.toLowerCase();

    // Don't let pure modifiers break sequence
    if (key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta') return;

    if (isTyping(e.target)) return;

    const helpModal = document.getElementById('keyboard-help-modal');
    const isHelpOpen = !!(helpModal && !helpModal.classList.contains('hidden'));

    if (e.key === 'Escape') {
      if (e.defaultPrevented) return;
      if (isHelpOpen) {
        closeKeyboardHelpModal();
        return;
      }
      const ambientDetails = document.querySelector<HTMLDetailsElement>('[data-ambient-details]');
      if (ambientDetails?.open) {
        ambientDetails.open = false;
        return;
      }
      if (document.documentElement.classList.contains('zen-mode')) {
        toggleZenMode(false);
        return;
      }
    }

    const anyOtherDialogOpen = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).some(
      (el) => el.id !== 'keyboard-help-modal' && !el.classList.contains('hidden')
    );
    if (anyOtherDialogOpen || isHelpOpen) {
      return; // palette or help modal open
    }

    recordKeyForEasterEgg(key, code);

    // Do not hijack single-key shortcuts on interactive keyboard games/labs/playground
    const interactiveLabPath =
      /^\/lab\/(2048|typing|quiz|terminal|lb-defense|boids|pathfinding|spider)\b/.test(location.pathname) ||
      /^\/playground\//.test(location.pathname);
    if (interactiveLabPath && !e.ctrlKey && !e.metaKey && !e.altKey) {
      return;
    }

    if (e.key === '?') {
      e.preventDefault();
      try { window.umami?.track('shortcut-press', { key: '?' }); } catch {}
      showKeyboardHelpModal(true);
      return;
    }

    if (kLower === '/') {
      e.preventDefault();
      try { window.umami?.track('shortcut-press', { key: '/' }); } catch {}
      document.dispatchEvent(new CustomEvent('dawn:open-search'));
      return;
    }
    if (kLower === 't') {
      e.preventDefault();
      try { window.umami?.track('shortcut-press', { key: 't' }); } catch {}
      document.querySelector<HTMLElement>('[data-theme-toggle]')?.click();
      return;
    }
    if (kLower === 'z') {
      e.preventDefault();
      try { window.umami?.track('shortcut-press', { key: 'z' }); } catch {}
      toggleZenMode();
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const scroller = document.querySelector<HTMLElement>('.studio-content') ?? window;

    // Vim scrolling: j (down), k (up)
    if (kLower === 'j') {
      notifyVimScroll();
      e.preventDefault();
      scroller.scrollBy({ top: 120, behavior: 'smooth' });
      return;
    }
    if (kLower === 'k') {
      notifyVimScroll();
      e.preventDefault();
      scroller.scrollBy({ top: -120, behavior: 'smooth' });
      return;
    }
    // Half page: d (down), u (up)
    if (kLower === 'd') {
      e.preventDefault();
      const h = scroller instanceof Window ? window.innerHeight : scroller.clientHeight;
      scroller.scrollBy({ top: h * 0.45, behavior: 'smooth' });
      return;
    }
    if (kLower === 'u') {
      e.preventDefault();
      const h = scroller instanceof Window ? window.innerHeight : scroller.clientHeight;
      scroller.scrollBy({ top: -h * 0.45, behavior: 'smooth' });
      return;
    }
    // Shift+G: Scroll to bottom
    if (e.key === 'G') {
      e.preventDefault();
      const maxScroll = scroller instanceof Window ? document.documentElement.scrollHeight : scroller.scrollHeight;
      scroller.scrollTo({ top: maxScroll, behavior: 'smooth' });
      return;
    }

    if (kLower === 'g') {
      if (gAt && Date.now() - gAt <= 500) {
        // gg: Scroll to top
        gAt = 0;
        e.preventDefault();
        scroller.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      gAt = Date.now();
      e.preventDefault();
      return;
    }

    // Two-key quick navigation
    if (gAt && Date.now() - gAt <= 900) {
      gAt = 0;
      try { window.umami?.track('shortcut-jump', { target: kLower }); } catch {}
      if (kLower === 'h') location.assign('/');
      else if (kLower === 'b') location.assign('/blog');
      else if (kLower === 'p') location.assign('/projects');
      else if (kLower === 'l') location.assign('/lab');
      else if (kLower === 'y') location.assign('/playground');
      else if (kLower === 'n') location.assign('/now');
    }
  };

  window.addEventListener('keydown', onKey);
  state.keydoc = onKey;
}


// ---------------------------------------------------------------------------
// Lazy-Load Coordinator for Atmospheric Weather & Mechanical Key Sound
// (Extracts heavy audio synthesis & canvas physics out of the initial bundle)
// ---------------------------------------------------------------------------
let weatherLoaded = false;
let soundLoaded = false;

function loadWeather(cb?: (m: typeof import('./weather.ts')) => void): void {
  if (weatherLoaded) return;
  import('./weather.ts').then((m) => {
    weatherLoaded = true;
    m.setupWeatherEngine();
    if (cb) cb(m);
  });
}

function loadSound(cb?: (m: typeof import('./sound.ts')) => void): void {
  if (soundLoaded) return;
  import('./sound.ts').then((m) => {
    soundLoaded = true;
    m.setupMechanicalKeyboardSound();
    if (cb) cb(m);
  });
}

let weatherEventsBound = false;

function initAudioAndWeather(): void {
  const weatherStored = localStorage.getItem('dawn_weather_mode');
  const soundStored = localStorage.getItem('dawn_sound_profile') || localStorage.getItem('dawn_thock_sound');

  const needsWeather = weatherStored && weatherStored !== 'off';
  const needsSound = soundStored && soundStored !== 'off';

  if (needsWeather) {
    loadWeather();
  }

  if (needsSound) {
    loadSound();
  }

  // Pre-bind weather trigger button (stop propagation on first load to avoid double-triggering)
  const weatherBtn = document.getElementById('btn-global-weather') || document.getElementById('btn-weather-mode');
  if (weatherBtn && !weatherLoaded && !weatherBtn.dataset.lazyWeatherBound) {
    weatherBtn.dataset.lazyWeatherBound = '1';
    weatherBtn.addEventListener('click', (e) => {
      if (!weatherLoaded) {
        e.preventDefault();
        e.stopPropagation();
        loadWeather(() => {
          weatherBtn.click();
        });
      }
    }, { once: true, capture: true });
  }

  // Pre-bind sound trigger button
  const soundBtn = document.getElementById('btn-keyboard-sound');
  if (soundBtn && !soundLoaded && !soundBtn.dataset.lazySoundBound) {
    soundBtn.dataset.lazySoundBound = '1';
    soundBtn.addEventListener('click', (e) => {
      if (!soundLoaded) {
        e.preventDefault();
        e.stopPropagation();
        loadSound(() => {
          soundBtn.click();
        });
      }
    }, { once: true, capture: true });
  }

  // Window event listeners for Command Palette triggers (bound once)
  if (!weatherEventsBound) {
    weatherEventsBound = true;
    window.addEventListener('dawn:toggle-weather', () => {
      if (!weatherLoaded) loadWeather();
    });
    window.addEventListener('dawn:set-weather', (e: Event) => {
      if (!weatherLoaded) {
        loadWeather(() => {
          window.dispatchEvent(new CustomEvent('dawn:set-weather', { detail: (e as CustomEvent).detail }));
        });
      }
    });
    window.addEventListener('dawn:toggle-rain', () => {
      if (!weatherLoaded) loadWeather();
    });
  }
}

function install(): void {
  addCopyButtons();
  setupReadingProgress();
  setupKeymap();
  setupLinkPreview();
  initAudioAndWeather();
}

install();
document.addEventListener('astro:page-load', install);
