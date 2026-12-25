import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getSeriesGroups } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import { formatDate } from '@/lib/date';
import styles from './series-detail.module.css';

interface SeriesDetailProps {
  params: Promise<{ series: string }>;
}

export const revalidate = 300;

export async function generateStaticParams() {
  return getSeriesGroups().map((group) => ({ series: group.id }));
}

export async function generateMetadata({ params }: SeriesDetailProps): Promise<Metadata> {
  const { series } = await params;
  const id = decodeURIComponent(series);
  const group = getSeriesGroups().find((item) => item.id === id);
  if (!group) return { title: '专栏不存在' };

  return buildMetadata({
    title: `专栏 · ${group.title}`,
    description: `《${group.title}》共 ${group.posts.length} 篇，按顺序读下去。`,
    path: `/series/${encodeURIComponent(id)}`,
  });
}

export default async function SeriesDetailPage({ params }: SeriesDetailProps) {
  const { series } = await params;
  const id = decodeURIComponent(series);
  const group = getSeriesGroups().find((item) => item.id === id);
  if (!group) notFound();

  const minutes = group.posts.reduce((sum, post) => sum + post.readingMinutes, 0);
  const words = group.posts.reduce((sum, post) => sum + post.wordCount, 0);
  const first = group.posts[0];

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <nav className={styles.breadcrumb} aria-label="面包屑">
          <Link href="/series">专栏</Link>
          <span aria-hidden="true">/</span>
          <span>{group.title}</span>
        </nav>

        <h1 className={styles.title}>{group.title}</h1>

        <p className={styles.meta}>
          <span className="num">{group.posts.length}</span> 篇 · 约{' '}
          <span className="num">{words.toLocaleString('zh-CN')}</span> 字 · 约{' '}
          <span className="num">{minutes}</span> 分钟
        </p>

        {first ? (
          <div className={styles.actions}>
            <Link href={`/posts/${first.slug}`} className="btn btn-primary">
              从第 1 篇开始
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/series" className="btn">
              全部专栏
            </Link>
          </div>
        ) : null}
      </header>

      <ol className={styles.list} role="list">
        {group.posts.map((post, index) => (
          <li key={post.slug} className={styles.item}>
            <Link href={`/posts/${post.slug}`} className={styles.link}>
              <span className={styles.rail} aria-hidden="true">
                <span className={styles.idx}>{String(index + 1).padStart(2, '0')}</span>
              </span>

              <span className={styles.content}>
                <span className={styles.itemTitle}>{post.title}</span>
                {post.summary ? <span className={styles.itemSummary}>{post.summary}</span> : null}
                <span className={styles.itemMeta}>
                  <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                  <span aria-hidden="true">·</span>
                  <span>{post.readingMinutes} 分钟</span>
                  {post.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className={styles.tag}>
                      #{tag}
                    </span>
                  ))}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
