import Link from 'next/link';
import type { Metadata } from 'next';
import { SearchForm } from '@/components/site/SearchForm';
import { getSearchIndex, getTags } from '@/features/posts/service';
import { highlightParts, searchDocs, tokenize } from '@/lib/search';
import { buildMetadata } from '@/lib/seo';
import { formatDate } from '@/lib/date';
import styles from './search.module.css';

export const metadata: Metadata = {
  ...buildMetadata({
    title: '搜索',
    description: '站内搜索：按标题、标签、分类或正文关键词查找文章。',
    path: '/search',
  }),
  robots: { index: false, follow: true },
};

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

const MAX_RESULTS = 24;

/** 命中词包成 <mark>（服务端渲染，无需客户端 JS） */
function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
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

const QUICK_LINKS = [
  { href: '/posts', label: '全部文章', hint: '按时间浏览' },
  { href: '/series', label: '专栏', hint: '成体系地读' },
  { href: '/categories', label: '分类', hint: '按主题挑' },
  { href: '/archive', label: '归档', hint: '按年份翻' },
];

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (raw ?? '').trim();

  const docs = getSearchIndex();
  const tokens = tokenize(query);
  const hits = query ? searchDocs(docs, query, MAX_RESULTS) : [];
  const recent = [...docs].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 5);
  const hotTags = getTags().slice(0, 12);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>Search</p>
        <h1 className={styles.title}>搜索</h1>
        <p className={styles.desc}>
          共 <span className="num">{docs.length}</span> 篇已索引，匹配标题、标签、分类与正文。也可以用
          <kbd className={styles.kbd}>⌘K</kbd>随时唤起命令面板。
        </p>
        <div className={styles.formWrap}>
          <SearchForm initialQuery={query} total={docs.length} />
        </div>
      </header>

      {query ? (
        <>
          <p className={styles.stats} role="status">
            「<strong>{query}</strong>」找到 <span className="num">{hits.length}</span> 篇
            {hits.length === MAX_RESULTS ? `（只显示前 ${MAX_RESULTS} 条）` : ''}
            <Link href="/search" className={styles.reset}>
              清空
            </Link>
          </p>

          {hits.length > 0 ? (
            <ol className={styles.results} role="list">
              {hits.map((hit) => (
                <li key={hit.doc.slug} className={styles.item}>
                  <Link href={`/posts/${hit.doc.slug}`} className={styles.link}>
                    <h2 className={styles.itemTitle}>
                      <Highlight text={hit.doc.title} tokens={tokens} />
                    </h2>
                    <p className={styles.snippet}>
                      <Highlight text={hit.snippet} tokens={tokens} />
                    </p>
                    <div className={styles.itemMeta}>
                      <span className={styles.badge}>{hit.doc.categories[0] ?? '随笔'}</span>
                      <span>{formatDate(hit.doc.publishedAt)}</span>
                      <span>{hit.doc.readingMinutes} 分钟</span>
                      {hit.doc.tags.slice(0, 3).map((tag) => (
                        <span key={tag} className={styles.tag}>
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>没有匹配「{query}」的内容</p>
              <p className={styles.emptyText}>
                试试更短的词、换一个说法，或者从下面的标签里翻。中文按两字组合匹配，所以「闭包」能搜到，「闭 包」不行。
              </p>
              {hotTags.length > 0 ? (
                <div className={styles.chips}>
                  {hotTags.slice(0, 8).map((tag) => (
                    <Link key={tag.name} href={`/tags/${encodeURIComponent(tag.name)}`} className="tag">
                      #{tag.name}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <>
          <section className={styles.block} aria-labelledby="quick-heading">
            <h2 id="quick-heading" className={styles.blockTitle}>
              从哪儿开始
            </h2>
            <div className={styles.quickGrid}>
              {QUICK_LINKS.map((link) => (
                <Link key={link.href} href={link.href} className={styles.quickCard}>
                  <span className={styles.quickLabel}>{link.label}</span>
                  <span className={styles.quickHint}>{link.hint}</span>
                  <span aria-hidden="true" className={styles.quickArrow}>
                    →
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section className={styles.block} aria-labelledby="recent-heading">
            <h2 id="recent-heading" className={styles.blockTitle}>
              最近更新
            </h2>
            <ol className={styles.results} role="list">
              {recent.map((doc) => (
                <li key={doc.slug} className={styles.item}>
                  <Link href={`/posts/${doc.slug}`} className={styles.link}>
                    <h3 className={styles.itemTitle}>{doc.title}</h3>
                    <p className={styles.snippet}>{doc.summary}</p>
                    <div className={styles.itemMeta}>
                      <span className={styles.badge}>{doc.categories[0] ?? '随笔'}</span>
                      <span>{formatDate(doc.publishedAt)}</span>
                      <span>{doc.readingMinutes} 分钟</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ol>
          </section>

          {hotTags.length > 0 ? (
            <section className={styles.block} aria-labelledby="tag-heading">
              <h2 id="tag-heading" className={styles.blockTitle}>
                常写的话题
              </h2>
              <div className={styles.chips}>
                {hotTags.map((tag) => (
                  <Link key={tag.name} href={`/tags/${encodeURIComponent(tag.name)}`} className="tag">
                    #{tag.name}
                    <span className={styles.chipCount}>{tag.count}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
