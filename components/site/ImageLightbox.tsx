'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './ImageLightbox.module.css';

/**
 * 正文图片灯箱（FR-206）。
 *
 * 与 HeadingCopy 同一套思路：正文 HTML 是服务端直出的，所以用**一个 document 级委托**接管
 * 所有 `.prose img` 的点击，不给每张图套客户端组件。图片外面如果套了链接（`[![alt](img)](url)`），
 * 就尊重链接、不开灯箱 —— 作者用链接表达"点这里跳走"，这个意图优先。
 *
 * 边界：
 * - 只收同一篇文章里的图，`←/→` 在本文内循环，不跨文章
 * - Esc 关闭、点遮罩关闭、点关闭按钮关闭；关闭时把焦点还回原来那张图
 * - 打开期间锁 `body` 滚动，避免背景跟着滑
 * - 没有 JS 时 `<img>` 照常显示，灯箱只是增强（渐进增强，不影响任何内容可读性）
 */
type Shot = { src: string; alt: string };

export function ImageLightbox() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [index, setIndex] = useState(-1);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setIndex(-1);
    // 等一帧再还焦点：此时 overlay 已经卸载，不会抢回 focus
    requestAnimationFrame(() => restoreTo.current?.focus?.());
    restoreTo.current = null;
  }, []);

  // 打开：document 级委托
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const img = target.closest('img');
      if (!(img instanceof HTMLImageElement)) return;
      if (!img.closest('.prose')) return; // 只接管正文，页头/卡片/后台都不管
      if (img.closest('a')) return; // 作者给了链接，尊重链接

      const host = img.closest('.prose');
      if (!host) return;
      const all = Array.from(host.querySelectorAll('img')).filter((el) => el.closest('.prose') === host);
      const at = all.indexOf(img);
      if (at < 0) return;

      event.preventDefault();
      restoreTo.current = img;
      setShots(all.map((el) => ({ src: el.currentSrc || el.src, alt: el.alt })));
      setIndex(at);
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // 打开后的键盘与滚动锁
  useEffect(() => {
    if (index < 0) return;
    closeRef.current?.focus();

    const total = shots.length;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowRight' && total > 1) {
        event.preventDefault();
        setIndex((current) => (current + 1) % total);
      } else if (event.key === 'ArrowLeft' && total > 1) {
        event.preventDefault();
        setIndex((current) => (current - 1 + total) % total);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [index, shots.length, close]);

  const current = index >= 0 ? shots[index] : undefined;
  const hasMany = shots.length > 1;
  const counter = useMemo(() => `${index + 1} / ${shots.length}`, [index, shots.length]);

  if (!current) return null;

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label={current.alt ? `图片预览：${current.alt}` : '图片预览'}
      onClick={(event) => {
        // 只有点到遮罩本身才关；点图片、点按钮不算
        if (event.target === event.currentTarget) close();
      }}
    >
      <figure className={styles.figure}>
        {/* 原图直出，不走优化器 —— 与本项目其它图片一致（见 next.config.ts 注释） */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.image} src={current.src} alt={current.alt} />
        {current.alt ? <figcaption className={styles.caption}>{current.alt}</figcaption> : null}
      </figure>

      <div className={styles.bar}>
        {hasMany ? (
          <>
            <button
              type="button"
              className={styles.nav}
              onClick={() => setIndex((i) => (i - 1 + shots.length) % shots.length)}
              aria-label="上一张"
            >
              ←
            </button>
            <span className={styles.counter} aria-live="polite">
              {counter}
            </span>
            <button
              type="button"
              className={styles.nav}
              onClick={() => setIndex((i) => (i + 1) % shots.length)}
              aria-label="下一张"
            >
              →
            </button>
          </>
        ) : null}
        <a className={styles.raw} href={current.src} target="_blank" rel="noopener noreferrer">
          原图
        </a>
        <button type="button" className={styles.close} onClick={close} ref={closeRef} aria-label="关闭预览">
          ✕
        </button>
      </div>
    </div>
  );
}
