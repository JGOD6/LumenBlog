'use client';

import { useEffect } from 'react';

/**
 * Service Worker 注册（FR-703）。
 *
 * 三个刻意的选择：
 * 1. **只在生产注册**。`next dev` 每次改动都换 chunk 名，SW 的预缓存策略只会让调试
 *    时分不清"改的东西没生效"还是"缓存没清"，得不偿失。
 * 2. **等 load 之后再注册**。首屏渲染、字体、封面图都要抢带宽，SW 的 install
 *    会预缓存七八个资源，挤在一起会拖慢 LCP。
 * 3. **发现新版本时让新 worker 立刻接管并刷新一次**。博客内容更新后读者不刷新，
 *    可能一直看旧缓存页；只刷新一次、用 sessionStorage 记账，避免死循环。
 *
 * 失败一律静默：SW 只是加速与离线兜底，装不上不影响任何功能。
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          // 已经有一个在等的新版本（上次打开时下载完但没接管）
          registration.waiting?.postMessage('SKIP_WAITING');

          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              // 有 controller 说明这是"更新"而不是"首次安装"，可以让它马上接管
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                installing.postMessage('SKIP_WAITING');
              }
            });
          });
        })
        .catch(() => {
          /* SW 注册失败不影响站点 */
        });
    };

    // 只在真正发生"换版本"时刷新一次，sessionStorage 做闸门
    const onControllerChange = () => {
      if (sessionStorage.getItem('lumen-sw-reloaded') === '1') return;
      sessionStorage.setItem('lumen-sw-reloaded', '1');
      location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });

    return () => {
      window.removeEventListener('load', register);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  return null;
}
