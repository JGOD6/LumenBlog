'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { fromNow } from '@/lib/date';
import styles from './Comments.module.css';

interface PublicComment {
  id: string;
  parentId: string | null;
  nickname: string;
  /** 服务端 renderCommentHtml 的输出：已转义后套白名单标签 */
  html: string;
  createdAt: string;
  hue: number;
}

interface Node {
  comment: PublicComment;
  replies: PublicComment[];
}

interface Payload {
  ok?: boolean;
  data?: { total?: number; tree?: Node[] };
  error?: { message?: string; fields?: Record<string, string> };
}

const NICKNAME_KEY = 'lumen:commenter';
const CONTENT_MAX = 1000;

/**
 * 文案可替换：留言板（FR-405）复用同一个组件，只是把"评论"换成"留言"。
 * 只留真正会变的几处，别把整页文案都塞进来 —— 那样改文章页的措辞要跳到这里。
 */
export interface CommentsLabels {
  heading: string;
  empty: string;
  compose: string;
  placeholder: string;
  cta: string;
  ctaReply: string;
  success: string;
}

const DEFAULT_LABELS: CommentsLabels = {
  heading: '评论',
  empty: '还没有人说话。第一条评论可以是你。',
  compose: '写点什么',
  placeholder: '支持 **粗体**、*斜体*、`代码` 与 [链接](https://…)',
  cta: '发表评论',
  ctaReply: '发表回复',
  success: '评论已提交，通过审核后就会出现在这里。',
};

/**
 * 评论区（客户端组件）。
 *
 * 为什么是客户端：文章页是 SSG（`revalidate = 3600`），把评论列表塞进 HTML
 * 会让整页变成动态渲染 —— 和 M3.1 把 PV 挡在 HTML 之外是同一条理由。
 * 代价是评论区晚一拍出现，所以它自带骨架，不让页面跳一下。
 */
export function Comments({ slug, labels }: { slug: string; labels?: Partial<CommentsLabels> }) {
  const text: CommentsLabels = { ...DEFAULT_LABELS, ...labels };
  const [tree, setTree] = useState<Node[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [nickname, setNickname] = useState('');
  const [content, setContent] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; nickname: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [fieldError, setFieldError] = useState<Record<string, string>>({});

  /** 打开表单的时刻，服务端用它判断"提交太快 = 机器人"。只读一次，不参与渲染 */
  const openedAt = useRef<number>(Date.now());
  const honeypot = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/comments?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
      const payload = (await response.json()) as Payload;
      if (!response.ok || !payload?.ok || !payload.data) {
        throw new Error(payload?.error?.message ?? '评论加载失败');
      }
      setTree(payload.data.tree ?? []);
      setTotal(payload.data.total ?? 0);
      setLoadError('');
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : '评论加载失败');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const saved = window.localStorage.getItem(NICKNAME_KEY);
    if (saved) setNickname(saved);
  }, []);

  const startReply = (comment: PublicComment) => {
    setReplyTo({ id: comment.id, nickname: comment.nickname });
    setNotice(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const textarea = formRef.current?.querySelector('textarea');
    textarea?.focus();
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;

    setFieldError({});
    setNotice(null);
    setSending(true);

    try {
      const response = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug,
          nickname,
          content,
          parentId: replyTo?.id ?? null,
          // 蜜罐：正常人不会填，机器人会
          website: honeypot.current?.value ?? '',
          renderedAt: openedAt.current,
        }),
      });
      const payload = (await response.json()) as Payload;

      if (!response.ok || !payload?.ok) {
        setFieldError(payload?.error?.fields ?? {});
        setNotice({ kind: 'error', text: payload?.error?.message ?? '提交失败，请稍后重试' });
        return;
      }

      window.localStorage.setItem(NICKNAME_KEY, nickname.trim());
      setContent('');
      setReplyTo(null);
      // 待审状态不进列表：与其让用户困惑"我的评论去哪了"，不如明确告诉他发生了什么
      setNotice({ kind: 'ok', text: text.success });
    } catch {
      setNotice({ kind: 'error', text: '网络出了点问题，请稍后再试' });
    } finally {
      setSending(false);
    }
  };

  const remaining = CONTENT_MAX - content.length;
  const canSubmit = useMemo(
    () => nickname.trim().length > 0 && content.trim().length >= 2 && !sending,
    [nickname, content, sending],
  );

  return (
    <section className={styles.section} aria-labelledby="comments-heading">
      <h2 id="comments-heading" className={styles.heading}>
        {text.heading}
        <span className={styles.count}>{loading ? '' : total}</span>
      </h2>

      {loading ? (
        <div className={styles.skeleton} aria-hidden="true">
          <span className={styles.skelLine} />
          <span className={styles.skelLine} />
        </div>
      ) : loadError ? (
        <p className={styles.error} role="status">
          {loadError}
          <button type="button" className={styles.retry} onClick={() => void load()}>
            重试
          </button>
        </p>
      ) : tree.length === 0 ? (
        <p className={styles.empty}>{text.empty}</p>
      ) : (
        <ol className={styles.list}>
          {tree.map((node) => (
            <li key={node.comment.id} className={styles.thread}>
              <CommentBody comment={node.comment} onReply={startReply} />
              {node.replies.length > 0 ? (
                <ol className={styles.replies}>
                  {node.replies.map((reply) => (
                    <li key={reply.id}>
                      <CommentBody comment={reply} onReply={startReply} />
                    </li>
                  ))}
                </ol>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      <form ref={formRef} className={styles.form} onSubmit={(event) => void submit(event)}>
        <h3 className={styles.formTitle}>
          {replyTo ? (
            <>
              回复 <span className={styles.replyName}>@{replyTo.nickname}</span>
              <button type="button" className={styles.cancelReply} onClick={() => setReplyTo(null)}>
                取消
              </button>
            </>
          ) : (
            text.compose
          )}
        </h3>

        <div className={styles.row}>
          <label className={styles.field}>
            <span className={styles.label}>昵称</span>
            <input
              type="text"
              name="nickname"
              value={nickname}
              maxLength={20}
              autoComplete="nickname"
              placeholder="随便起个名字"
              aria-invalid={Boolean(fieldError.nickname)}
              onChange={(event) => setNickname(event.target.value)}
            />
            {fieldError.nickname ? <span className={styles.fieldError}>{fieldError.nickname}</span> : null}
          </label>
        </div>

        {/* 蜜罐：视觉上移出容器，读屏与键盘都够不到 */}
        <div className={styles.honeypot} aria-hidden="true">
          <label>
            网址（请勿填写）
            <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <label className={styles.field}>
          <span className={styles.label}>内容</span>
          <textarea
            name="content"
            value={content}
            rows={5}
            maxLength={CONTENT_MAX}
            placeholder={text.placeholder}
            aria-invalid={Boolean(fieldError.content)}
            onChange={(event) => setContent(event.target.value)}
          />
        </label>

        <div className={styles.actions}>
          <span className={styles.hint}>
            {remaining <= 100 ? `还能写 ${remaining} 字` : '提交后需要作者审核才会显示'}
          </span>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {sending ? '提交中…' : replyTo ? text.ctaReply : text.cta}
          </button>
        </div>

        {notice ? (
          <p className={notice.kind === 'ok' ? styles.notice : styles.error} role="status">
            {notice.text}
          </p>
        ) : null}
      </form>
    </section>
  );
}

function CommentBody({
  comment,
  onReply,
}: {
  comment: PublicComment;
  onReply: (comment: PublicComment) => void;
}) {
  const hueStyle = { '--hue': comment.hue } as CSSProperties;

  return (
    <article className={styles.comment}>
      <span className={styles.avatar} style={hueStyle} aria-hidden="true">
        {comment.nickname.slice(0, 1)}
      </span>
      <div className={styles.mainCol}>
        <header className={styles.meta}>
          <span className={styles.name}>{comment.nickname}</span>
          <time dateTime={comment.createdAt} className={styles.time}>
            {fromNow(comment.createdAt)}
          </time>
          <button type="button" className={styles.replyBtn} onClick={() => onReply(comment)}>
            回复
          </button>
        </header>
        {/*
          html 来自服务端 renderCommentHtml：先 escapeHtml 再套白名单标签，
          用户输入里的 <script>/onerror/javascript: 都已变成纯文本。
        */}
        <div className={styles.body} dangerouslySetInnerHTML={{ __html: comment.html }} />
      </div>
    </article>
  );
}
