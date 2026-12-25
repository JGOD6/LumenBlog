'use client';

/**
 * 命令面板：⌘K / Ctrl+K 唤起，键盘全程可用。
 * 索引在构建期生成（/search-index.json），首次打开面板时才拉取并缓存在模块作用域。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { highlightParts, searchDocs, tokenize } from '@/lib/search';
import type { SearchDoc } from '@/lib/search';
import styles from './SearchDialog.module.css';

interface IndexPayload {
  docs: SearchDoc[];
}

let indexCache: SearchDoc[] | null = null;
let indexPromise: Promise<SearchDoc[]> | null = null;

async function loadIndex(): Promise<SearchDoc[]> {
  if (indexCache) return indexCache;
  if (!indexPromise) {
    indexPromise = fetch('/search-index.json')
      .then((response) => (response.ok ? (response.json() as Promise<IndexPayload>) : { docs: [] }))
      .then((payload) => {
        indexCache = Array.isArray(payload.docs) ? payload.docs : [];
        return indexCache;
      })
      .catch(() => {
        indexPromise = null;
        return [] as SearchDoc[];
      });
  }
  return indexPromise;
}

/** 命中词包成 <mark>；拆分逻辑在 lib/search.ts，与 /search 页共用 */
function Highlighted({ text, tokens }: { text: string; tokens: string[] }) {
  return (
    <>
      {highlightParts(text, tokens).map((part, index) =>
        part.hit ? (
          <mark key={index} className={styles.mark}>
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

interface QuickLink {
  href: string;
  label: string;
  hint: string;
}

const QUICK_LINKS: QuickLink[] = [
  { href: '/posts', label: '全部文章', hint: '按时间浏览' },
  { href: '/tags', label: '标签索引', hint: '按主题找' },
  { href: '/archive', label: '归档', hint: '按年份翻' },
  { href: '/p/about', label: '关于这个站', hint: '它是怎么搭的' },
];

export function SearchDialog() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [docs, setDocs] = useState<SearchDoc[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const tokens = useMemo(() => tokenize(query), [query]);
  const results = useMemo(() => searchDocs(docs, query), [docs, query]);
  const lastDocs = useMemo(
    () => [...docs].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3),
    [docs],
  );
  const showQuickLinks = query.trim().length === 0;

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  // 挂到 body 上：顶栏带 backdrop-filter，会同时成为 fixed 的包含块并裁剪子树，
  // 面板如果留在 header 里会被裁成顶栏高度。
  useEffect(() => {
    setMounted(true);
  }, []);

  // 全局快捷键：⌘K / Ctrl+K 唤起，/ 也能唤起（不在输入框里时）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable === true;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
        return;
      }
      if (event.key === '/' && !editing) {
        event.preventDefault();
        setOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 打开时拉索引 + 聚焦输入框 + 锁滚动
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(indexCache === null);
    loadIndex()
      .then((loaded) => {
        if (cancelled) return;
        setDocs(loaded);
        setLoading(false);
      })
      .catch(() => setLoading(false));

    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (results.length === 0 ? 0 : (index + 1) % results.length));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (results.length === 0 ? 0 : (index - 1 + results.length) % results.length));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const hit = results[activeIndex];
      if (hit) go(`/posts/${hit.doc.slug}`);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setOpen(true)}
        title="搜索（⌘K）"
      >
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4.5 4.5" strokeLinecap="round" />
        </svg>
        <span className={styles.triggerText}>搜索</span>
        <kbd className={styles.kbd} aria-hidden="true">⌘K</kbd>
      </button>

      {mounted && open
        ? createPortal(
            <div
              className={styles.overlay}
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) close();
              }}
            >
          <div className={styles.panel} role="dialog" aria-modal="true" aria-label="搜索">
            <div className={styles.field}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" className={styles.fieldIcon}>
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" strokeLinecap="round" />
              </svg>
              <input
                ref={inputRef}
                className={styles.input}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={onInputKeyDown}
                placeholder="搜标题、标签或正文…"
                aria-label="搜索关键词"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className={styles.esc} onClick={close}>
                ESC
              </button>
            </div>

            <div className={styles.results}>
              {loading ? <p className={styles.hint}>索引加载中…</p> : null}

              {!loading && !showQuickLinks && results.length === 0 ? (
                <p className={styles.hint}>
                  没有匹配「{query.trim()}」的内容。换个词试试，或者从标签开始翻。
                </p>
              ) : null}

              {!loading && showQuickLinks ? (
                <>
                  <p className={styles.groupTitle}>快捷入口</p>
                  <ul className={styles.list}>
                    {QUICK_LINKS.map((link) => (
                      <li key={link.href}>
                        <button type="button" className={styles.item} onClick={() => go(link.href)}>
                          <span className={styles.itemTitle}>{link.label}</span>
                          <span className={styles.itemMeta}>{link.hint}</span>
                        </button>
                      </li>
                    ))}
                  </ul>

                  {lastDocs.length > 0 ? (
                    <>
                      <p className={styles.groupTitle}>最近更新</p>
                      <ul className={styles.list}>
                        {lastDocs.map((doc) => (
                          <li key={doc.slug}>
                            <button type="button" className={styles.item} onClick={() => go(`/posts/${doc.slug}`)}>
                              <span className={styles.itemTitle}>{doc.title}</span>
                              <span className={styles.itemMeta}>
                                {doc.categories[0] ?? '随笔'} · {doc.publishedAt} · {doc.readingMinutes} 分钟
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </>
              ) : null}

              {!loading && results.length > 0 ? (
                <>
                  <ul className={styles.list} ref={listRef} role="listbox" aria-label="搜索结果">
                  {results.map((hit, index) => (
                    <li key={hit.doc.slug}>
                      <button
                        type="button"
                        data-index={index}
                        className={`${styles.result} ${index === activeIndex ? styles.resultActive : ''}`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(`/posts/${hit.doc.slug}`)}
                        role="option"
                        aria-selected={index === activeIndex}
                      >
                        <span className={styles.resultTitle}>
                          <Highlighted text={hit.doc.title} tokens={tokens} />
                        </span>
                        <span className={styles.resultSnippet}>
                          <Highlighted text={hit.snippet} tokens={tokens} />
                        </span>
                        <span className={styles.resultMeta}>
                          <span className={styles.badge}>{hit.doc.categories[0] ?? '随笔'}</span>
                          {hit.doc.publishedAt} · {hit.doc.readingMinutes} 分钟
                          {hit.doc.tags.slice(0, 2).map((tag) => (
                            <span key={tag} className={styles.resultTag}>
                              #{tag}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                  </ul>
                  <button
                    type="button"
                    className={styles.more}
                    onClick={() => go(`/search?q=${encodeURIComponent(query.trim())}`)}
                  >
                    在搜索页查看全部结果
                    <span aria-hidden="true">→</span>
                  </button>
                </>
              ) : null}
            </div>

            <div className={styles.footer}>
              <span>
                <kbd className={styles.kbd}>↑</kbd>
                <kbd className={styles.kbd}>↓</kbd> 选择
              </span>
              <span>
                <kbd className={styles.kbd}>↵</kbd> 打开
              </span>
              <span>
                <kbd className={styles.kbd}>esc</kbd> 关闭
              </span>
              <span className={styles.footerNote}>{docs.length > 0 ? `${docs.length} 篇已索引` : '构建期索引'}</span>
            </div>
          </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
