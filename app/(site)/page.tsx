import Link from 'next/link';
import type { Metadata } from 'next';
import { PostCard } from '@/components/site/PostCard';
import { SubscribeForm } from '@/components/site/SubscribeForm';
import {
  getFeaturedPosts,
  getPublishedPosts,
  getSiteStats,
  getTags,
} from '@/features/posts/service';
import { getSite } from '@/lib/settings';
import { buildMetadata } from '@/lib/seo';
import styles from './page.module.css';

export async function generateMetadata(): Promise<Metadata> {
  const site = getSite();
  return buildMetadata({
    title: `${site.title} — ${site.tagline}`,
    description: site.description,
    path: '/',
    absoluteTitle: true,
  });
}

export const revalidate = 300;

export default function HomePage() {
  const site = getSite();
  const stats = getSiteStats();
  const featured = getFeaturedPosts(1);
  const [lead, ...restFeatured] = featured;
  const latest = getPublishedPosts()
    .filter((post) => post.slug !== lead?.slug)
    .slice(0, 6);
  const tags = getTags().slice(0, 14);

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className={styles.hero}>
        <div className={styles.aurora} aria-hidden="true">
          <span className={styles.blobA} />
          <span className={styles.blobB} />
        </div>
        <div className="grid-lines" aria-hidden="true" />
        <div className="grain" aria-hidden="true" />

        <div className={`container ${styles.heroInner}`}>
          <p className={styles.eyebrow}>
            <span className={styles.pulse} aria-hidden="true" />
            已写 <span className="num">{stats.posts}</span> 篇 ·{' '}
            <span className="num">{Math.round(stats.words / 1000)}k</span> 字 · 持续更新中
          </p>

          <h1 className={styles.title}>
            把想清楚的事
            <br />
            <span className={styles.titleAccent}>写下来。</span>
          </h1>

          <p className={styles.lead}>
            这里记录我在代码、系统与思考上的痕迹。
            <br />
            不追热点，只写那些经得起回看的结论。
          </p>

          <div className={styles.cta}>
            <Link href="/posts" className="btn btn-primary">
              开始阅读
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/p/about" className="btn">
              关于这个站
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- 精选 */}
      {lead ? (
        <section className={`container ${styles.section}`} aria-labelledby="featured-heading">
          <header className={styles.sectionHead}>
            <div>
              <h2 id="featured-heading" className={styles.sectionTitle}>
                精选
              </h2>
              <p className={styles.sectionDesc}>值得先读的那一篇</p>
            </div>
          </header>
          <PostCard post={lead} variant="featured" index={0} />
          {restFeatured.length > 0 ? (
            <div className={styles.grid}>
              {restFeatured.map((post, index) => (
                <PostCard key={post.slug} post={post} index={index + 1} />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ------------------------------------------------------------- 最新 */}
      <section className={`container ${styles.section}`} aria-labelledby="latest-heading">
        <header className={styles.sectionHead}>
          <div>
            <h2 id="latest-heading" className={styles.sectionTitle}>
              最近更新
            </h2>
            <p className={styles.sectionDesc}>按时间倒序，也可以去归档里按年份翻</p>
          </div>
          <Link href="/posts" className={styles.moreLink}>
            全部文章 <span aria-hidden="true">→</span>
          </Link>
        </header>

        {latest.length > 0 ? (
          <div className={styles.grid}>
            {latest.map((post, index) => (
              <PostCard key={post.slug} post={post} index={index} />
            ))}
          </div>
        ) : (
          <p className="empty-state">还没有文章。往 content/posts 放一个 .md 文件，这里就有内容了。</p>
        )}
      </section>

      {/* ------------------------------------------------------------- 标签 */}
      {tags.length > 0 ? (
        <section className={`container ${styles.section}`} aria-labelledby="tags-heading">
          <header className={styles.sectionHead}>
            <div>
              <h2 id="tags-heading" className={styles.sectionTitle}>
                按标签浏览
              </h2>
              <p className={styles.sectionDesc}>标签数量决定字号大小</p>
            </div>
            <Link href="/tags" className={styles.moreLink}>
              全部标签 <span aria-hidden="true">→</span>
            </Link>
          </header>

          <div className={styles.tagCloud}>
            {tags.map((tag) => (
              <Link
                key={tag.name}
                href={`/tags/${encodeURIComponent(tag.name)}`}
                className={styles.tagChip}
                data-size={tag.count >= 3 ? 'lg' : tag.count === 2 ? 'md' : 'sm'}
              >
                #{tag.name}
                <span className={styles.tagCount}>{tag.count}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------------- 订阅 */}
      <section className={`container ${styles.section}`} aria-labelledby="subscribe-heading">
        <div className={styles.subscribe}>
          <div className={styles.subscribeCopy}>
            <h2 id="subscribe-heading" className={styles.subscribeTitle}>
              不想错过下一篇？
            </h2>
            <p className={styles.subscribeDesc}>
              留个邮箱，新文章发布时通知你。不追踪、不转卖、随时可退 —— 也可以继续用 RSS，一样干净。
            </p>
          </div>
          <div className={styles.subscribeActions}>
            <SubscribeForm source="home" />
            <a href={site.social.rss} className={`btn ${styles.rssLink}`}>
              订阅 RSS
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
