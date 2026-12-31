type SiteStatKey = 'hits' | 'visitors' | 'reactions' | 'hits24h' | 'visitors24h';
type SiteStats = Partial<Record<SiteStatKey, number | null>>;

let statsPromise: Promise<SiteStats | null> | null = null;

function loadStats(): Promise<SiteStats | null> {
  statsPromise ??= fetch('/api/site-stats.json')
    .then((res) => (res.ok ? (res.json() as Promise<SiteStats>) : null))
    .catch(() => null);
  return statsPromise;
}

async function renderStats() {
  const nodes = document.querySelectorAll<HTMLElement>('[data-site-stat]');
  if (!nodes.length) return;

  const stats = await loadStats();
  if (!stats) return;

  nodes.forEach((node) => {
    const value = stats[node.dataset.siteStat as SiteStatKey];
    if (typeof value === 'number') node.textContent = value.toLocaleString('en-US');
  });
}

document.addEventListener('astro:page-load', renderStats);
renderStats();
