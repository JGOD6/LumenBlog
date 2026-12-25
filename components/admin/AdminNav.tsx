'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './AdminNav.module.css';

const ITEMS = [
  { href: '/admin', label: '仪表盘', icon: '◧', exact: true },
  { href: '/admin/posts', label: '文章', icon: '✎', exact: false },
  { href: '/admin/media', label: '媒体库', icon: '▤', exact: false },
  { href: '/admin/comments', label: '评论', icon: '❝', exact: false },
  { href: '/admin/subscribers', label: '订阅者', icon: '✉', exact: false },
  { href: '/admin/settings', label: '设置', icon: '⚙', exact: false },
];

/**
 * 侧边导航。用客户端组件只为了一件事：`usePathname` 高亮当前项。
 * 服务端 layout 拿不到 pathname，靠传参或读 header 都不稳。
 */
export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="后台导航">
      {ITEMS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`${styles.item} ${active ? styles.active : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className={styles.icon} aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
