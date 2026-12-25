'use client';

import { useEffect } from 'react';

/**
 * 代码块复制：用一次事件委托处理全站所有 .copy-btn，
 * 这样每个代码块都不需要单独 hydrate（文章页 JS 预算很紧）。
 */
export function CodeCopy() {
  useEffect(() => {
    let timer: number | undefined;

    const onClick = async (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('.copy-btn');
      if (!button) return;

      const block = button.closest('.code-block');
      const code = block?.querySelector('pre code')?.textContent ?? '';
      if (!code) return;

      try {
        await navigator.clipboard.writeText(code);
        button.dataset.copied = 'true';
        button.textContent = '已复制';
      } catch {
        button.textContent = '复制失败';
      }

      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        delete button.dataset.copied;
        button.textContent = '复制';
      }, 1600);
    };

    document.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('click', onClick);
      window.clearTimeout(timer);
    };
  }, []);

  return null;
}
