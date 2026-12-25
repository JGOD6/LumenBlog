import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PostCard } from '@/components/site/PostCard';
import { getPostsByTag, getTags } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import styles from './tag.module.css';

interface TagPageProps {
  params: Promise<{ tag: string }>;
}

export const revalidate = 300;

export async function generateStaticParams() {
  return getTags().map((tag) => ({ tag: tag.name }));
}

export async function generateMetadata({ params }: TagPageProps): Promise<Metadata> {
  const { tag } = await params;
  const name = decodeURIComponent(tag);
  return buildMetadata({
    title: `#${name}`,
    description: `标签「${name}」下的全部文章。`,
    path: `/tags/${encodeURIComponent(name)}`,
  });
}

export default async function TagPage({ params }: TagPageProps) {
  const { tag } = await params;
  const name = decodeURIComponent(tag);
  const posts = getPostsByTag(name);
  if (posts.length === 0) notFound();

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <nav className={styles.breadcrumb} aria-label="面包屑">
          <Link href="/tags">标签</Link>
          <span aria-hidden="true">/</span>
          <span>#{name}</span>
        </nav>
        <h1 className={styles.title}>
          <span className={styles.hash}>#</span>
          {name}
        </h1>
        <p className={styles.desc}>
          共 <span className="num">{posts.length}</span> 篇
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
