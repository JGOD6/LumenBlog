'use client';

import { useEffect } from 'react';

/**
 * 标题锚点增强：点正文里的 `#` 时把「页面 URL + 锚点」写进剪贴板，并短暂显示「已复制」。
 *
 * 为什么用事件委托而不是给每个标题套客户端组件：正文 HTML 是服务端直出的，
 * 一个 document 级监听就能覆盖全站（文章页、独立页都走 .prose），零额外渲染成本。
 * 复制失败（http 非安全上下文、浏览器拒绝权限）时静默降级 —— 跳转锚点的默认行为不受影响。
 */
export function HeadingCopy() {
  useEffect(() => {
    let timer: number | undefined;

    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest<HTMLAnchorElement>('a.heading-anchor');
      if (!anchor) return;

      const hash = anchor.getAttribute('href');
      if (!hash || !hash.startsWith('#')) return;

      const clipboard = navigator.clipboard;
      if (!clipboard) return;

      const url = `${location.origin}${location.pathname}${hash}`;
      void clipboard.writeText(url).then(
        () => {
          anchor.dataset.copied = 'true';
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            delete anchor.dataset.copied;
          }, 1600);
        },
        () => {
          /* 静默失败：不打断阅读，锚点跳转照常 */
        },
      );
    };

    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      window.clearTimeout(timer);
    };
  }, []);

  return null;
}
