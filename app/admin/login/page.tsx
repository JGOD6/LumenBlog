import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/admin/AuthForm';
import { DEFAULT_ADMIN_PASSWORD, getSession, isInitialized } from '@/lib/auth';
import { getSite } from '@/lib/settings';
import styles from './login.module.css';

export const metadata: Metadata = {
  title: '登录后台',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function AdminLoginPage({ searchParams }: LoginPageProps) {
  const site = getSite();
  const session = await getSession();
  if (session) redirect('/admin');

  const params = await searchParams;
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  // 只接受站内相对路径，避免被构造成开放重定向
  const nextPath = raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/admin';

  return (
    <main className={styles.page}>
      <div className={styles.aurora} aria-hidden="true" />
      <div className={styles.shell}>
        <aside className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            {site.name.slice(0, 1)}
          </span>
          <h2 className={styles.brandTitle}>{site.title}</h2>
          <p className={styles.brandLead}>后台管理 · 写作与内容维护</p>
          <ul className={styles.features}>
            <li>文章增删改，Markdown 实时预览</li>
            <li>图片上传与媒体库</li>
            <li>保存即生效，无需重新构建</li>
          </ul>
          <Link className={styles.backLink} href="/">
            ← 回到站点
          </Link>
        </aside>

        <div className={styles.panel}>
          <AuthForm
            initialized={isInitialized()}
            nextPath={nextPath}
            // 只有"全新实例 + 没设 LUMEN_ADMIN_PASSWORD + 没关掉自动播种"才真的用默认口令
            defaultPasswordHint={
              process.env.LUMEN_ADMIN_PASSWORD || process.env.LUMEN_DISABLE_DEFAULT_PASSWORD === '1'
                ? null
                : DEFAULT_ADMIN_PASSWORD
            }
          />
        </div>
      </div>
    </main>
  );
}
