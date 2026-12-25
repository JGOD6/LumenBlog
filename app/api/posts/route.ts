import { fail, ok, readJsonBody, bodyErrorResponse, BodyError } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { listAllPosts, savePost, type PostInput } from '@/lib/admin/content';
import { revalidateContent } from '@/lib/admin/revalidate';
import { getPostList } from '@/features/posts/service';

/**
 * GET /api/posts —— 文章集合
 *   公开语义：只返回 published；
 *   `?status=all` 且已登录：返回全部（后台列表用）。
 * POST /api/posts —— 新建（需登录 + CSRF）
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const page = Number(url.searchParams.get('page') ?? 1) || 1;
  const pageSize = Number(url.searchParams.get('pageSize') ?? 10) || 10;

  if (status === 'all') {
    const guard = await guardApi(request);
    if (!isSession(guard)) return guard;
    const posts = listAllPosts();
    const total = posts.length;
    const safeSize = Math.min(Math.max(pageSize, 1), 50);
    const pages = Math.max(1, Math.ceil(total / safeSize));
    const current = Math.min(Math.max(page, 1), pages);
    const start = (current - 1) * safeSize;
    return ok(posts.slice(start, start + safeSize), {
      total,
      page: current,
      pageSize: safeSize,
      totalPages: pages,
    });
  }

  const result = getPostList({
    page,
    pageSize,
    tag: url.searchParams.get('tag') ?? undefined,
    category: url.searchParams.get('category') ?? undefined,
    sort: url.searchParams.get('sort') === 'popular' ? 'popular' : 'newest',
  });

  return ok(result.items, {
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
  });
}

/** 把任意 body 收敛成 PostInput，字段类型不对就地报 400，而不是让它一路流到 YAML 里 */
function toInput(body: Record<string, unknown>): PostInput {
  const str = (value: unknown, field: string): string | undefined => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') throw new BodyError('BAD_REQUEST', `${field} 必须是字符串`);
    return value;
  };
  const list = (value: unknown): string[] => {
    if (Array.isArray(value)) return value.map((item) => String(item));
    if (typeof value === 'string') return value.split(/[,，]/);
    return [];
  };

  return {
    title: String(body.title ?? ''),
    slug: str(body.slug, 'slug'),
    summary: str(body.summary, 'summary'),
    content: String(body.content ?? ''),
    categories: list(body.categories),
    tags: list(body.tags),
    series: body.series ? String(body.series) : null,
    seriesOrder: typeof body.seriesOrder === 'number' ? body.seriesOrder : null,
    cover: body.cover ? String(body.cover) : null,
    coverAlt: body.coverAlt ? String(body.coverAlt) : null,
    status: (body.status as PostInput['status']) ?? 'draft',
    publishedAt: body.publishedAt ? String(body.publishedAt) : null,
    featured: body.featured === true,
    pinned: body.pinned === true,
    lang: body.lang === 'en' ? 'en' : 'zh',
  };
}

export async function POST(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  try {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const result = savePost(toInput(body));
    revalidateContent(result.meta.slug);
    return ok({ slug: result.meta.slug, status: result.meta.status, created: true });
  } catch (error) {
    const handled = bodyErrorResponse(error);
    if (handled) return handled;
    const message = error instanceof Error ? error.message : '保存失败';
    const fields = (error as Error & { fields?: Record<string, string> }).fields;
    if (fields?.slug) return fail('CONFLICT', message, { fields });
    console.error('[api/posts] 新建失败：', error);
    return fail('BAD_REQUEST', message);
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
