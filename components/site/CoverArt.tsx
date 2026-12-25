import type { CSSProperties } from 'react';
import { hashString } from '@/lib/text';
import styles from './CoverArt.module.css';

/**
 * 没有封面图时的确定性装饰封面。
 * 用 slug 哈希在 6 组品牌同族配色里选一组，因此同一篇文章每次渲染的颜色都一样，
 * 不引入任何图片请求（也避免 AI 配图与正文气质不符）。
 */
const PALETTES: Array<{ c1: string; c2: string }> = [
  { c1: '#4f46e5', c2: '#06b6d4' },
  { c1: '#7c3aed', c2: '#2563eb' },
  { c1: '#0d9488', c2: '#0ea5e9' },
  { c1: '#d97706', c2: '#e11d48' },
  { c1: '#475569', c2: '#6366f1' },
  { c1: '#059669', c2: '#22d3ee' },
];

export function CoverArt({ seed, className }: { seed: string; className?: string }) {
  const hash = hashString(seed);
  const palette = PALETTES[hash % PALETTES.length] ?? PALETTES[0]!;
  const x1 = 18 + (hash % 30);
  const y1 = 22 + ((hash >> 3) % 26);
  const x2 = 62 + ((hash >> 6) % 26);
  const y2 = 58 + ((hash >> 9) % 30);

  const style = {
    '--c1': palette.c1,
    '--c2': palette.c2,
    '--x1': `${x1}%`,
    '--y1': `${y1}%`,
    '--x2': `${x2}%`,
    '--y2': `${y2}%`,
  } as CSSProperties;

  return (
    <div className={`${styles.cover} ${className ?? ''}`} style={style} aria-hidden="true">
      <span className={styles.grid} />
      <span className={styles.ring} />
    </div>
  );
}
