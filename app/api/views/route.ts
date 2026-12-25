/**
 * POST /api/views —— 记一次浏览（FR-402）
 *
 * 公开写接口，没有会话，所以不校验 CSRF（没有可保护的凭据），改为限流防刷。
 * 访客身份用匿名 Cookie（见 `lib/visitor.ts`），不落 IP、不落 UA。
 */
import { cookies } from 'next/headers';
import { bodyErrorResponse, fail, internal, ok, readJsonBody } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { recordView } from '@/lib/stats';
import { VISITOR_COOKIE, VISITOR_MAX_AGE, resolveVisitor } from '@/lib/visitor';
import { getPublishedPosts } from '@/features/posts/service';

export const dynamic = 'force-dynamic';

/** 每 IP 每分钟最多上报 30 次 —— 正常阅读远远用不到，只有脚本会撞到 */
const LIMIT = 30;
const WINDOW_MS = 60_000;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}

export async function POST(request: Request) {
  const gate = rateLimit(`view:${clientIp(request)}`, LIMIT, WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '刷新太快了，歇一下再看', { retryAfterSec: gate.retryAfterSec });
  }

  try {
    const body = await readJsonBody<{ slug?: unknown }>(request);
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return fail('BAD_REQUEST', '缺少 slug', { fields: { slug: 'slug 不能为空' } });

    // 只统计真实存在的已发布文章：草稿、不存在的 slug 一律不计，避免刷出脏数据
    const exists = getPublishedPosts().some((post) => post.slug === slug);
    if (!exists) return fail('NOT_FOUND', '文章不存在');

    const store = await cookies();
    const { id, isNew } = resolveVisitor(store.get(VISITOR_COOKIE)?.value);
    if (isNew) {
      store.set(VISITOR_COOKIE, id, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: VISITOR_MAX_AGE,
      });
    }

    const totals = await recordView(slug, id);
    return ok({
      slug: totals.slug,
      totalPv: totals.totalPv,
      todayPv: totals.todayPv,
      todayUv: totals.todayUv,
    });
  } catch (error) {
    return bodyErrorResponse(error) ?? internal(error);
  }
}
