// Emits one engaged-read event per page load: after >10s dwell AND >40% scroll,
// or immediately when a visitor interacts with a control inside /lab.
const MIN_DWELL_MS = 10_000;
const SCROLL_RATIO = 0.4;

function sendEngaged(trigger: 'dwell+scroll' | 'lab-control'): void {
  if (typeof window.umami?.track !== 'function') return;
  const payload: Record<string, string> = { trigger, path: window.location.pathname };
  const lab = window.location.pathname.match(/^\/lab\/([^/]+)/)?.[1];
  if (lab) payload.lab = lab;
  try {
    window.umami.track('engaged-read', payload);
  } catch {
    // Analytics blocked or unavailable.
  }
}

let cleanup: (() => void) | null = null;

function initEngagement(): void {
  cleanup?.();
  cleanup = null;

  let fired = false;
  let dwellMet = false;
  let scrollMet = false;

  const fire = (trigger: 'dwell+scroll' | 'lab-control') => {
    if (fired) return;
    fired = true;
    cleanup?.();
    cleanup = null;
    sendEngaged(trigger);
  };

  const ratioFor = (el: Element | null): number => {
    if (!(el instanceof HTMLElement)) return 0;
    const max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : 0;
  };

  const onScroll = (e: Event) => {
    if (scrollMet) return;
    const target = e.target === document ? (document.scrollingElement ?? document.documentElement) : e.target;
    const ratio = Math.max(
      ratioFor(target instanceof Element ? target : null),
      ratioFor(document.querySelector('.studio-content')),
      ratioFor(document.scrollingElement),
    );
    if (ratio > SCROLL_RATIO) {
      scrollMet = true;
      if (dwellMet) fire('dwell+scroll');
    }
  };

  const onClick = (e: MouseEvent) => {
    if (!/^\/lab(\/|$)/.test(window.location.pathname)) return;
    const target = e.target instanceof Element ? e.target : null;
    const control = target?.closest('button, input, select, textarea, summary, canvas, [role="button"]');
    if (control?.closest('#main-content')) fire('lab-control');
  };

  const timer = window.setTimeout(() => {
    dwellMet = true;
    if (scrollMet) fire('dwell+scroll');
  }, MIN_DWELL_MS);

  document.addEventListener('scroll', onScroll, { passive: true, capture: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('click', onClick, { capture: true, passive: true });

  cleanup = () => {
    window.clearTimeout(timer);
    document.removeEventListener('scroll', onScroll, { capture: true });
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('click', onClick, { capture: true });
  };
}

document.addEventListener('astro:page-load', initEngagement);
document.addEventListener('astro:before-swap', () => {
  cleanup?.();
  cleanup = null;
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEngagement, { once: true });
} else {
  initEngagement();
}
