import Link from 'next/link';
import type { PostMeta } from '@/features/posts/types';
import { formatDate, machineDate } from '@/lib/date';
import { CoverArt } from './CoverArt';
import styles from './PostCard.module.css';

interface PostCardProps {
  post: PostMeta;
  variant?: 'default' | 'featured';
  index?: number;
}

export function PostCard({ post, variant = 'default', index = 0 }: PostCardProps) {
  const isFeatured = variant === 'featured';

  return (
    <article
      className={`${styles.card} ${isFeatured ? styles.featured : ''}`}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      <Link href={`/posts/${post.slug}`} className={styles.link}>
        <div className={styles.media}>
          {post.cover ? (
            <img
              className={styles.img}
              src={post.cover}
              alt={post.coverAlt ?? post.title}
              loading={index < 2 ? 'eager' : 'lazy'}
              decoding="async"
            />
          ) : (
            <CoverArt seed={post.slug} className={styles.img} />
          )}
          {post.pinned ? <span className={styles.pin}>置顶</span> : null}
        </div>

        <div className={styles.body}>
          <div className={styles.meta}>
            {post.categories.length > 0 ? (
              <span className={styles.category}>{post.categories[0]}</span>
            ) : null}
            <time dateTime={machineDate(post.publishedAt)}>{formatDate(post.publishedAt)}</time>
            <span aria-hidden="true" className={styles.dot} />
            <span>{post.readingMinutes} 分钟</span>
          </div>

          <h3 className={styles.title}>{post.title}</h3>
          <p className={styles.summary}>{post.summary}</p>

          {post.tags.length > 0 ? (
            <ul className={styles.tags} role="list">
              {post.tags.slice(0, 3).map((tag) => (
                <li key={tag} className="tag">
                  #{tag}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Link>
    </article>
  );
}
