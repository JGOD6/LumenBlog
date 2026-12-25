import Link from 'next/link';
import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { listAllPosts } from '@/lib/admin/content';
import { DeleteButton } from '@/components/admin/DeleteButton';
import styles from './posts.module.css';

export const metadata: Metadata = { title: '文章' };
export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  published: '已发布',
  draft: '草稿',
  scheduled: '定时',
  archived: '归档',
};

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'published', label: '已发布' },
  { key: 'draft', label: '草稿' },
  { key: 'scheduled', label: '定时' },
] as const;

function shortDate(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface PostsPageProps {
  searchParams: Promise<{ status?: string; q?: string }>;
}

export default async function AdminPostsPage({ searchParams }: PostsPageProps) {
  await requireSessionForPage('/admin/posts');

  const params = await searchParams;
  const status = (params.status ?? 'all') as (typeof FILTERS)[number]['key'];
  const query = (params.q ?? '').trim().toLowerCase();

  const all = listAllPosts();
  const counts = {
    all: all.length,
    published: all.filter((post) => post.status === 'published').length,
    draft: all.filter((post) => post.status === 'draft').length,
    scheduled: all.filter((post) => post.status === 'scheduled').length,
  };

  const filtered = all.filter((post) => {
    if (status !== 'all' && post.status !== status) return false;
    if (!query) return true;
    return (
      post.title.toLowerCase().includes(query) ||
      post.slug.toLowerCase().includes(query) ||
      post.tags.some((tag) => tag.toLowerCase().includes(query))
    );
  });

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>文章</h1>
          <p className={styles.lead}>
            共 {all.length} 篇。删除是软删除，文件会被移到 <code>data/trash/</code>，可以手抄回来。
          </p>
        </div>
        <Link href="/admin/posts/new" className="btn btn-primary">
          ＋ 写新文章
        </Link>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.filters} role="tablist" aria-label="按状态筛选">
          {FILTERS.map((item) => (
            <Link
              key={item.key}
              href={`/admin/posts${item.key === 'all' ? '' : `?status=${item.key}`}`}
              className={`${styles.filter} ${status === item.key ? styles.filterActive : ''}`}
              role="tab"
              aria-selected={status === item.key}
            >
              {item.label}
              <span className={styles.count}>{counts[item.key]}</span>
            </Link>
          ))}
        </div>

        <form className={styles.search} action="/admin/posts" method="get">
          {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
          <input
            className={styles.searchInput}
            type="search"
            name="q"
            defaultValue={params.q ?? ''}
            placeholder="搜标题、slug、标签…"
            aria-label="搜索文章"
          />
          <button className={styles.searchBtn} type="submit">
            搜索
          </button>
        </form>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          {query ? (
            <>没有匹配「{params.q}」的文章。</>
          ) : (
            <>
              这里还没有文章。<Link href="/admin/posts/new">写一篇</Link>？
            </>
          )}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">标题</th>
                <th scope="col">状态</th>
                <th scope="col">分类 / 标签</th>
                <th scope="col" className={styles.num}>
                  字数
                </th>
                <th scope="col">更新</th>
                <th scope="col" className={styles.actionsCol}>
                  操作
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((post) => (
                <tr key={post.slug}>
                  <td>
                    <Link href={`/admin/posts/${encodeURIComponent(post.slug)}`} className={styles.postTitle}>
                      {post.title}
                    </Link>
                    <span className={styles.slug}>/{post.slug}</span>
                  </td>
                  <td>
                    <span className={`${styles.status} ${styles[`s_${post.status}`] ?? ''}`}>
                      {STATUS_LABEL[post.status] ?? post.status}
                    </span>
                  </td>
                  <td>
                    <div className={styles.taxo}>
                      {post.categories.map((category) => (
                        <span key={category} className={styles.chip}>
                          {category}
                        </span>
                      ))}
                      {post.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className={styles.tagChip}>
                          #{tag}
                        </span>
                      ))}
                      {post.tags.length > 3 ? <span className={styles.more}>+{post.tags.length - 3}</span> : null}
                    </div>
                  </td>
                  <td className={`${styles.num} ${styles.monoCell}`}>{post.wordCount}</td>
                  <td className={styles.dateCell}>{shortDate(post.updatedAt)}</td>
                  <td>
                    <div className={styles.rowActions}>
                      <Link href={`/admin/posts/${encodeURIComponent(post.slug)}`} className={styles.miniBtn}>
                        编辑
                      </Link>
                      {post.status === 'published' ? (
                        <a
                          href={`/posts/${post.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className={styles.miniBtn}
                        >
                          查看
                        </a>
                      ) : null}
                      <DeleteButton
                        endpoint={`/api/posts/${encodeURIComponent(post.slug)}`}
                        confirmText={`删除「${post.title}」？文件会移到 data/trash/，可以手动恢复。`}
                        successText="已移到回收站"
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 ? (
        <p className={styles.footNote}>
          显示 {filtered.length} / {all.length} 篇。前台只会看到「已发布」的文章，草稿与定时稿等于不存在。
        </p>
      ) : null}
    </div>
  );
}
