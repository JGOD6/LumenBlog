import Link from 'next/link';
import type { SiteView } from '@/lib/settings';
import { getSiteStats } from '@/features/posts/service';
import { AdminEntry } from './AdminEntry';
import styles from './Footer.module.css';

export function Footer({ site }: { site: SiteView }) {
  const stats = getSiteStats();
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.brandCol}>
          <p className={styles.brand}>
            <span className={styles.mark} aria-hidden="true" />
            {site.title}
          </p>
          <p className={styles.tagline}>{site.tagline}</p>
          <p className={styles.stats}>
            <span className="num">{stats.posts}</span> 篇文章 ·{' '}
            <span className="num">{Math.round(stats.words / 1000)}</span>k 字 ·{' '}
            <span className="num">{stats.tags}</span> 个标签
          </p>
        </div>

        <div className={styles.linkCol}>
          <p className={styles.colTitle}>浏览</p>
          <ul className={styles.links}>
            {site.nav.slice(1).map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
          </ul>
        </div>

        <div className={styles.linkCol}>
          <p className={styles.colTitle}>订阅与联系</p>
          <ul className={styles.links}>
            <li>
              <a href={site.social.rss}>RSS 订阅</a>
            </li>
            {/* 模板默认把邮箱与 GitHub 留空：没填就不渲染，避免出现 mailto: 空链接 */}
            {site.social.email ? (
              <li>
                <a href={`mailto:${site.social.email}`}>写邮件</a>
              </li>
            ) : null}
            {site.social.github ? (
              <li>
                <a href={site.social.github} rel="noreferrer noopener" target="_blank">
                  GitHub
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>

      <div className={`container ${styles.bottom}`}>
        <p>
          © {year} {site.author.name} · {site.footer.copyright}
        </p>
        <p className={styles.built}>
          {site.footer.builtWith}
          {site.footer.icp ? ` · ${site.footer.icp}` : ''}
          <AdminEntry />
        </p>
      </div>
    </footer>
  );
}
