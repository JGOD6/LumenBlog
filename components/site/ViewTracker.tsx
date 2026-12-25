'use client';

import { useEffect } from 'react';

/**
 * 浏览上报（FR-402）：挂载后延迟一段时间再发，避免"点进来就退出"也算一次。
 *
 * 用 sessionStorage 记一笔，同一个标签页里反复刷新/回退不重复计数；
 * 换个标签页或换天会重新计 —— 这与"浏览量"的直觉一致。
 */
interface ViewTrackerProps {
  slug: string;
  /** 延迟毫秒数：给首屏让路，也让快速跳出不计入 */
  delay?: number;
}

export function ViewTracker({ slug, delay = 1200 }: ViewTrackerProps) {
  useEffect(() => {
    const key = `lumen:viewed:${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // 隐私模式下 sessionStorage 可能不可用：不记标记，照常上报
    }

    const timer = window.setTimeout(() => {
      void fetch('/api/views', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug }),
        // 用户可能在请求发出前关掉页面，keepalive 让请求走完
        keepalive: true,
      }).catch(() => undefined);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [slug, delay]);

  return null;
}
