import Link from 'next/link';
import type { Metadata } from 'next';
import { getSeriesGroups } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import { formatDate } from '@/lib/date';
import styles from './series.module.css';

export const metadata: Metadata = buildMetadata({
  title: '专栏',
  description: '按主题成体系地读：一个专栏是一串有先后顺序的文章。',
  path: '/series',
});

export const revalidate = 300;

export default function SeriesPage() {
  const groups = getSeriesGroups();
  const totalPosts = groups.reduce((sum, group) => sum + group.posts.length, 0);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>Series</p>
        <h1 className={styles.title}>专栏</h1>
        <p className={styles.desc}>
          零散的文章是笔记，串起来读才是体系。这里把有先后顺序的内容归成一栏 ——
          共 <span className="num">{groups.length}</span> 个专栏、
          <span className="num">{totalPosts}</span> 篇文章。
        </p>
      </header>

      {groups.length === 0 ? (
        <p className={styles.empty}>还没有成栏的内容。给文章的 frontmatter 加上 series 字段就会出现在这里。</p>
      ) : (
        <div className={styles.grid}>
          {groups.map((group) => {
            const minutes = group.posts.reduce((sum, post) => sum + post.readingMinutes, 0);
            const href = `/series/${encodeURIComponent(group.id)}`;

            return (
              <article key={group.id} className={styles.card}>
                <header className={styles.cardHead}>
                  <p className={styles.kicker}>专栏</p>
                  <h2 className={styles.cardTitle}>
                    <Link href={href}>{group.title}</Link>
                  </h2>
                  <p className={styles.cardMeta}>
                    <span className="num">{group.posts.length}</span> 篇 · 约{' '}
                    <span className="num">{minutes}</span> 分钟
                  </p>
                </header>

                <ol className={styles.chapters} role="list">
                  {group.posts.map((post, index) => (
                    <li key={post.slug}>
                      <Link href={`/posts/${post.slug}`} className={styles.chapter}>
                        <span className={styles.idx}>{String(index + 1).padStart(2, '0')}</span>
                        <span className={styles.chapterTitle}>{post.title}</span>
                        <time className={styles.chapterDate} dateTime={post.publishedAt}>
                          {formatDate(post.publishedAt)}
                        </time>
                      </Link>
                    </li>
                  ))}
                </ol>

                <Link href={href} className={styles.more}>
                  进入专栏
                  <span aria-hidden="true">→</span>
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
