'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './CommentReview.module.css';

export interface ReviewItem {
  id: string;
  slug: string;
  title: string;
  nickname: string;
  /** 已渲染的安全 HTML（服务端 renderCommentHtml 的输出） */
  html: string;
  createdAt: string;
  createdAtLabel: string;
  status: 'pending' | 'approved' | 'rejected';
  isReply: boolean;
}

const STATUS_LABEL: Record<ReviewItem['status'], string> = {
  pending: '待审',
  approved: '已通过',
  rejected: '已拒绝',
};

/**
 * 审核台交互层。数据由服务端页面传进来（`force-dynamic`，每次刷新都重读文件），
 * 这里只负责"选哪些、执行什么动作、执行完怎么刷新"。
 *
 * 三件事刻意做成这样：
 * 1. 动作只有三个（通过 / 拒绝 / 删除），没有"编辑评论" —— 改读者的话不是审核；
 * 2. 删除是**级联**的（父评论没了，回复也一起走），否则前台会出现无上下文的孤儿；
 * 3. 每次动作后 `router.refresh()`，让服务端重新读文件 —— 客户端不信自己的乐观状态，
 *    审核这种低频操作没必要为省一次刷新引入状态同步的复杂度。
 */
export function CommentReview({ items }: { items: ReviewItem[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<null | 'approve' | 'reject' | 'delete'>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const pendingCount = useMemo(() => items.filter((item) => item.status === 'pending').length, [items]);
  const allSelected = items.length > 0 && selected.size === items.length;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)));
  };

  const act = async (action: 'approve' | 'reject' | 'delete') => {
    if (busy || selected.size === 0) return;

    if (action === 'delete') {
      const ok = window.confirm(`删除 ${selected.size} 条评论？其下的回复会一并删除，且无法撤销。`);
      if (!ok) return;
    }

    setBusy(action);
    setMessage(null);

    const result = await apiFetch<{ changed: number; pending: number }>('/api/comments/review', {
      method: 'POST',
      body: JSON.stringify({ ids: [...selected], action }),
    });

    if (result.ok) {
      setMessage({
        kind: 'ok',
        text: `已处理 ${result.data.changed} 条，剩余待审 ${result.data.pending} 条`,
      });
      setSelected(new Set());
      router.refresh();
    } else {
      setMessage({ kind: 'error', text: errorText(result.error) });
    }
    setBusy(null);
  };

  if (items.length === 0) {
    return (
      <div className={`card ${styles.empty}`}>
        <p className={styles.emptyTitle}>这个筛选下没有评论</p>
        <p className={styles.emptyText}>
          读者在文章底部提交评论后，会先落到「待审」。通过之后才会出现在文章页。
        </p>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <label className={styles.checkAll}>
          <input type="checkbox" checked={allSelected} onChange={toggleAll} />
          <span>
            全选（已选 {selected.size} / {items.length}
            {pendingCount > 0 ? `，待审 ${pendingCount}` : ''}）
          </span>
        </label>

        <div className={styles.actions}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selected.size === 0 || busy !== null}
            onClick={() => void act('approve')}
          >
            {busy === 'approve' ? '处理中…' : '通过'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={selected.size === 0 || busy !== null}
            onClick={() => void act('reject')}
          >
            {busy === 'reject' ? '处理中…' : '拒绝'}
          </button>
          <button
            type="button"
            className={`btn ${styles.danger}`}
            disabled={selected.size === 0 || busy !== null}
            onClick={() => void act('delete')}
          >
            {busy === 'delete' ? '删除中…' : '删除'}
          </button>
        </div>
      </div>

      {message ? (
        <p className={message.kind === 'ok' ? styles.ok : styles.error} role="status">
          {message.text}
        </p>
      ) : null}

      <ul className={styles.list}>
        {items.map((item) => {
          const checked = selected.has(item.id);
          return (
            <li key={item.id} className={`${styles.item} ${checked ? styles.checked : ''}`}>
              <label className={styles.check}>
                <input type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
                <span className={styles.srOnly}>选择这条评论</span>
              </label>

              <div className={styles.body}>
                <div className={styles.meta}>
                  <span className={styles.name}>{item.nickname}</span>
                  {item.isReply ? <span className={styles.badge}>回复</span> : null}
                  <span className={`${styles.status} ${styles[item.status]}`}>{STATUS_LABEL[item.status]}</span>
                  <time className={styles.time} dateTime={item.createdAt}>
                    {item.createdAtLabel}
                  </time>
                  <a className={styles.postLink} href={`/posts/${item.slug}`} target="_blank" rel="noreferrer">
                    {item.title} ↗
                  </a>
                </div>

                {/*
                  html 是服务端 renderCommentHtml 的输出：先 escapeHtml 再套白名单。
                  审核台和前台看到的是同一份渲染结果，避免"后台看着没事、前台被注入"。
                */}
                <div className={styles.content} dangerouslySetInnerHTML={{ __html: item.html }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
