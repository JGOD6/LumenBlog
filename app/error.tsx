'use client';

import { useEffect } from 'react';
import styles from './not-found.module.css';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // 前端只记摘要，详细信息应出现在服务端日志里（含 requestId）
    console.error('[app] 渲染出错：', error.message, error.digest ?? '');
  }, [error]);

  return (
    <main className={styles.wrap}>
      <div className={styles.inner}>
        <p className={styles.code} aria-hidden="true">
          500
        </p>
        <h1 className={styles.title}>出了点问题</h1>
        <p className={styles.desc}>
          页面没能正常渲染。可以先重试，如果一直这样，说明是数据或构建的问题。
        </p>
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={reset}>
            重试
          </button>
          {/* 错误边界里刻意用原生 <a>：路由状态可能已坏，整页刷新最稳 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="btn" href="/">
            回首页
          </a>
        </div>
      </div>
    </main>
  );
}
