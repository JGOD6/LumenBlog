import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PostCard } from '@/components/site/PostCard';
import { getCategories, getPostsByCategory } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import styles from './category.module.css';

interface CategoryPageProps {
  params: Promise<{ category: string }>;
}

export const revalidate = 300;

export async function generateStaticParams() {
  return getCategories().map((category) => ({ category: category.name }));
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { category } = await params;
  const name = decodeURIComponent(category);
  return buildMetadata({
    title: name,
    description: `分类「${name}」下的全部文章。`,
    path: `/categories/${encodeURIComponent(name)}`,
  });
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { category } = await params;
  const name = decodeURIComponent(category);
  const posts = getPostsByCategory(name);
  if (posts.length === 0) notFound();

  const minutes = posts.reduce((sum, post) => sum + post.readingMinutes, 0);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <nav className={styles.breadcrumb} aria-label="面包屑">
          <Link href="/categories">分类</Link>
          <span aria-hidden="true">/</span>
          <span>{name}</span>
        </nav>
        <h1 className={styles.title}>{name}</h1>
        <p className={styles.desc}>
          共 <span className="num">{posts.length}</span> 篇 · 约{' '}
          <span className="num">{minutes}</span> 分钟读完全部
        </p>
      </header>

      <div className={styles.grid}>
        {posts.map((post, index) => (
          <PostCard key={post.slug} post={post} index={index} />
        ))}
      </div>
    </div>
  );
}
