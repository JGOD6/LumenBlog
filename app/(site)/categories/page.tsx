import Link from 'next/link';
import type { Metadata } from 'next';
import { getCategories, getPostsByCategory } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import { formatDate } from '@/lib/date';
import styles from './categories.module.css';

export const metadata: Metadata = buildMetadata({
  title: '分类',
  description: '按主题浏览：每个分类下的全部文章。',
  path: '/categories',
});

export const revalidate = 300;

export default function CategoriesPage() {
  const categories = getCategories().map((item) => ({
    ...item,
    posts: getPostsByCategory(item.name),
  }));
  const total = categories.reduce((sum, item) => sum + item.count, 0);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>Categories</p>
        <h1 className={styles.title}>分类</h1>
        <p className={styles.desc}>
          标签是关键词，分类是「这篇东西到底属于哪种写作」。
          共 <span className="num">{categories.length}</span> 个分类、
          <span className="num">{total}</span> 次归档。
        </p>
      </header>

      <div className={styles.grid}>
        {categories.map((category) => (
          <article key={category.name} className={styles.card}>
            <Link href={`/categories/${encodeURIComponent(category.name)}`} className={styles.cardHead}>
              <h2 className={styles.name}>{category.name}</h2>
              <span className={styles.count}>{category.count} 篇</span>
            </Link>

            <ul className={styles.list} role="list">
              {category.posts.slice(0, 3).map((post) => (
                <li key={post.slug}>
                  <Link href={`/posts/${post.slug}`} className={styles.postLink}>
                    <span className={styles.postTitle}>{post.title}</span>
                    <time className={styles.postDate} dateTime={post.publishedAt}>
                      {formatDate(post.publishedAt)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>

            {category.count > 3 ? (
              <Link href={`/categories/${encodeURIComponent(category.name)}`} className={styles.more}>
                还有 {category.count - 3} 篇
                <span aria-hidden="true">→</span>
              </Link>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
