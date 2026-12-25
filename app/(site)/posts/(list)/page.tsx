import Link from 'next/link';
import type { Metadata } from 'next';
import { Pagination } from '@/components/site/Pagination';
import { PostCard } from '@/components/site/PostCard';
import { getPostList, getTags } from '@/features/posts/service';
import { buildMetadata } from '@/lib/seo';
import styles from './posts.module.css';

interface PostsPageProps {
  searchParams: Promise<{ page?: string; tag?: string; sort?: string }>;
}

export const revalidate = 300;

export function generateMetadata(): Metadata {
  return buildMetadata({
    title: '全部文章',
    description: '按时间倒序排列的全部文章，可按标签筛选。',
    path: '/posts',
  });
}

type SortKey = 'newest' | 'popular';

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'newest', label: '最新' },
  { key: 'popular', label: '最热' },
];

export default async function PostsPage({ searchParams }: PostsPageProps) {
  const params = await searchParams;
  const page = Number.parseInt(params.page ?? '1', 10) || 1;
  const sort: SortKey = params.sort === 'popular' ? 'popular' : 'newest';
  const tag = params.tag;

  const result = getPostList({ page, pageSize: 8, tag, sort });
  const tags = getTags().slice(0, 16);

  const filterParams = { tag, sort: sort === 'newest' ? undefined : sort };

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.kicker}>Archive</p>
        <h1 className={styles.title}>{tag ? `#${tag}` : '全部文章'}</h1>
        <p className={styles.desc}>
          共 <span className="num">{result.total}</span> 篇
          {tag ? `与「${tag}」相关的文章` : '，按时间倒序排列'}
          <span className={styles.descDot} aria-hidden="true" />
          第 <span className="num">{result.page}</span> / <span className="num">{result.totalPages}</span> 页
        </p>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.filters} role="group" aria-label="按标签筛选">
          <Link
            href={buildHref({ sort, page: 1 })}
            className={`${styles.chip} ${!tag ? styles.chipActive : ''}`}
          >
            全部
          </Link>
          {tags.map((item) => (
            <Link
              key={item.name}
              href={buildHref({ sort, tag: item.name, page: 1 })}
              className={`${styles.chip} ${tag === item.name ? styles.chipActive : ''}`}
              aria-current={tag === item.name ? 'true' : undefined}
            >
              {item.name}
              <span className={styles.chipCount}>{item.count}</span>
            </Link>
          ))}
        </div>

        <div className={styles.sorts} role="group" aria-label="排序方式">
          {SORTS.map((item) => (
            <Link
              key={item.key}
              href={buildHref({ tag, sort: item.key, page: 1 })}
              className={`${styles.sort} ${sort === item.key ? styles.sortActive : ''}`}
              aria-current={sort === item.key ? 'true' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>

      {result.items.length > 0 ? (
        <div className={styles.grid}>
          {result.items.map((post, index) => (
            <PostCard key={post.slug} post={post} index={index} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <p>这个筛选条件下还没有文章。</p>
          <p style={{ marginTop: 12 }}>
            <Link href="/posts" className="btn">
              查看全部文章
            </Link>
          </p>
        </div>
      )}

      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        basePath="/posts"
        params={filterParams}
      />
    </div>
  );
}

function buildHref({ tag, sort, page }: { tag?: string; sort?: SortKey; page?: number }): string {
  const search = new URLSearchParams();
  if (tag) search.set('tag', tag);
  if (sort && sort !== 'newest') search.set('sort', sort);
  if (page && page > 1) search.set('page', String(page));
  const query = search.toString();
  return query ? `/posts?${query}` : '/posts';
}
