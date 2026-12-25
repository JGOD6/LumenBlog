'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MarkdownPane } from './MarkdownPane';
import { DeleteButton } from './DeleteButton';
import { apiFetch, errorText } from './client';
import styles from './PostEditor.module.css';

export interface EditorValues {
  title: string;
  slug: string;
  summary: string;
  content: string;
  categories: string[];
  tags: string[];
  series: string;
  seriesOrder: number | null;
  cover: string;
  coverAlt: string;
  status: 'draft' | 'published' | 'scheduled' | 'archived';
  publishedAt: string;
  featured: boolean;
  pinned: boolean;
}

interface PostEditorProps {
  mode: 'create' | 'edit';
  initial: EditorValues;
  /** 已有分类/标签/专栏，做成快捷 chip，避免每次手打 */
  categories: string[];
  tags: string[];
  seriesList: string[];
  media: Array<{ url: string; name: string }>;
}

const STATUS_OPTIONS = [
  { value: 'draft', label: '草稿', hint: '前台不可见' },
  { value: 'published', label: '已发布', hint: '立即对外可见' },
  { value: 'scheduled', label: '定时', hint: '到发布时间才可见' },
  { value: 'archived', label: '归档', hint: '保留但不在列表出现' },
] as const;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO → `<input type="datetime-local">` 需要的本地时间字符串 */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 与 lib/admin/content.ts 的 slugify 保持同一规则（客户端只用于输入时的即时反馈） */
function localSlugify(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"’“”]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function PostEditor({ mode, initial, categories, tags, seriesList, media }: PostEditorProps) {
  const router = useRouter();
  const [form, setForm] = useState<EditorValues>(initial);
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  const [busy, setBusy] = useState<'draft' | 'published' | 'scheduled' | 'archived' | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [stash, setStash] = useState<{ content: string; at: string } | null>(null);
  const [coverPicker, setCoverPicker] = useState(false);

  const stashKey = useMemo(
    () => `lumen:draft:${mode === 'edit' ? initial.slug : 'new'}`,
    [initial.slug, mode],
  );
  const savedRef = useRef(initial.content);
  const dirtyRef = useRef(false);

  /* ------------------------- 本地暂存：防断网/误关 ------------------------- */

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(stashKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { content?: string; at?: string };
      if (parsed?.content && parsed.content !== initial.content) {
        setStash({ content: parsed.content, at: parsed.at ?? '' });
      }
    } catch {
      /* localStorage 不可用（隐私模式）时静默跳过 */
    }
  }, [initial.content, stashKey]);

  useEffect(() => {
    dirtyRef.current = dirty;
    if (!dirty) return;
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(
          stashKey,
          JSON.stringify({ content: form.content, at: new Date().toISOString(), title: form.title }),
        );
      } catch {
        /* 配额满或禁用时忽略 */
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [dirty, form.content, form.title, stashKey]);

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  /* --------------------------------- 更新 --------------------------------- */

  const update = useCallback(<K extends keyof EditorValues>(key: K, value: EditorValues[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }, []);

  function onTitleChange(value: string) {
    setForm((prev) => ({
      ...prev,
      title: value,
      slug: slugTouched ? prev.slug : localSlugify(value),
    }));
    setDirty(true);
  }

  /* --------------------------------- 保存 --------------------------------- */

  const persist = useCallback(
    async (status: EditorValues['status']) => {
      if (!form.title.trim()) {
        setMessage({ tone: 'error', text: '标题不能为空' });
        return;
      }
      setBusy(status);

      const payload = {
        ...form,
        status,
        seriesOrder: form.seriesOrder === null ? null : Number(form.seriesOrder),
      };
      const result =
        mode === 'create'
          ? await apiFetch<{ slug: string }>('/api/posts', { method: 'POST', body: JSON.stringify(payload) })
          : await apiFetch<{ slug: string; slugChanged: string | null }>(
              `/api/posts/${encodeURIComponent(initial.slug)}`,
              { method: 'PATCH', body: JSON.stringify(payload) },
            );

      setBusy(null);

      if (!result.ok) {
        setMessage({ tone: 'error', text: errorText(result.error) });
        return;
      }

      savedRef.current = form.content;
      setDirty(false);
      try {
        window.localStorage.removeItem(stashKey);
      } catch {
        /* ignore */
      }
      setStash(null);

      const nextSlug = result.data.slug;
      if (mode === 'create') {
        setMessage({ tone: 'ok', text: status === 'published' ? '已创建并发布' : '已保存为草稿' });
        router.replace(`/admin/posts/${encodeURIComponent(nextSlug)}`);
      } else if (nextSlug !== initial.slug) {
        setMessage({ tone: 'ok', text: `已保存，slug 改为「${nextSlug}」，旧链接会自动跳转` });
        router.replace(`/admin/posts/${encodeURIComponent(nextSlug)}`);
      } else {
        setMessage({ tone: 'ok', text: '已保存' });
        router.refresh();
      }
    },
    [form, initial.slug, mode, router, stashKey],
  );

  /* ------------------------------ 快捷键保存 ------------------------------ */

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        void persist(form.status);
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        void persist('published');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [form.status, persist]);

  /* --------------------------------- 渲染 --------------------------------- */

  const statusMeta = STATUS_OPTIONS.find((item) => item.value === form.status) ?? STATUS_OPTIONS[0];

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.headLeft}>
          <Link href="/admin/posts" className={styles.crumb}>
            ← 文章
          </Link>
          <span className={`${styles.badge} ${styles[`b_${form.status}`] ?? ''}`}>{statusMeta.label}</span>
          {form.slug ? <span className={styles.slugPreview}>/posts/{form.slug}</span> : null}
        </div>

        <div className={styles.headActions}>
          {mode === 'edit' && form.status === 'published' ? (
            <a href={`/posts/${form.slug}`} target="_blank" rel="noreferrer" className={styles.ghostBtn}>
              看前台 ↗
            </a>
          ) : null}
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => void persist('draft')}
            disabled={busy !== null}
          >
            {busy === 'draft' ? '保存中…' : '存为草稿'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void persist('published')}
            disabled={busy !== null}
            title="Ctrl/⌘ + Enter"
          >
            {busy === 'published' ? '发布中…' : mode === 'edit' && form.status === 'published' ? '保存并更新' : '发布'}
          </button>
        </div>
      </header>

      {message ? (
        <p className={`${styles.message} ${message.tone === 'ok' ? styles.ok : styles.bad}`} role="status">
          {message.text}
        </p>
      ) : null}

      {stash ? (
        <div className={styles.stash}>
          <span>
            发现本地暂存（{new Date(stash.at).toLocaleString('zh-CN')}），本地版本可能比服务器新。
          </span>
          <button
            type="button"
            onClick={() => {
              update('content', stash.content);
              setStash(null);
            }}
          >
            用本地版本
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                window.localStorage.removeItem(stashKey);
              } catch {
                /* ignore */
              }
              setStash(null);
            }}
          >
            丢弃
          </button>
        </div>
      ) : null}

      <div className={styles.grid}>
        <div className={styles.main}>
          <input
            className={styles.titleInput}
            value={form.title}
            onChange={(event) => onTitleChange(event.target.value)}
            placeholder="文章标题"
            aria-label="文章标题"
          />

          <div className={styles.slugRow}>
            <span className={styles.slugPrefix}>/posts/</span>
            <input
              className={styles.slugInput}
              value={form.slug}
              onChange={(event) => {
                setSlugTouched(true);
                update('slug', localSlugify(event.target.value));
              }}
              placeholder="自动取自标题"
              aria-label="文章 slug"
            />
            {slugTouched && form.title ? (
              <button
                type="button"
                className={styles.regen}
                onClick={() => {
                  setSlugTouched(false);
                  update('slug', localSlugify(form.title));
                }}
              >
                按标题重算
              </button>
            ) : null}
          </div>

          <MarkdownPane
            value={form.content}
            onChange={(value) => update('content', value)}
            statusText={dirty ? '未保存' : '已同步'}
          />
        </div>

        <aside className={styles.side}>
          <section className={styles.field}>
            <label className={styles.label} htmlFor="summary">
              摘要
            </label>
            <textarea
              id="summary"
              className={styles.textarea}
              rows={3}
              value={form.summary}
              onChange={(event) => update('summary', event.target.value)}
              placeholder="留空则自动截取正文前 120 字"
            />
            <span className={styles.hint}>{form.summary.length} / 300</span>
          </section>

          <section className={styles.field}>
            <span className={styles.label}>状态</span>
            <div className={styles.statusGroup}>
              {STATUS_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`${styles.statusBtn} ${form.status === option.value ? styles.statusActive : ''}`}
                  onClick={() => update('status', option.value)}
                  title={option.hint}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="publishedAt">
              发布时间
            </label>
            <input
              id="publishedAt"
              type="datetime-local"
              className={styles.input}
              value={toLocalInput(form.publishedAt)}
              onChange={(event) =>
                update('publishedAt', event.target.value ? new Date(event.target.value).toISOString() : '')
              }
            />
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="categories">
              分类
            </label>
            <input
              id="categories"
              className={styles.input}
              value={form.categories.join(', ')}
              onChange={(event) =>
                update(
                  'categories',
                  event.target.value.split(/[,，]/).map((item) => item.trim()).filter(Boolean),
                )
              }
              placeholder="技术, 读书"
            />
            <div className={styles.chips}>
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={styles.chip}
                  onClick={() =>
                    update('categories', form.categories.includes(item) ? form.categories : [...form.categories, item])
                  }
                >
                  {item}
                </button>
              ))}
            </div>
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="tags">
              标签
            </label>
            <input
              id="tags"
              className={styles.input}
              value={form.tags.join(', ')}
              onChange={(event) =>
                update(
                  'tags',
                  event.target.value.split(/[,，]/).map((item) => item.trim().replace(/^#/, '')).filter(Boolean),
                )
              }
              placeholder="JavaScript, 工程化"
            />
            <div className={styles.chips}>
              {tags.slice(0, 14).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`${styles.chip} ${styles.chipTag}`}
                  onClick={() => update('tags', form.tags.includes(item) ? form.tags : [...form.tags, item])}
                >
                  #{item}
                </button>
              ))}
            </div>
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="series">
              专栏
            </label>
            <div className={styles.row}>
              <input
                id="series"
                className={styles.input}
                value={form.series}
                onChange={(event) => update('series', event.target.value)}
                placeholder="留空表示不属于专栏"
                list="series-options"
              />
              <input
                className={`${styles.input} ${styles.order}`}
                type="number"
                min={1}
                value={form.seriesOrder ?? ''}
                onChange={(event) =>
                  update('seriesOrder', event.target.value === '' ? null : Number(event.target.value))
                }
                placeholder="第几篇"
                aria-label="专栏序号"
              />
            </div>
            <datalist id="series-options">
              {seriesList.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="cover">
              封面
            </label>
            <div className={styles.row}>
              <input
                id="cover"
                className={styles.input}
                value={form.cover}
                onChange={(event) => update('cover', event.target.value)}
                placeholder="/uploads/… 留空则用渐变色块"
              />
              <button type="button" className={styles.pickBtn} onClick={() => setCoverPicker((open) => !open)}>
                选图
              </button>
            </div>
            {form.cover ? (
              <div className={styles.coverPreview}>
                {/* 上传目录里的图片，尺寸未知；用固定比例容器避免布局跳动 */}
                <img src={form.cover} alt="" />
                <button type="button" onClick={() => update('cover', '')}>
                  移除
                </button>
              </div>
            ) : null}

            {coverPicker ? (
              <div className={styles.picker}>
                {media.length === 0 ? (
                  <p className={styles.hint}>媒体库还是空的，去「媒体库」上传几张图。</p>
                ) : (
                  media.map((item) => (
                    <button
                      key={item.url}
                      type="button"
                      className={styles.pickItem}
                      title={item.name}
                      onClick={() => {
                        update('cover', item.url);
                        setCoverPicker(false);
                      }}
                    >
                      <img src={item.url} alt={item.name} loading="lazy" />
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </section>

          <section className={styles.field}>
            <label className={styles.label} htmlFor="coverAlt">
              封面替代文字
            </label>
            <input
              id="coverAlt"
              className={styles.input}
              value={form.coverAlt}
              onChange={(event) => update('coverAlt', event.target.value)}
              placeholder="给读屏与图片加载失败时用"
            />
          </section>

          <section className={styles.field}>
            <div className={styles.switches}>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(event) => update('featured', event.target.checked)}
                />
                <span>首页精选</span>
              </label>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  checked={form.pinned}
                  onChange={(event) => update('pinned', event.target.checked)}
                />
                <span>列表置顶</span>
              </label>
            </div>
          </section>

          {mode === 'edit' ? (
            <section className={styles.danger}>
              <span className={styles.label}>危险操作</span>
              <DeleteButton
                endpoint={`/api/posts/${encodeURIComponent(initial.slug)}`}
                confirmText={`删除「${form.title}」？文件会移到 data/trash/，可以手动恢复。`}
                successText="已移到回收站"
                redirectTo="/admin/posts"
                label="删除这篇文章"
              />
            </section>
          ) : null}

          <p className={styles.tips}>
            <kbd>Ctrl/⌘ S</kbd> 保存 · <kbd>Ctrl/⌘ Enter</kbd> 发布 · 正文支持 GFM 表格、KaTeX、
            <code>:::tip</code> 提示块
          </p>
        </aside>
      </div>
    </div>
  );
}
