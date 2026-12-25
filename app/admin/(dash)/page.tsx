import Link from 'next/link';
import type { Metadata } from 'next';
import { requireSessionForPage } from '@/lib/auth';
import { listAllPosts, listTrash } from '@/lib/admin/content';
import { getCategories, getPublishedPosts, getTags } from '@/features/posts/service';
import { getSite } from '@/lib/settings';
import { getTopPosts, getTotals, getTrend, readStats } from '@/lib/stats';
import { countComments, countPending, readComments } from '@/lib/comments';
import { readSubscribers, summarize } from '@/lib/subscribers';
import { localDayKey } from '@/lib/date';
import styles from './dashboard.module.css';

export const metadata: Metadata = { title: '仪表盘' };
export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  published: '已发布',
  draft: '草稿',
  scheduled: '定时',
  archived: '归档',
};

function shortDate(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default async function AdminDashboard() {
  await requireSessionForPage('/admin');
  const site = getSite();

  const all = listAllPosts();
  const published = getPublishedPosts();
  const drafts = all.filter((post) => post.status === 'draft');
  const scheduled = all.filter((post) => post.status === 'scheduled');
  const words = published.reduce((sum, post) => sum + post.wordCount, 0);
  const trash = listTrash();
  const recent = [...all]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 6);

  const stats = [
    { label: '已发布', value: published.length, hint: '对外可见', href: '/admin/posts?status=published' },
    { label: '草稿', value: drafts.length, hint: '仅后台可见', href: '/admin/posts?status=draft' },
    { label: '定时', value: scheduled.length, hint: '到点自动可见', href: '/admin/posts?status=scheduled' },
    { label: '总字数', value: words.toLocaleString('zh-CN'), hint: `约 ${Math.max(1, Math.round(words / 350))} 分钟读完`, href: null },
  ];

  // 评论（FR-403/607）：待审数放在这里当"待办提醒"
  const comments = readComments();
  const pendingComments = countPending(comments);
  const approvedComments = countComments(comments);
  const interaction = [
    {
      label: '待审评论',
      value: pendingComments.toLocaleString('zh-CN'),
      hint: pendingComments > 0 ? '点进去处理' : '没有积压',
      href: '/admin/comments',
    },
    {
      label: '已通过评论',
      value: approvedComments.toLocaleString('zh-CN'),
      hint: '文章页可见',
      href: '/admin/comments?status=approved',
    },
    {
      label: '订阅者',
      value: summarize(readSubscribers()).active.toLocaleString('zh-CN'),
      hint: '有效邮箱（未确认收信意愿）',
      href: '/admin/subscribers',
    },
  ];

  // 访问统计（FR-402）：数据在 data/stats.json，由前台上报累积
  const today = localDayKey();
  const viewStats = readStats();
  const totals = getTotals(viewStats, today);
  const trend = getTrend(viewStats, today, 7);
  const topPosts = getTopPosts(viewStats, 5);
  const maxTrend = Math.max(1, ...trend.map((point) => point.pv));
  const titleBySlug = new Map(published.map((post) => [post.slug, post.title]));

  const traffic = [
    { label: '今日浏览', value: totals.todayPv.toLocaleString('zh-CN'), hint: 'PV，含重复访问' },
    { label: '今日访客', value: totals.todayUv.toLocaleString('zh-CN'), hint: 'UV，按浏览器去重' },
    { label: '累计浏览', value: totals.totalPv.toLocaleString('zh-CN'), hint: '全部文章合计' },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div>
          <p className={styles.kicker}>Dashboard</p>
          <h1 className={styles.title}>今天写点什么</h1>
          <p className={styles.lead}>
            {all.length} 篇文章、{getTags().length} 个标签、{getCategories().length} 个分类；
            内容全部是 <code>content/posts/*.md</code> 文件，改完即生效。
          </p>
        </div>
        <Link href="/admin/posts/new" className="btn btn-primary">
          ＋ 写新文章
        </Link>
      </header>

      <section className={styles.stats} aria-label="内容统计">
        {stats.map((item) => {
          const body = (
            <>
              <span className={styles.statLabel}>{item.label}</span>
              <strong className={styles.statValue}>{item.value}</strong>
              <span className={styles.statHint}>{item.hint}</span>
            </>
          );
          return item.href ? (
            <Link key={item.label} href={item.href} className={`card ${styles.stat}`}>
              {body}
            </Link>
          ) : (
            <div key={item.label} className={`card ${styles.stat}`}>
              {body}
            </div>
          );
        })}
      </section>

      <section className={styles.stats} aria-label="访问统计">
        {traffic.map((item) => (
          <div key={item.label} className={`card ${styles.stat}`}>
            <span className={styles.statLabel}>{item.label}</span>
            <strong className={styles.statValue}>{item.value}</strong>
            <span className={styles.statHint}>{item.hint}</span>
          </div>
        ))}
      </section>

      <section className={styles.stats} aria-label="互动统计">
        {interaction.map((item) => (
          <Link key={item.label} href={item.href} className={`card ${styles.stat}`}>
            <span className={styles.statLabel}>{item.label}</span>
            <strong className={styles.statValue}>{item.value}</strong>
            <span className={styles.statHint}>{item.hint}</span>
          </Link>
        ))}
      </section>

      <div className={styles.analytics}>
        <section className={`card ${styles.panel}`} aria-labelledby="trend-heading">
          <div className={styles.panelHead}>
            <h2 id="trend-heading" className={styles.panelTitle}>
              最近 7 天访问
            </h2>
            <span className={styles.panelMeta}>PV / 天</span>
          </div>

          {totals.totalPv === 0 ? (
            <p className={styles.empty}>
              还没有访问数据。打开一篇文章停留一秒以上，这里就有数了（数据存在{' '}
              <code>data/stats.json</code>）。
            </p>
          ) : (
            <div
              className={styles.trend}
              role="img"
              aria-label={`最近 7 天浏览：${trend.map((point) => `${point.day} ${point.pv} 次`).join('，')}`}
            >
              {trend.map((point) => (
                <div key={point.day} className={styles.trendCol}>
                  <span className={styles.trendValue}>{point.pv}</span>
                  <div className={styles.trendBarWrap}>
                    <div
                      className={styles.trendBar}
                      style={{ height: `${Math.max(2, Math.round((point.pv / maxTrend) * 100))}%` }}
                    />
                  </div>
                  <span className={styles.trendDay}>{point.day.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`card ${styles.panel}`} aria-labelledby="top-heading">
          <div className={styles.panelHead}>
            <h2 id="top-heading" className={styles.panelTitle}>
              最多人读
            </h2>
            <Link href="/posts?sort=popular" className={styles.moreLink}>
              前台「最热」→
            </Link>
          </div>

          {topPosts.length === 0 ? (
            <p className={styles.empty}>还没有文章被读过。</p>
          ) : (
            <ol className={styles.topList}>
              {topPosts.map((item, index) => (
                <li key={item.slug} className={styles.topItem}>
                  <span className={styles.topRank} aria-hidden="true">
                    {index + 1}
                  </span>
                  <Link href={`/posts/${encodeURIComponent(item.slug)}`} className={styles.topTitle}>
                    {titleBySlug.get(item.slug) ?? item.slug}
                  </Link>
                  <span className={styles.topPv}>{item.pv}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <div className={styles.columns}>
        <section className={`card ${styles.panel}`} aria-labelledby="recent-heading">
          <div className={styles.panelHead}>
            <h2 id="recent-heading" className={styles.panelTitle}>
              最近编辑
            </h2>
            <Link href="/admin/posts" className={styles.moreLink}>
              全部文章 →
            </Link>
          </div>

          {recent.length === 0 ? (
            <p className={styles.empty}>
              还没有文章。<Link href="/admin/posts/new">写第一篇</Link>，或者把现成的 .md 丢进{' '}
              <code>content/posts/</code>。
            </p>
          ) : (
            <ul className={styles.recent} role="list">
              {recent.map((post) => (
                <li key={post.slug}>
                  <Link href={`/admin/posts/${encodeURIComponent(post.slug)}`} className={styles.recentItem}>
                    <span className={`${styles.dot} ${styles[post.status] ?? ''}`} aria-hidden="true" />
                    <span className={styles.recentTitle}>{post.title}</span>
                    <span className={styles.recentMeta}>
                      {STATUS_LABEL[post.status] ?? post.status} · {shortDate(post.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`card ${styles.panel}`} aria-labelledby="system-heading">
          <div className={styles.panelHead}>
            <h2 id="system-heading" className={styles.panelTitle}>
              运行状态
            </h2>
          </div>
          <dl className={styles.kv}>
            <div>
              <dt>站点</dt>
              <dd>
                <a href="/" target="_blank" rel="noreferrer">
                  {site.title} ↗
                </a>
              </dd>
            </div>
            <div>
              <dt>Node</dt>
              <dd className={styles.mono}>{process.version}</dd>
            </div>
            <div>
              <dt>内容目录</dt>
              <dd className={styles.mono}>content/posts</dd>
            </div>
            <div>
              <dt>回收站</dt>
              <dd>
                {trash.length} 个被删文件（<code>data/trash</code>）
              </dd>
            </div>
            <div>
              <dt>总结</dt>
              <dd className={styles.mono}>
                {published.length} 篇 · {words.toLocaleString('zh-CN')} 字
              </dd>
            </div>
          </dl>

          <div className={styles.quick}>
            <Link href="/admin/media" className="btn">
              媒体库
            </Link>
            <Link href="/admin/settings" className="btn">
              站点设置
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
