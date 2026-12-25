'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Reactions.module.css';

type ReactionType = 'like' | 'fire' | 'insight';
type Counts = Record<ReactionType, number>;

const ZERO: Counts = { like: 0, fire: 0, insight: 0 };

interface Item {
  type: ReactionType;
  label: string;
  icon: ReactNode;
}

/**
 * 三个反应按钮。图标手写 SVG —— 与 ADR-008 同一条理由：
 * 这个规模上多一个图标库依赖，比多几十行 path 代价更大。
 */
const ITEMS: Item[] = [
  {
    type: 'like',
    label: '有用',
    icon: (
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M7 10.5V19h9.1a2 2 0 0 0 1.98-1.7l.79-4.9A2 2 0 0 0 16.9 10h-4.05l.84-3.9A1.75 1.75 0 0 0 11.9 4L7 10.5Z"
          strokeLinejoin="round"
        />
        <path d="M4 10.5h3v9H4z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    type: 'fire',
    label: '精彩',
    icon: (
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M12 3s4.5 4.4 4.5 8.4a4.5 4.5 0 0 1-9 0c0-1.5.6-2.9 1.5-4.1.3 1.4 1 2.2 1.9 2.4-.3-2.3.4-4.9 1.1-6.7Z"
          strokeLinejoin="round"
        />
        <path d="M8.2 14.6A4.6 4.6 0 0 0 12 21a4.6 4.6 0 0 0 3.8-6.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    type: 'insight',
    label: '有启发',
    icon: (
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M12 3a6 6 0 0 0-3.4 10.94c.5.35.9.98.9 1.6V16h5v-.46c0-.62.4-1.25.9-1.6A6 6 0 0 0 12 3Z"
          strokeLinejoin="round"
        />
        <path d="M9.5 19h5M10.5 21.5h3" strokeLinecap="round" />
      </svg>
    ),
  },
];

interface ReactionsProps {
  slug: string;
}

export function Reactions({ slug }: ReactionsProps) {
  const [counts, setCounts] = useState<Counts>(ZERO);
  const [mine, setMine] = useState<ReactionType[]>([]);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<ReactionType | null>(null);
  const [pulse, setPulse] = useState<ReactionType | null>(null);
  const [error, setError] = useState('');
  const pulseTimer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/reactions?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload: { ok?: boolean; data?: { counts?: Counts; mine?: ReactionType[] } }) => {
        if (!alive || !payload?.ok || !payload.data) return;
        setCounts(payload.data.counts ?? ZERO);
        setMine(payload.data.mine ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setReady(true);
      });

    return () => {
      alive = false;
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    };
  }, [slug]);

  const flash = (type: ReactionType) => {
    setPulse(type);
    if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(null), 320);
  };

  const toggle = async (type: ReactionType) => {
    if (pending || !ready) return;

    const wasMine = mine.includes(type);
    setPending(type);
    setError('');
    flash(type);

    // 乐观更新：先动 UI，请求回来再以服务端为准
    setMine((prev) => (wasMine ? prev.filter((item) => item !== type) : [...prev, type]));
    setCounts((prev) => ({ ...prev, [type]: Math.max(0, prev[type] + (wasMine ? -1 : 1)) }));

    try {
      const response = await fetch('/api/reactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug, type }),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        data?: { counts?: Counts; mine?: ReactionType[] };
        error?: { message?: string };
      };
      if (!response.ok || !payload?.ok || !payload.data) {
        throw new Error(payload?.error?.message ?? '提交失败');
      }
      setCounts(payload.data.counts ?? ZERO);
      setMine(payload.data.mine ?? []);
    } catch (cause) {
      // 回滚到点击前
      setMine((prev) => (wasMine ? [...prev, type] : prev.filter((item) => item !== type)));
      setCounts((prev) => ({ ...prev, [type]: Math.max(0, prev[type] + (wasMine ? 1 : -1)) }));
      setError(cause instanceof Error ? cause.message : '提交失败，请稍后重试');
    } finally {
      setPending(null);
    }
  };

  const total = counts.like + counts.fire + counts.insight;

  return (
    <div className={styles.wrap}>
      <p className={styles.label}>{total > 0 ? `已有 ${total} 次反应` : '读完了，留个反应？'}</p>

      <div className={styles.group} role="group" aria-label="对这篇文章的反应">
        {ITEMS.map((item) => {
          const active = mine.includes(item.type);
          return (
            <button
              key={item.type}
              type="button"
              className={`${styles.btn} ${pulse === item.type ? styles.pulse : ''}`}
              aria-pressed={active}
              disabled={!ready || pending === item.type}
              onClick={() => void toggle(item.type)}
            >
              <span className={styles.icon} aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
              {counts[item.type] > 0 ? <span className={styles.count}>{counts[item.type]}</span> : null}
            </button>
          );
        })}
      </div>

      {error ? (
        <p className={styles.error} role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}
