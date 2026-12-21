// Client-side controller for /arcade Trophy Room + git-wrapped style Share Preview Modal.
import { TOTAL_ACHIEVEMENT_XP } from '@/data/achievements';
import { getUnlockedIds } from '@/scripts/core/achievements';

type CardTheme = 'dark' | 'light' | 'matrix';

interface CardStats {
  rank: string;
  unlockedCount: number;
  totalCount: number;
  earnedXp: number;
  pct: number;
  tierUnlocked: Record<string, number>;
  tierTotals: Record<string, number>;
}

function rankFor(ratio: number): string {
  if (ratio >= 1) return 'RANK · S-TIER LEGEND';
  if (ratio >= 0.7) return 'RANK · ARCHITECT';
  if (ratio >= 0.45) return 'RANK · HACKER';
  if (ratio >= 0.2) return 'RANK · EXPLORER';
  return 'RANK · ROOKIE';
}

function detectCurrentTheme(): CardTheme {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'matrix') return 'matrix';
  if (attr === 'dark' || document.documentElement.classList.contains('dark')) return 'dark';
  return 'light';
}

function renderScoreCardPng(stats: CardStats, theme: CardTheme): Promise<Blob | null> {
  return new Promise((resolve) => {
    const W = 1200;
    const H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);

    const isMatrix = theme === 'matrix';
    const isDark = isMatrix || theme === 'dark';

    const c = isMatrix
      ? {
          bg: '#080d08',
          card: '#0f180f',
          border: '#00cc52',
          shadow: '#020502',
          fg: '#00ff66',
          dim: '#00cc52',
          accent: '#00ff66',
          gold: '#33ff85',
          cyan: '#00ff66',
          green: '#00ff66',
        }
      : isDark
        ? {
            bg: '#18181b',
            card: '#212126',
            border: '#3f3f46',
            shadow: '#09090b',
            fg: '#f4f4f5',
            dim: '#a1a1aa',
            accent: '#e11d48',
            gold: '#fbbf24',
            cyan: '#38bdf8',
            green: '#4ade80',
          }
        : {
            bg: '#ececed',
            card: '#f7f7f9',
            border: '#18181b',
            shadow: '#c4c4cb',
            fg: '#18181b',
            dim: '#52525b',
            accent: '#e11d48',
            gold: '#d97706',
            cyan: '#0284c7',
            green: '#16a34a',
          };

    // Background + subtle vertical IDE grid
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    for (let x = 64; x < W; x += 64) {
      ctx.fillRect(x, 0, 1, H);
    }

    // Outer Pixel Cabinet Box + Hard Offset Shadow
    const pad = 48;
    const boxW = W - pad * 2;
    const boxH = H - pad * 2;
    ctx.fillStyle = c.shadow;
    ctx.fillRect(pad + 10, pad + 10, boxW, boxH);
    ctx.fillStyle = c.card;
    ctx.fillRect(pad, pad, boxW, boxH);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 4;
    ctx.strokeRect(pad, pad, boxW, boxH);

    // Top bar: Rank Medal + URL
    ctx.fillStyle = c.gold;
    ctx.fillRect(pad + 40, pad + 38, 340, 42);
    ctx.fillStyle = isMatrix ? '#080d08' : '#18181b';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(stats.rank, pad + 58, pad + 60);

    ctx.fillStyle = c.dim;
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('DAWN.IO.VN/ARCADE', W - pad - 40, pad + 60);
    ctx.textAlign = 'left';

    // Divider
    ctx.fillStyle = c.border;
    ctx.fillRect(pad + 40, pad + 102, boxW - 80, 3);

    // Main Title
    ctx.fillStyle = c.fg;
    ctx.font = 'bold 42px "Press Start 2P", "JetBrains Mono", monospace';
    ctx.fillText('TROPHY ROOM', pad + 40, pad + 168);

    ctx.fillStyle = c.dim;
    ctx.font = '22px "JetBrains Mono", monospace';
    ctx.fillText('SECRET HUNTER PROGRESS CARD · DAWN STUDIO', pad + 40, pad + 216);

    // 2 Big Metric Boxes
    const drawStatBox = (x: number, y: number, w: number, h: number, label: string, val: string, valColor: string) => {
      ctx.fillStyle = c.shadow;
      ctx.fillRect(x + 6, y + 6, w, h);
      ctx.fillStyle = c.bg;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = c.dim;
      ctx.font = 'bold 18px "JetBrains Mono", monospace';
      ctx.fillText(label, x + 26, y + 36);

      ctx.fillStyle = valColor;
      ctx.font = 'bold 58px "JetBrains Mono", monospace';
      ctx.fillText(val, x + 26, y + 98);
    };

    const statY = pad + 256;
    const halfW = (boxW - 80 - 28) / 2;
    drawStatBox(pad + 40, statY, halfW, 136, 'BADGES UNLOCKED', `${stats.unlockedCount} / ${stats.totalCount}`, c.gold);
    drawStatBox(pad + 40 + halfW + 28, statY, halfW, 136, 'TOTAL EXPERIENCE', `${stats.earnedXp} XP`, c.cyan);

    // XP Progress Bar
    const barY = pad + 428;
    const barW = boxW - 80;
    ctx.fillStyle = c.dim;
    ctx.font = 'bold 17px "JetBrains Mono", monospace';
    ctx.fillText(`COMPLETION · ${stats.pct}%`, pad + 40, barY);

    const tiers = [
      { k: 'COMMON', color: c.green },
      { k: 'RARE', color: c.cyan },
      { k: 'EPIC', color: c.gold },
      { k: 'LEGENDARY', color: c.accent },
    ];
    let tx = W - pad - 40;
    ctx.textAlign = 'right';
    for (let i = tiers.length - 1; i >= 0; i--) {
      const t = tiers[i];
      const txt = `${t.k} ${stats.tierUnlocked[t.k] ?? 0}/${stats.tierTotals[t.k] ?? 0}`;
      ctx.fillStyle = t.color;
      ctx.fillText(txt, tx, barY);
      tx -= ctx.measureText(txt).width + 26;
    }
    ctx.textAlign = 'left';

    const trackY = barY + 22;
    ctx.fillStyle = c.bg;
    ctx.fillRect(pad + 40, trackY, barW, 30);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(pad + 40, trackY, barW, 30);

    const fillW = Math.max(0, Math.round(((barW - 8) * stats.pct) / 100));
    if (fillW > 0) {
      ctx.fillStyle = c.accent;
      ctx.fillRect(pad + 44, trackY + 4, fillW, 22);
    }

    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function flashBtn(btn: HTMLElement | null, msg: string): void {
  if (!btn) return;
  const orig = btn.dataset.origLabel ?? btn.textContent ?? '';
  btn.dataset.origLabel = orig;
  btn.textContent = msg;
  setTimeout(() => {
    btn.textContent = orig;
  }, 1600);
}

function setupArcadeTrophyRoom(): void {
  const container = document.getElementById('arcade-achievements');
  if (!container) return;

  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ach-card]'));
  const filterBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ach-filter]'));

  // Modal controls
  const openShareBtn = document.getElementById('ach-open-share');
  const modal = document.getElementById('ach-share-modal');
  const closeShareBtn = document.getElementById('ach-close-share');
  const previewImg = document.getElementById('ach-share-preview') as HTMLImageElement | null;
  const themeBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-card-theme]'));
  const copyPngBtn = document.getElementById('ach-share-copy-png');
  const downloadPngBtn = document.getElementById('ach-share-download-png');
  const nativeShareBtn = document.getElementById('ach-share-native') as HTMLButtonElement | null;
  const copyLinkBtn = document.getElementById('ach-share-copy-link');
  const shareXLink = document.getElementById('ach-share-x') as HTMLAnchorElement | null;
  const shareFbLink = document.getElementById('ach-share-fb') as HTMLAnchorElement | null;
  const shareLiLink = document.getElementById('ach-share-li') as HTMLAnchorElement | null;
  const shareThreadsLink = document.getElementById('ach-share-threads') as HTMLAnchorElement | null;
  const shareRedditLink = document.getElementById('ach-share-reddit') as HTMLAnchorElement | null;

  let activeFilter = 'all';
  let previewTheme: CardTheme = detectCurrentTheme();
  let currentBlob: Blob | null = null;
  let previewUrl: string | null = null;

  let latestStats: CardStats = {
    rank: 'RANK · ROOKIE',
    unlockedCount: 0,
    totalCount: cards.length,
    earnedXp: 0,
    pct: 0,
    tierUnlocked: { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 },
    tierTotals: { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 },
  };

  const applyFilter = () => {
    let visible = 0;
    cards.forEach((card) => {
      const state = card.dataset.achState ?? 'locked';
      const isSecret = card.dataset.achSecret === 'true';
      const show =
        activeFilter === 'all' ||
        (activeFilter === 'secret' ? isSecret : activeFilter === state);
      card.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    const emptyEl = document.getElementById('ach-empty-state');
    if (emptyEl) emptyEl.hidden = visible > 0;
  };

  const refreshPreview = async () => {
    const blob = await renderScoreCardPng(latestStats, previewTheme);
    if (!blob) return;
    currentBlob = blob;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(blob);
    if (previewImg) {
      previewImg.src = previewUrl;
      previewImg.classList.remove('hidden');
      previewImg.classList.add('block');
    }
  };

  const render = () => {
    const unlocked = new Set(getUnlockedIds());
    let earnedXp = 0;
    const tierUnlocked: Record<string, number> = { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };
    const tierTotals: Record<string, number> = { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };

    cards.forEach((card) => {
      const id = card.dataset.achCard ?? '';
      const tier = card.dataset.achTier ?? 'COMMON';
      tierTotals[tier] = (tierTotals[tier] ?? 0) + 1;

      const isUnlocked = unlocked.has(id);
      card.dataset.achState = isUnlocked ? 'unlocked' : 'locked';

      if (isUnlocked) {
        earnedXp += Number(card.dataset.achXp ?? 0);
        tierUnlocked[tier] = (tierUnlocked[tier] ?? 0) + 1;

        const color = card.dataset.achColor ?? 'var(--px-gold)';
        card.classList.remove('opacity-70');
        card.style.borderColor = color;

        const iconBox = card.querySelector<HTMLElement>('[data-ach-icon-box]');
        const svgPath = card.querySelector<SVGPathElement>('[data-ach-svg-path]');
        const titleEl = card.querySelector<HTMLElement>('[data-ach-title-el]');
        const textEl = card.querySelector<HTMLElement>('[data-ach-text]');

        if (iconBox) {
          iconBox.style.borderColor = color;
          iconBox.style.color = color;
        }
        if (svgPath && card.dataset.achIconPath) {
          svgPath.setAttribute('d', card.dataset.achIconPath);
        }
        if (titleEl && card.dataset.achTitle) {
          titleEl.textContent = card.dataset.achTitle;
        }
        if (textEl && card.dataset.achDesc) {
          textEl.textContent = card.dataset.achDesc;
        }
        const actionEl = card.querySelector<HTMLElement>('[data-ach-action]');
        if (actionEl) actionEl.style.display = 'none';
      }
    });

    // Update live filter counts
    const secretCount = cards.filter((c) => c.dataset.achSecret === 'true').length;
    const lockedCount = cards.length - unlocked.size;
    filterBtns.forEach((btn) => {
      const key = btn.dataset.achFilter;
      if (key === 'all') btn.textContent = `ALL (${cards.length})`;
      else if (key === 'unlocked') btn.textContent = `UNLOCKED (${unlocked.size})`;
      else if (key === 'locked') btn.textContent = `LOCKED (${lockedCount})`;
      else if (key === 'secret') btn.textContent = `SECRET (${secretCount})`;
    });

    const ratio = cards.length > 0 ? unlocked.size / cards.length : 0;
    const pct = Math.round((earnedXp / TOTAL_ACHIEVEMENT_XP) * 100);
    const rank = rankFor(ratio);

    latestStats = {
      rank,
      unlockedCount: unlocked.size,
      totalCount: cards.length,
      earnedXp,
      pct,
      tierUnlocked,
      tierTotals,
    };

    const countEl = document.getElementById('ach-count');
    const xpEl = document.getElementById('ach-xp');
    const xpDetailEl = document.getElementById('ach-xp-detail');
    const xpBarEl = document.getElementById('ach-xp-bar');
    const rankEl = document.getElementById('ach-rank-medal');

    if (countEl) countEl.textContent = `${unlocked.size}/${cards.length}`;
    if (xpEl) xpEl.textContent = String(earnedXp);
    if (xpDetailEl) xpDetailEl.textContent = `${earnedXp} / ${TOTAL_ACHIEVEMENT_XP} XP (${pct}%)`;
    if (xpBarEl) xpBarEl.style.width = `${pct}%`;
    if (rankEl) rankEl.textContent = rank;

    Object.keys(tierTotals).forEach((t) => {
      const el = container.querySelector<HTMLElement>(`[data-tier-count="${t}"]`);
      if (el) el.textContent = `${tierUnlocked[t] ?? 0}/${tierTotals[t]}`;
    });

    const shareText = `I unlocked ${unlocked.size}/${cards.length} secret pixel badges (${earnedXp} XP · ${rank}) at Dawn Studio Trophy Room!`;
    const shareUrl = `${window.location.origin}/arcade`;
    const encText = encodeURIComponent(shareText);
    const encUrl = encodeURIComponent(shareUrl);

    if (shareXLink) {
      shareXLink.href = `https://x.com/intent/tweet?text=${encText}&url=${encUrl}`;
    }
    if (shareFbLink) {
      shareFbLink.href = `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`;
    }
    if (shareLiLink) {
      shareLiLink.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`;
    }
    if (shareThreadsLink) {
      shareThreadsLink.href = `https://www.threads.net/intent/post?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
    }
    if (shareRedditLink) {
      shareRedditLink.href = `https://www.reddit.com/submit?url=${encUrl}&title=${encText}`;
    }

    applyFilter();
  };

  const openModal = () => {
    if (!modal) return;
    previewTheme = detectCurrentTheme();
    themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cardTheme === previewTheme)));
    modal.hidden = false;
    void refreshPreview();
  };

  const closeModal = () => {
    if (!modal) return;
    modal.hidden = true;
  };

  filterBtns.forEach((btn) => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.achFilter ?? 'all';
      filterBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      applyFilter();
    });
  });

  if (openShareBtn && openShareBtn.dataset.bound !== '1') {
    openShareBtn.dataset.bound = '1';
    openShareBtn.addEventListener('click', openModal);
  }
  if (closeShareBtn && closeShareBtn.dataset.bound !== '1') {
    closeShareBtn.dataset.bound = '1';
    closeShareBtn.addEventListener('click', closeModal);
  }
  if (modal && modal.dataset.bound !== '1') {
    modal.dataset.bound = '1';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  themeBtns.forEach((btn) => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      previewTheme = (btn.dataset.cardTheme as CardTheme) || 'dark';
      themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      void refreshPreview();
    });
  });

  const downloadBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dawn-arcade-${previewTheme}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (copyPngBtn && copyPngBtn.dataset.bound !== '1') {
    copyPngBtn.dataset.bound = '1';
    copyPngBtn.addEventListener('click', async () => {
      const blob = currentBlob ?? (await renderScoreCardPng(latestStats, previewTheme));
      if (!blob) return;
      try {
        if (navigator.clipboard && 'ClipboardItem' in window) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          flashBtn(copyPngBtn, 'COPIED PNG!');
          return;
        }
      } catch {
        // Fallback to download
      }
      downloadBlob(blob);
      flashBtn(copyPngBtn, 'SAVED PNG!');
    });
  }

  if (downloadPngBtn && downloadPngBtn.dataset.bound !== '1') {
    downloadPngBtn.dataset.bound = '1';
    downloadPngBtn.addEventListener('click', async () => {
      const blob = currentBlob ?? (await renderScoreCardPng(latestStats, previewTheme));
      if (!blob) return;
      downloadBlob(blob);
      flashBtn(downloadPngBtn, 'SAVED!');
    });
  }

  if (nativeShareBtn && typeof navigator.share === 'function') {
    nativeShareBtn.hidden = false;
    if (nativeShareBtn.dataset.bound !== '1') {
      nativeShareBtn.dataset.bound = '1';
      nativeShareBtn.addEventListener('click', async () => {
        const shareUrl = `${window.location.origin}/arcade`;
        const shareText = `I unlocked ${latestStats.unlockedCount}/${latestStats.totalCount} secret pixel badges (${latestStats.earnedXp} XP · ${latestStats.rank}) at Dawn Studio!`;
        const blob = currentBlob ?? (await renderScoreCardPng(latestStats, previewTheme));
        try {
          if (blob) {
            const file = new File([blob], `dawn-arcade-${previewTheme}.png`, { type: 'image/png' });
            if (navigator.canShare?.({ files: [file] })) {
              await navigator.share({ title: 'Dawn Studio Trophy Room', text: shareText, url: shareUrl, files: [file] });
              return;
            }
          }
          await navigator.share({ title: 'Dawn Studio Trophy Room', text: shareText, url: shareUrl });
        } catch {
          // User cancelled native share sheet
        }
      });
    }
  }

  if (copyLinkBtn && copyLinkBtn.dataset.bound !== '1') {
    copyLinkBtn.dataset.bound = '1';
    copyLinkBtn.addEventListener('click', () => {
      const shareUrl = `${window.location.origin}/arcade`;
      navigator.clipboard?.writeText(shareUrl).catch(() => {});
      flashBtn(copyLinkBtn, 'LINK COPIED!');
    });
  }

  render();
  window.addEventListener('dawn:achievement-unlocked', render);
}

setupArcadeTrophyRoom();
document.addEventListener('astro:page-load', setupArcadeTrophyRoom);
