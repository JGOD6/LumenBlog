/**
 * 写入后的缓存失效（M4）
 *
 * 为什么必须有这一步：站点页面是 ISR（`revalidate = 3600`）+ 构建期
 * `generateStaticParams`。后台把 md 文件改了，Next 并不知道 —— 不显式失效，
 * 用户会看到「后台显示已发布、前台还是一小时前的样子」。
 *
 * ## 踩过的坑（M4 实测，别改回去）
 *
 * 只失效具体路径（`/posts/<slug>` + `/posts/[slug]` + 各列表页）在 `next start`
 * 下**对运行期按需生成的页面无效**：PATCH 后连续请求 3 次仍是旧内容，重启服务
 * 立刻正常，说明缓存条目根本没被删除。改用 `revalidatePath('/', 'layout')`
 * 做全站级失效后，PATCH 后第一次请求就是新内容。
 *
 * 代价评估：文章数量是几十级，全站重渲染的开销可以忽略；而漏失效表现为
 * 「保存没生效」，是最难自查的一类 bug。所以策略是**宁可多失效，不要漏失效**。
 */
import { revalidatePath } from 'next/cache';

/** `revalidatePath('/', 'layout')` 失败时的降级清单：至少把列表页和文章段逐个点名 */
const FALLBACK_PATHS = [
  '/',
  '/posts',
  '/archive',
  '/tags',
  '/categories',
  '/series',
  '/search',
  '/search-index.json',
  '/rss.xml',
  '/atom.xml',
  '/sitemap.xml',
  '/robots.txt',
];

/** 动态路由整段失效：一次覆盖所有文章页 / 标签页 / 分类页 / 专栏页 / 独立页 */
const DYNAMIC_SEGMENTS = [
  '/posts/[slug]',
  '/tags/[tag]',
  '/categories/[category]',
  '/series/[series]',
  '/p/[slug]',
];

/**
 * 让一次内容写入对前台立刻可见。
 *
 * @param slug 新 slug（可为空，例如删除时只关心旧路径）
 * @param oldSlug 改 slug 前的旧路径，一并失效，避免旧链接继续发旧内容
 * @returns 实际失效的路径列表，便于日志排查
 */
export function revalidateContent(slug?: string, oldSlug?: string): string[] {
  const touched: string[] = [];

  // 主路径：全站 layout 失效，覆盖所有 ISR 页面（含运行期 fallback 生成的）
  try {
    revalidatePath('/', 'layout');
    touched.push('/ (layout)');
  } catch (error) {
    console.warn('[revalidate] 全站失效失败，走降级路径：', error);
  }

  // 降级路径：全站失效成功时这些是冗余的，但成本极低，留着兜底
  for (const path of [...FALLBACK_PATHS, ...DYNAMIC_SEGMENTS]) {
    try {
      revalidatePath(path, DYNAMIC_SEGMENTS.includes(path) ? 'page' : undefined);
      touched.push(path);
    } catch (error) {
      console.warn(`[revalidate] ${path} 失效失败：`, error);
    }
  }

  // 精确路径再点一次名：改 slug 时新旧两条都要清
  for (const extra of [slug ? `/posts/${slug}` : null, oldSlug ? `/posts/${oldSlug}` : null]) {
    if (!extra || touched.includes(extra)) continue;
    try {
      revalidatePath(extra, 'page');
      touched.push(extra);
    } catch {
      /* 新 slug 尚未生成过，失效失败属正常 */
    }
  }

  console.log(`[revalidate] ${touched.length} 条路径已失效`);
  return touched;
}
