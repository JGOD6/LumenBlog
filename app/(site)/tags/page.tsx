import Link from 'next/link';
import type { Metadata } from 'next';
import { getTags } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import styles from './tags.module.css';

export const metadata: Metadata = buildMetadata({
  title: '标签',
  description: '按标签浏览全部文章。',
  path: '/tags',
});

export const revalidate = 300;

export default function TagsPage() {
  const tags = getTags();
  const max = Math.max(1, ...tags.map((tag) => tag.count));

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.kicker}>Topics</p>
        <h1 className={styles.title}>标签</h1>
        <p className={styles.desc}>
          共 <span className="num">{tags.length}</span> 个标签，字号越大表示文章越多。
        </p>
      </header>

      {tags.length > 0 ? (
        <div className={styles.cloud}>
          {tags.map((tag) => {
            const weight = tag.count / max;
            return (
              <Link
                key={tag.name}
                href={`/tags/${encodeURIComponent(tag.name)}`}
                className={styles.item}
                style={{ fontSize: `${0.88 + weight * 0.7}rem` }}
              >
                <span className={styles.hash}>#</span>
                {tag.name}
                <span className={styles.count}>{tag.count}</span>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="empty-state">还没有标签。在文章 frontmatter 里加上 tags 就会出现。</p>
      )}
    </div>
  );
}
