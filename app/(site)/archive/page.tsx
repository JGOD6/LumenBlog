import Link from 'next/link';
import type { Metadata } from 'next';
import { getArchive, getSiteStats } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import styles from './archive.module.css';

export const metadata: Metadata = buildMetadata({
  title: '归档',
  description: '按年份浏览全部文章。',
  path: '/archive',
});

export const revalidate = 300;

export default function ArchivePage() {
  const archive = getArchive();
  const stats = getSiteStats();

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.kicker}>Timeline</p>
        <h1 className={styles.title}>归档</h1>
        <p className={styles.desc}>
          <span className="num">{stats.posts}</span> 篇 · <span className="num">{stats.words}</span> 字
        </p>
      </header>

      {archive.length === 0 ? (
        <p className="empty-state" style={{ marginTop: 48 }}>
          还没有文章。
        </p>
      ) : (
        <div className={styles.timeline}>
          {archive.map((group) => (
            <section key={group.year} className={styles.year} aria-labelledby={`year-${group.year}`}>
              <h2 id={`year-${group.year}`} className={styles.yearTitle}>
                <span className={styles.yearNum}>{group.year}</span>
                <span className={styles.yearCount}>{group.posts.length} 篇</span>
              </h2>

              <ol className={styles.list}>
                {group.posts.map((post) => (
                  <li key={post.slug} className={styles.row}>
                    <time className={styles.date} dateTime={post.publishedAt.slice(0, 10)}>
                      {post.publishedAt.slice(5, 10).replace('-', '.')}
                    </time>
                    <Link href={`/posts/${post.slug}`} className={styles.rowTitle}>
                      {post.title}
                    </Link>
                    <span className={styles.rowMeta}>
                      {post.categories[0] ? <span className={styles.cat}>{post.categories[0]}</span> : null}
                      <span className={styles.minutes}>{post.readingMinutes} 分钟</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
