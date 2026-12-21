import { useEffect, useState } from 'react';
import type { ActivityItem } from '@/pages/api/activity.json';

const DOT: Record<string, string> = {
  book: 'bg-amber-500',
  blog: 'bg-sky-500',
  github: 'bg-blue-500',
};

const TTL_MS = 5 * 60 * 1000;
let cachedActivity: ActivityItem[] | null = null;
let cachedActivityAt = 0;

export default function RecentActivity() {
  const [items, setItems] = useState<ActivityItem[] | null>(
    cachedActivity && Date.now() - cachedActivityAt < TTL_MS ? cachedActivity : null
  );
  const [error, setError] = useState(false);

  useEffect(() => {
    if (cachedActivity && Date.now() - cachedActivityAt < TTL_MS) return;
    let alive = true;
    fetch('/api/activity.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: ActivityItem[]) => {
        cachedActivity = d;
        cachedActivityAt = Date.now();
        if (alive) setItems(d);
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (error) {
    return <p className="px-3 py-2 text-xs text-(--fg-faint)">activity unavailable</p>;
  }

  if (!items) {
    return (
      <div className="px-3 py-2" aria-busy="true" aria-label="Loading recent activity">
        <div className="rounded-xl border border-(--border) p-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="mb-2 h-3 animate-pulse rounded-full bg-(--border)" style={{ width: `${100 - i * 25}%` }} />
          ))}
        </div>
      </div>
    );
  }

  if (!items.length) {
    return <div className="px-3 py-2"><div className="rounded-xl border border-(--border) p-3 text-[13px] text-(--fg-dim)">No recent activity.</div></div>;
  }

  return (
    <div className="space-y-1.5 px-3 py-2">
      {items.slice(0, 4).map((e, i) => {
        const linkProps = e.url
          ? { href: e.url, ...(e.url.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' }) }
          : {};
        const Tag = e.url ? 'a' : 'div';
        const interactiveCls = e.url
          ? 'cursor-pointer transition-colors hover:border-(--border-hover) hover:bg-(--bg-alt)'
          : '';
        return (
          <Tag
            key={`${e.type}-${i}`}
            {...linkProps}
            data-track-event={`activity-${e.type}`}
            className={`grid ${e.imageUrl ? 'grid-cols-[40px_1fr]' : 'grid-cols-[16px_1fr]'} items-center gap-3 rounded-xl border border-(--border) bg-(--bg) p-2.5 no-underline ${interactiveCls}`}
          >
            {e.imageUrl ? (
              <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-md border border-(--border) bg-(--bg-alt)">
                <img
                  src={e.imageUrl}
                  alt=""
                  width={40}
                  height={40}
                  loading="lazy"
                  decoding="async"
                  onError={(ev) => {
                    const img = ev.currentTarget;
                    img.style.display = 'none';
                  }}
                  className="h-10 w-10 object-cover"
                />
              </span>
            ) : (
              <span className={`mx-auto h-2 w-2 rounded-full ${DOT[e.type] ?? 'bg-blue-500'}`} />
            )}
            <span className="min-w-0">
              {e.meta && <span className="block font-mono text-xs uppercase tracking-[0.06em] text-(--fg-faint)">{e.meta}</span>}
              <strong className="block font-medium leading-snug">{e.title}</strong>
              <span className="mt-0.5 block truncate text-[13px] leading-snug text-(--fg-dim)">
                {e.subtitle || e.type}
              </span>
            </span>
          </Tag>
        );
      })}
    </div>
  );
}