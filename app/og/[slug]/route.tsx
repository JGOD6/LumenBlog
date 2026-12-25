/**
 * GET /og/<slug> —— 每篇文章的 OG 图（社媒分享卡片）
 *
 * `generateStaticParams` + `force-static`：构建期为每篇已发布文章生成一张 PNG。
 * 草稿不会出现在 params 里，所以草稿的 OG 图不存在 —— 与"草稿在公开路由上等于不存在"
 * 同一条规则（FR-102）。新增/改标题后重新 build 即可，图会跟着变。
 */
import { getPostBySlug, getPublishedPosts } from '@/features/posts/service';
import { getSite } from '@/lib/settings';
import { ogResponse } from '@/lib/og';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  return getPublishedPosts().map((post) => ({ slug: post.slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const site = getSite();
  const post = await getPostBySlug(slug);

  // 构建期之外的兜底（例如直接手敲一个不存在的 slug）：退回站点卡，不返回 404 图
  if (!post) {
    return ogResponse({
      title: site.title,
      eyebrow: 'FIELD NOTES',
      footer: site.name,
      siteName: site.name,
      mark: 'LUMEN',
    });
  }

  const list = getPublishedPosts();
  const serial = list.findIndex((item) => item.slug === post.slug);
  const pad = (value: number) => String(value).padStart(2, '0');

  return ogResponse({
    title: post.title,
    eyebrow: (post.categories[0] ?? '笔记').toUpperCase(),
    // 用 ISO 日期而不是 formatDate()：没有中文字体时降级文案不会变成 "2026 12 20" 这种粘连
    footer: `${post.publishedAt.slice(0, 10)} · ${post.readingMinutes} min read · ${site.name}`,
    siteName: site.name,
    mark: serial >= 0 ? `#${pad(serial + 1)} / ${pad(list.length)}` : site.name,
  });
}
