'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './ShareBar.module.css';

interface ShareBarProps {
  /** 站内路径，用于服务端渲染出可用的初始链接；挂载后会换成浏览器里的真实地址 */
  path: string;
  title: string;
}

export function ShareBar({ path, title }: ShareBarProps) {
  const [url, setUrl] = useState(path);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setUrl(window.location.href);
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flash = () => {
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1800);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      flash();
      return;
    } catch {
      // 降级：http 页面或旧浏览器里 navigator.clipboard 不可用
    }

    const area = document.createElement('textarea');
    area.value = url;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      flash();
    } catch {
      // 复制失败就不提示"已复制"，避免骗用户
    }
    document.body.removeChild(area);
  };

  const systemShare = async () => {
    try {
      await navigator.share({ title, url });
    } catch {
      // 用户取消分享，忽略
    }
  };

  const weibo = `https://service.weibo.com/share/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`;
  const x = `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`;

  return (
    <div className={styles.bar}>
      <span className={styles.label} aria-hidden="true">
        分享
      </span>

      <button type="button" className={`${styles.btn} ${copied ? styles.done : ''}`} onClick={copy}>
        <span className={styles.icon} aria-hidden="true">
          {copied ? (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M5 12.5l4.5 4.5L19 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M10 13.5a4 4 0 0 0 5.66 0l2.83-2.83a4 4 0 0 0-5.66-5.66l-1.42 1.42" strokeLinecap="round" />
              <path d="M14 10.5a4 4 0 0 0-5.66 0L5.5 13.33a4 4 0 0 0 5.66 5.66l1.42-1.42" strokeLinecap="round" />
            </svg>
          )}
        </span>
        <span aria-live="polite">{copied ? '已复制' : '复制链接'}</span>
      </button>

      {canShare ? (
        <button type="button" className={styles.btn} onClick={systemShare}>
          <span className={styles.icon} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" strokeLinecap="round" />
            </svg>
          </span>
          分享…
        </button>
      ) : null}

      <a className={styles.btn} href={weibo} target="_blank" rel="noopener noreferrer">
        微博
      </a>
      <a className={styles.btn} href={x} target="_blank" rel="noopener noreferrer">
        X
      </a>
    </div>
  );
}
