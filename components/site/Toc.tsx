'use client';

import { useEffect, useState } from 'react';
import type { TocItem } from '@/lib/markdown';
import styles from './Toc.module.css';

/**
 * 本页目录（FR-202）。
 *
 * 宽屏（≥1024px）：右侧 sticky 列表，随滚动高亮当前章节 —— 由 `.aside` 列承载。
 * 窄屏（<1024px）：右列不存在，改为右下角「目录」浮标 + 从底部升起的抽屉。
 * 两种形态共用同一份 `items` 与同一个 IntersectionObserver，不重复计算。
 *
 * 抽屉的行为按移动端习惯来：点遮罩关、点某一条跳过去并自动关、Esc 关、打开时锁背景滚动。
 */
export function Toc({ items }: { items: TocItem[] }) {
  const [activeId, setActiveId] = useState<string>(items[0]?.id ?? '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (items.length === 0) return;
    const headings = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0];
        if (first) setActiveId(first.target.id);
      },
      // 顶部留出固定头的高度，底部收窄到视口 30%，避免"当前章节"跳来跳去
      { rootMargin: '-88px 0px -68% 0px', threshold: [0, 1] },
    );

    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [items]);

  // 抽屉打开：锁背景滚动 + Esc 关闭
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  const renderItems = (linkClass: string, onNavigate?: () => void) => (
    <ol className={styles.list}>
      {items.map((item) => (
        <li key={item.id} className={item.depth === 3 ? styles.sub : undefined}>
          <a
            href={`#${item.id}`}
            className={`${linkClass} ${activeId === item.id ? styles.active : ''}`}
            aria-current={activeId === item.id ? 'location' : undefined}
            onClick={onNavigate}
          >
            {item.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <nav className={styles.toc} aria-label="本页目录">
        <p className={styles.heading}>目录</p>
        {renderItems(styles.link)}
      </nav>

      {/* 窄屏浮标：宽屏由 CSS 隐藏 */}
      <button
        type="button"
        className={styles.fab}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="toc-sheet"
        aria-haspopup="dialog"
      >
        <span className={styles.fabMark} aria-hidden="true">
          ☰
        </span>
        目录
      </button>

      {open ? (
        <div className={styles.sheetLayer}>
          <div className={styles.sheetBackdrop} onClick={() => setOpen(false)} aria-hidden="true" />
          <div id="toc-sheet" className={styles.sheet} role="dialog" aria-modal="true" aria-label="本页目录">
            <div className={styles.sheetHead}>
              <p className={styles.heading}>目录</p>
              <button
                type="button"
                className={styles.sheetClose}
                onClick={() => setOpen(false)}
                aria-label="关闭目录"
              >
                ✕
              </button>
            </div>
            <div className={styles.sheetBody}>{renderItems(styles.sheetLink, () => setOpen(false))}</div>
          </div>
        </div>
      ) : null}
    </>
  );
}
