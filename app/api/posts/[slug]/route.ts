import { BodyError, bodyErrorResponse, fail, ok, readJsonBody } from '@/lib/api';
import { getSession, guardApi, isSession } from '@/lib/auth';
import { readForEdit, savePost, trashPost, type PostInput } from '@/lib/admin/content';
import { revalidateContent } from '@/lib/admin/revalidate';
import { getPostBySlug } from '@/features/posts/service';

interface Params {
  params: Promise<{ slug: string }>;
}

/** GET：已登录可看草稿，未登录只看已发布（草稿按 404 处理，与站点行为一致） */
export async function GET(request: Request, { params }: Params) {
  const { slug } = await params;
  const session = await getSession();
  const post = await getPostBySlug(slug, { includeDrafts: session !== null });
  if (!post) return fail('NOT_FOUND', '文章不存在');
  return ok(post);
}

/** PATCH：局部更新。允许改 slug，旧路径会进重定向表 */
export async function PATCH(request: Request, { params }: Params) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  const { slug } = await params;

  const existing = readForEdit(slug);
  if (!existing) return fail('NOT_FOUND', '文章不存在');

  try {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const meta = existing.meta;

    // 未提交的字段沿用原值，避免"改个标题把标签清空"
    const input: PostInput = {
      title: body.title === undefined ? meta.title : String(body.title),
      slug: body.slug === undefined ? meta.slug : String(body.slug),
      summary: body.summary === undefined ? meta.summary : String(body.summary),
      content: body.content === undefined ? existing.content : String(body.content),
      categories: Array.isArray(body.categories) ? body.categories.map(String) : meta.categories,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : meta.tags,
      series: body.series === undefined ? meta.series ?? null : body.series ? String(body.series) : null,
      seriesOrder:
        body.seriesOrder === undefined
          ? meta.seriesOrder ?? null
          : typeof body.seriesOrder === 'number'
            ? body.seriesOrder
            : null,
      cover: body.cover === undefined ? meta.cover ?? null : body.cover ? String(body.cover) : null,
      coverAlt: body.coverAlt === undefined ? meta.coverAlt ?? null : body.coverAlt ? String(body.coverAlt) : null,
      status:
        body.status === undefined
          ? (meta.status === 'scheduled' ? 'scheduled' : meta.status)
          : (body.status as PostInput['status']),
      publishedAt: body.publishedAt === undefined ? meta.publishedAt : body.publishedAt ? String(body.publishedAt) : null,
      featured: body.featured === undefined ? meta.featured : body.featured === true,
      pinned: body.pinned === undefined ? meta.pinned : body.pinned === true,
      lang: (body.lang === 'en' ? 'en' : undefined) ?? meta.lang,
    };

    const result = savePost(input, slug);
    revalidateContent(result.meta.slug, slug);

    return ok({
      slug: result.meta.slug,
      status: result.meta.status,
      updatedAt: result.meta.updatedAt,
      slugChanged: result.previousSlug ?? null,
    });
  } catch (error) {
    const handled = bodyErrorResponse(error);
    if (handled) return handled;
    const message = error instanceof Error ? error.message : '保存失败';
    const fields = (error as Error & { fields?: Record<string, string> }).fields;
    if (fields?.slug) return fail('CONFLICT', message, { fields });
    console.error('[api/posts/[slug]] 更新失败：', error);
    return fail('BAD_REQUEST', message);
  }
}

/** DELETE：软删除进 data/trash/，返回回收位置 */
export async function DELETE(request: Request, { params }: Params) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  const { slug } = await params;

  try {
    const result = trashPost(slug);
    revalidateContent(undefined, slug);
    return ok({ trashed: true, trashedTo: result.trashedTo, restorable: result.restorable });
  } catch (error) {
    if (error instanceof BodyError) return fail(error.code, error.message);
    const message = error instanceof Error ? error.message : '删除失败';
    if (message.includes('不存在')) return fail('NOT_FOUND', message);
    console.error('[api/posts/[slug]] 删除失败：', error);
    return fail('INTERNAL', message);
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
