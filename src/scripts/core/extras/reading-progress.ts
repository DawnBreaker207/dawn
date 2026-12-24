// Reading progress bar for blog posts.
// Loaded by extras.ts on the first post page; afterwards it also handles cleanup on other pages.

/** Removes the listeners installed for the previous page (View Transitions keep `window` alive). */
let cleanup: null | (() => void) = null;

/** Adds a copy-link `#` button to article headings (h2–h4 with id). */
function setupHeadingAnchors(): void {
  const headings = document.querySelectorAll<HTMLElement>(
    '[data-post-page] .prose :where(h2, h3, h4)[id]'
  );
  headings.forEach((h) => {
    if (h.querySelector('.heading-anchor')) return;
    const id = h.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'heading-anchor';
    btn.textContent = '#';
    btn.setAttribute('aria-label', `Copy link to section: ${h.textContent?.trim() ?? id}`);
    btn.title = 'Copy section link';
    btn.addEventListener('click', async () => {
      const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(id)}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        window.location.hash = id;
      }
      btn.textContent = '✓';
      btn.classList.add('is-copied');
      window.setTimeout(() => {
        btn.textContent = '#';
        btn.classList.remove('is-copied');
      }, 1500);
    });
    h.appendChild(btn);
  });
}

export function setupReadingProgress(): void {
  cleanup?.();
  cleanup = null;

  if (!document.querySelector('[data-post-page]')) {
    document.getElementById('reading-progress')?.remove();
    return;
  }

  setupHeadingAnchors();

  const scroller = document.querySelector<HTMLElement>('.studio-content');
  if (!scroller) return;

  let bar = document.getElementById('reading-progress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'reading-progress';
    bar.setAttribute('aria-hidden', 'true');
    if (scroller.parentElement) {
      scroller.parentElement.insertBefore(bar, scroller);
    } else {
      scroller.prepend(bar);
    }
  }

  let milestone50Fired = false;
  let milestone100Fired = false;

  let raf = 0;
  const update = (): void => {
    const scrollable =
      scroller.scrollHeight > scroller.clientHeight ? scroller : document.documentElement;
    const max = scrollable.scrollHeight - scrollable.clientHeight;
    const ratio = max > 0 ? scrollable.scrollTop / max : 0;
    bar!.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio)).toFixed(4)})`;

    if (max > 200) {
      if (!milestone50Fired && ratio >= 0.5) {
        milestone50Fired = true;
        try {
          window.umami?.track('reading-milestone', { depth: '50%', path: window.location.pathname });
        } catch {}
      }
      if (!milestone100Fired && ratio >= 0.9) {
        milestone100Fired = true;
        try {
          window.umami?.track('reading-milestone', { depth: '100%', path: window.location.pathname });
        } catch {}
      }
    }
  };

  const onScroll = (): void => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      update();
    });
  };

  scroller.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  cleanup = () => {
    scroller.removeEventListener('scroll', onScroll);
    window.removeEventListener('scroll', onScroll);
    if (raf) window.cancelAnimationFrame(raf);
  };
  update();
}
