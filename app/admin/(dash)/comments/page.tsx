import type { Metadata } from 'next';
import Link from 'next/link';
import { CommentReview, type ReviewItem } from '@/components/admin/CommentReview';
import { requireSessionForPage } from '@/lib/auth';
import { GUESTBOOK_SLUG, isCommentStatus, readComments, renderCommentHtml, type CommentStatus } from '@/lib/comments';
import { fromNow } from '@/lib/date';
import { getPublishedPosts } from '@/features/posts/service';
import styles from './comments.module.css';

export const metadata: Metadata = { title: '评论' };
export const dynamic = 'force-dynamic';

type Filter = CommentStatus | 'all';

const TABS: Array<{ key: Filter; label: string }> = [
  { key: 'pending', label: '待审' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '已拒绝' },
  { key: 'all', label: '全部' },
];

interface CommentsPageProps {
  searchParams: Promise<{ status?: string }>;
}

/**
 * 评论审核台（FR-607）。
 *
 * 服务端每次渲染都重读 `data/comments.json`（`force-dynamic`），
 * 客户端动作完成后 `router.refresh()`，所以这里没有缓存一致性的问题。
 */
export default async function CommentsPage({ searchParams }: CommentsPageProps) {
  await requireSessionForPage('/admin/comments');

  const { status: raw } = await searchParams;
  const filter: Filter = isCommentStatus(raw) ? raw : 'pending';

  const file = readComments();
  const counts = {
    all: file.items.length,
    pending: file.items.filter((item) => item.status === 'pending').length,
    approved: file.items.filter((item) => item.status === 'approved').length,
    rejected: file.items.filter((item) => item.status === 'rejected').length,
  };

  // 标题映射：已发布文章取真实标题，被删掉的文章回退 slug（评论不会因此消失）
  const titleBySlug = new Map(getPublishedPosts().map((post) => [post.slug, post.title]));
  // 留言板不挂在任何文章上，给它一个固定名字，否则审核台里会显示一串下划线
  titleBySlug.set(GUESTBOOK_SLUG, '留言板');

  const items: ReviewItem[] = file.items
    .filter((item) => (filter as string) === 'all' || item.status === filter)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((item) => ({
      id: item.id,
      slug: item.slug,
      title: titleBySlug.get(item.slug) ?? item.slug,
      nickname: item.nickname,
      html: renderCommentHtml(item.content),
      createdAt: item.createdAt,
      createdAtLabel: fromNow(item.createdAt),
      status: item.status,
      isReply: item.parentId !== null,
    }));

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>互动</p>
          <h1 className={styles.title}>评论</h1>
          <p className={styles.lead}>
            读者提交的评论先落到「待审」，通过之后才会出现在文章页。删除是级联的：删掉一条评论，它下面的回复也会一并删掉。
          </p>
        </div>
        <div className={styles.summary}>
          <span className={styles.summaryNum}>{counts.pending}</span>
          <span className={styles.summaryLabel}>条待审</span>
        </div>
      </header>

      <nav className={styles.tabs} aria-label="按状态筛选">
        {TABS.map((tab) => {
          const active = filter === tab.key;
          const count = counts[tab.key];
          return (
            <Link
              key={tab.key}
              href={tab.key === 'pending' ? '/admin/comments' : `/admin/comments?status=${tab.key}`}
              className={`${styles.tab} ${active ? styles.tabActive : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              {tab.label}
              <span className={styles.tabCount}>{count}</span>
            </Link>
          );
        })}
      </nav>

      <CommentReview items={items} />
    </div>
  );
}
