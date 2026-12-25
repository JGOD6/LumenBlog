import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Toc } from '@/components/site/Toc';
import { getPage, getPages } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import { formatDate } from '@/lib/date';
import styles from './page.module.css';

interface StaticPageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 600;

export async function generateStaticParams() {
  return getPages().map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: StaticPageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) return { title: '页面不存在' };
  return buildMetadata({
    title: page.title,
    description: page.summary || undefined,
    path: `/p/${page.slug}`,
  });
}

export default async function StaticPage({ params }: StaticPageProps) {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();

  return (
    <div className={styles.page}>
      <header className={`container ${styles.head}`}>
        <nav className={styles.breadcrumb} aria-label="面包屑">
          <Link href="/">首页</Link>
          <span aria-hidden="true">/</span>
          <span>{page.title}</span>
        </nav>
        <h1 className={styles.title}>{page.title}</h1>
        {page.summary ? <p className={styles.summary}>{page.summary}</p> : null}
        <p className={styles.updated}>更新于 {formatDate(page.updatedAt)}</p>
      </header>

      <div className={`container ${styles.body}`}>
        <div
          className="prose"
          // 同文章页：内容由受控管线生成
          dangerouslySetInnerHTML={{ __html: page.html }}
        />
        {page.toc.length > 1 ? (
          <aside className={styles.aside}>
            <Toc items={page.toc} />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
