'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import styles from './AdminEntry.module.css';

/** 视为"本机"的 host，这些地址下总是显示入口 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

/**
 * 页脚的「管理后台」入口。
 *
 * ## 为什么是客户端组件
 * 前台页面是 ISR 静态页。如果在服务端读 `headers()` 判断 host，会把首页、
 * 文章页从静态渲染全部拖成动态渲染 —— 为了一个链接付这个代价不值。
 * 所以判断放在浏览器里做，静态化一点不受影响。
 *
 * ## 显示规则
 * 1. 本地地址（`localhost` / `127.0.0.1`）：直接显示，开发时随手点；
 * 2. 其它域名：只有 `/api/auth/session` 返回已登录才显示。
 *    这样公开站点上的访客看不到任何后台入口，而你自己在任何一台设备上
 *    登录过之后，页脚就会出现这个链接。
 */
export function AdminEntry() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (LOCAL_HOSTS.has(window.location.hostname)) {
      setVisible(true);
      return;
    }

    let alive = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((response) => response.json())
      .then((json: { data?: { authenticated?: boolean } }) => {
        if (alive && json?.data?.authenticated) setVisible(true);
      })
      .catch(() => {
        /* 拿不到会话就当未登录，不显示入口 */
      });

    return () => {
      alive = false;
    };
  }, []);

  if (!visible) return null;

  return (
    <Link href="/admin" className={styles.link} title="进入后台管理">
      管理后台<span aria-hidden="true">↗</span>
    </Link>
  );
}
