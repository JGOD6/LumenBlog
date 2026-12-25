/**
 * /api/reactions —— 文章反应（FR-401）
 *
 * GET  ?slug=xxx  读取当前计数与"我点过哪些"
 * POST { slug, type }  切换（点过就取消，没点过就加上）
 *
 * 幂等靠访客 Cookie，不靠会话：同一个人连点 5 次只有第一次生效，
 * 再点就是取消 —— 语义与"点赞按钮"一致。
 */
import { cookies } from 'next/headers';
import { bodyErrorResponse, fail, internal, ok, readJsonBody } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  getMyReactions,
  getReactionCounts,
  isReactionType,
  react,
  readReactions,
} from '@/lib/stats';
import { VISITOR_COOKIE, VISITOR_MAX_AGE, resolveVisitor } from '@/lib/visitor';
import { getPublishedPosts } from '@/features/posts/service';

export const dynamic = 'force-dynamic';

const WRITE_LIMIT = 20;
const READ_LIMIT = 120;
const WINDOW_MS = 60_000;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}

function isPublished(slug: string): boolean {
  return getPublishedPosts().some((post) => post.slug === slug);
}

export async function GET(request: Request) {
  const gate = rateLimit(`react-read:${clientIp(request)}`, READ_LIMIT, WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '请求太频繁', { retryAfterSec: gate.retryAfterSec });
  }

  const slug = new URL(request.url).searchParams.get('slug')?.trim() ?? '';
  if (!slug) return fail('BAD_REQUEST', '缺少 slug');
  if (!isPublished(slug)) return fail('NOT_FOUND', '文章不存在');

  const store = await cookies();
  const visitorId = store.get(VISITOR_COOKIE)?.value ?? '';
  const file = readReactions();

  return ok({
    slug,
    counts: getReactionCounts(file, slug),
    mine: visitorId ? getMyReactions(file, slug, visitorId) : [],
  });
}

export async function POST(request: Request) {
  const gate = rateLimit(`react:${clientIp(request)}`, WRITE_LIMIT, WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '点太快了，歇一下', { retryAfterSec: gate.retryAfterSec });
  }

  try {
    const body = await readJsonBody<{ slug?: unknown; type?: unknown }>(request);
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return fail('BAD_REQUEST', '缺少 slug', { fields: { slug: 'slug 不能为空' } });
    if (!isReactionType(body.type)) {
      return fail('BAD_REQUEST', '不支持的反应类型', { fields: { type: '只能是 like / fire / insight' } });
    }
    if (!isPublished(slug)) return fail('NOT_FOUND', '文章不存在');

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

    const outcome = await react(slug, body.type, id);
    return ok({ slug, ...outcome });
  } catch (error) {
    return bodyErrorResponse(error) ?? internal(error);
  }
}
