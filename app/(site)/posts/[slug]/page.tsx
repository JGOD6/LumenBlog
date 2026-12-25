import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import 'katex/dist/katex.min.css';
import { CodeCopy } from '@/components/site/CodeCopy';
import { Comments } from '@/components/site/Comments';
import { CoverArt } from '@/components/site/CoverArt';
import { PostCard } from '@/components/site/PostCard';
import { ReadingProgress } from '@/components/site/ReadingProgress';
import { Reactions } from '@/components/site/Reactions';
import { ShareBar } from '@/components/site/ShareBar';
import { ViewTracker } from '@/components/site/ViewTracker';
import { Toc } from '@/components/site/Toc';
import {
  getAdjacentPosts,
  getPostBySlug,
  getPublishedPosts,
  getRelatedPosts,
  getSeriesGroups,
} from '@/features/posts/service';
import { articleJsonLd, breadcrumbJsonLd, postMetadata } from '@/lib/seo';
import { getSite } from '@/lib/settings';
import { formatDate, machineDate } from '@/lib/date';
import { lookupRedirect } from '@/lib/admin/content';
import { permanentRedirect } from 'next/navigation';
import styles from './post.module.css';

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 3600;

export async function generateStaticParams() {
  return getPublishedPosts().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return { title: '文章不存在' };
  return postMetadata(post);
}

export default async function PostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const site = getSite();
  const post = await getPostBySlug(slug);

  if (!post) {
    // 改过 slug 的文章，旧链接按 301 跳到新地址；否则才是真的 404
    const target = lookupRedirect(slug);
    if (target) permanentRedirect(`/posts/${target}`);
    notFound();
  }

  const { prev, next } = getAdjacentPosts(slug);
  const related = getRelatedPosts(slug, 3);
  const updated = post.updatedAt !== post.publishedAt;

  // 本文所属专栏（没有 series 字段时为空）
  const seriesInfo = post.series
    ? (getSeriesGroups().find((group) => group.id === post.series) ?? null)
    : null;
  const seriesIndex = seriesInfo ? seriesInfo.posts.findIndex((item) => item.slug === post.slug) : -1;

  return (
    <>
      <ReadingProgress />
      <CodeCopy />
      {/* 浏览计数在客户端上报，不进入静态 HTML（文章页是 SSG，见 lib/stats.ts 文件头） */}
      <ViewTracker slug={post.slug} />

      <article className={styles.article}>
        <header className={`container ${styles.head}`}>
          <nav className={styles.breadcrumb} aria-label="面包屑">
            <Link href="/">首页</Link>
            <span aria-hidden="true">/</span>
            <Link href="/posts">文章</Link>
            <span aria-hidden="true">/</span>
            <span className={styles.crumbCurrent}>{post.categories[0] ?? '正文'}</span>
          </nav>

          <h1 className={styles.title}>{post.title}</h1>

          {post.summary ? <p className={styles.summary}>{post.summary}</p> : null}

          <div className={styles.meta}>
            <span className={styles.author}>
              <span className={styles.avatar} aria-hidden="true">
                {site.author.name.slice(0, 1)}
              </span>
              {site.author.name}
            </span>
            <span className={styles.sep} aria-hidden="true" />
            <time dateTime={machineDate(post.publishedAt)}>{formatDate(post.publishedAt)}</time>
            {updated ? (
              <>
                <span className={styles.sep} aria-hidden="true" />
                <span className={styles.updated}>更新于 {formatDate(post.updatedAt)}</span>
              </>
            ) : null}
            <span className={styles.sep} aria-hidden="true" />
            <span>
              {post.wordCount} 字 · {post.readingMinutes} 分钟
            </span>
          </div>

          {post.categories.length > 0 || post.tags.length > 0 ? (
            <ul className={styles.tags} role="list">
              {post.categories.map((category) => (
                <li key={category} className="tag tag-accent">
                  {category}
                </li>
              ))}
              {post.tags.map((tag) => (
                <li key={tag}>
                  <Link href={`/tags/${encodeURIComponent(tag)}`} className="tag">
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </header>

        <div className={styles.coverWrap}>
          {post.cover ? (
            <img
              className={styles.cover}
              src={post.cover}
              alt={post.coverAlt ?? post.title}
              loading="eager"
              decoding="async"
            />
          ) : (
            <CoverArt seed={post.slug} className={styles.cover} />
          )}
        </div>

        <div className={`container ${styles.body}`}>
          <div className={styles.main}>
            <div
              className={`prose ${styles.prose}`}
              // 内容由 lib/markdown.ts 生成，管线内已禁止裸 HTML（见该文件注释）
              dangerouslySetInnerHTML={{ __html: post.html }}
            />
          </div>

          {post.toc.length > 1 ? (
            <aside className={styles.aside}>
              <Toc items={post.toc} />
            </aside>
          ) : null}
        </div>

        <footer className={`container ${styles.foot}`}>
          {seriesInfo ? (
            <div className={styles.seriesBox}>
              <p className={styles.seriesLabel}>
                <span className={styles.seriesDot} aria-hidden="true" />
                专栏 · {seriesInfo.title} · 第 {seriesIndex + 1} / {seriesInfo.posts.length} 篇
              </p>
              <Link href={`/series/${encodeURIComponent(seriesInfo.id)}`} className={styles.seriesLink}>
                查看整个专栏
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : null}

          <Reactions slug={post.slug} />

          <ShareBar path={`/posts/${post.slug}`} title={post.title} />

          <div className={styles.authorCard}>
            <span className={styles.authorAvatar} aria-hidden="true">
              {site.author.name.slice(0, 1)}
            </span>
            <div>
              <p className={styles.authorName}>{site.author.name}</p>
              <p className={styles.authorRole}>{site.author.role}</p>
              <p className={styles.authorBio}>{site.author.bio}</p>
            </div>
          </div>

          <nav className={styles.postNav} aria-label="上一篇与下一篇">
            {prev ? (
              <Link href={`/posts/${prev.slug}`} className={styles.postNavItem}>
                <span className={styles.postNavLabel}>← 上一篇</span>
                <span className={styles.postNavTitle}>{prev.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={`/posts/${next.slug}`} className={`${styles.postNavItem} ${styles.postNavNext}`}>
                <span className={styles.postNavLabel}>下一篇 →</span>
                <span className={styles.postNavTitle}>{next.title}</span>
              </Link>
            ) : null}
          </nav>
        </footer>
      </article>

      {/* 评论区：客户端挂载后拉取，正文页保持 SSG（与 ViewTracker 同一条理由） */}
      <div className={`container ${styles.comments}`}>
        <Comments slug={post.slug} />
      </div>

      {related.length > 0 ? (
        <section className={`container ${styles.related}`} aria-labelledby="related-heading">
          <h2 id="related-heading" className={styles.relatedTitle}>
            相关文章
          </h2>
          <div className={styles.relatedGrid}>
            {related.map((item, index) => (
              <PostCard key={item.slug} post={item} index={index} />
            ))}
          </div>
        </section>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            articleJsonLd(post),
            breadcrumbJsonLd([
              { name: '首页', path: '/' },
              { name: '文章', path: '/posts' },
              { name: post.title, path: `/posts/${post.slug}` },
            ]),
          ]),
        }}
      />
    </>
  );
}
