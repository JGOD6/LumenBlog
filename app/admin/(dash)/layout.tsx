import Link from 'next/link';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AdminNav } from '@/components/admin/AdminNav';
import { LogoutButton } from '@/components/admin/LogoutButton';
import { DEFAULT_ADMIN_PASSWORD, getSession, usingDefaultPassword } from '@/lib/auth';
import { getSite } from '@/lib/settings';
import styles from './admin.module.css';

/**
 * 后台外壳：侧边栏 + 内容区。
 *
 * 守卫放在这里（而不是 middleware）：middleware 跑在 Edge Runtime，
 * 而会话校验用的是 node:crypto 的 HMAC，在 Edge 里要重写一套 Web Crypto 实现。
 * 这个项目的部署形态是单机 Node（见 README「已知边界」），没有理由为它付这份复杂度。
 * 每个 page 还会各自再校验一次并带上精确的 `next`，见 requireSessionForPage。
 */
export const metadata: Metadata = {
  title: { default: '后台', template: '%s · 后台' },
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) {
    // layout 拿不到当前 pathname，用 referer 的路径推断"登录后回哪"，
    // 拿不到就回仪表盘；登录页会再校验一次只接受站内相对路径。
    const referer = (await headers()).get('referer');
    let next = '/admin';
    if (referer) {
      try {
        const path = new URL(referer).pathname;
        if (path.startsWith('/admin') && path !== '/admin/login') next = path;
      } catch {
        /* referer 不是合法 URL，忽略 */
      }
    }
    redirect(`/admin/login?next=${encodeURIComponent(next)}`);
  }
  const site = getSite();

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <Link href="/admin" className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {site.name.slice(0, 1)}
          </span>
          <span className={styles.brandText}>
            <strong>{site.name}</strong>
            <small>后台</small>
          </span>
        </Link>

        <AdminNav />

        <div className={styles.sidebarFoot}>
          <Link href="/" className={styles.siteLink} target="_blank" rel="noreferrer">
            查看站点 ↗
          </Link>
          <div className={styles.account}>
            <span className={styles.who}>{session.username}</span>
            <LogoutButton />
          </div>
        </div>
      </aside>

      <main className={styles.main}>
        {usingDefaultPassword() ? (
          <div className={styles.defaultWarning} role="status">
            <span>
              这个实例仍在使用模板默认密码 <code>{DEFAULT_ADMIN_PASSWORD}</code>，任何知道它的人都能进后台。
              上线前请立刻修改。
            </span>
            <Link href="/admin/settings">去改密码 →</Link>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
