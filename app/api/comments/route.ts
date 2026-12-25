/**
 * /api/comments —— 评论区（FR-403 + FR-404）
 *
 * GET  ?slug=xxx        已通过评论的二级树（先挂载再拉，文章页保持 SSG）
 * POST { slug, nickname, content, parentId?, website?, renderedAt? }
 *
 * 两条与"正常 REST"不同、但是有意的行为：
 *
 * 1. **机器人被拦时返回 200，不落库**。蜜罐命中、提交过快一律假装成功 ——
 *    给机器人一个明确的 4xx，等于告诉它"换个字段再来"。
 * 2. **人话层面的拒绝才是 4xx**：关键词命中、外链过多返回 400 并说明原因，
 *    因为这条路径上坐着的可能是真人，得让他知道怎么改。
 *
 * 公开接口，同样不校验 CSRF（没有会话就没有可保护的凭据），靠下面的限流防刷。
 */
import { cookies } from 'next/headers';
import { bodyErrorResponse, fail, internal, ok, readJsonBody } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  avatarHue,
  buildTree,
  checkSpam,
  isDuplicate,
  isGuestbook,
  readComments,
  renderCommentHtml,
  submitComment,
  validateComment,
} from '@/lib/comments';
import { VISITOR_COOKIE, VISITOR_MAX_AGE, resolveVisitor } from '@/lib/visitor';
import { getPublishedPosts } from '@/features/posts/service';

export const dynamic = 'force-dynamic';

/**
 * 提交限流：5 条 / 10 分钟 / IP。
 * 设计稿写的是 3 条，实际放宽到 5 —— 回复两条再补一句就会撞上 3 条的上限，
 * 对真人太紧；对刷屏机器人 5 条也够用了。
 */
const WRITE_LIMIT = 5;
const WRITE_WINDOW_MS = 10 * 60_000;
const READ_LIMIT = 120;
const READ_WINDOW_MS = 60_000;

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}

/** 文章 slug 必须真有一篇已发布的文章；留言板用保留 slug（FR-405），不需要文章 */
function isOpenBoard(slug: string): boolean {
  return isGuestbook(slug) || getPublishedPosts().some((post) => post.slug === slug);
}

/** 对外形状：**不含** content 原文与 visitorId */
export interface PublicComment {
  id: string;
  parentId: string | null;
  nickname: string;
  html: string;
  createdAt: string;
  hue: number;
}

function toPublic(item: {
  id: string;
  parentId: string | null;
  nickname: string;
  content: string;
  createdAt: string;
}): PublicComment {
  return {
    id: item.id,
    parentId: item.parentId,
    nickname: item.nickname,
    html: renderCommentHtml(item.content),
    createdAt: item.createdAt,
    hue: avatarHue(item.nickname),
  };
}

export async function GET(request: Request) {
  const gate = rateLimit(`comment-read:${clientIp(request)}`, READ_LIMIT, READ_WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '请求太频繁', { retryAfterSec: gate.retryAfterSec });
  }

  const slug = new URL(request.url).searchParams.get('slug')?.trim() ?? '';
  if (!slug) return fail('BAD_REQUEST', '缺少 slug');
  if (!isOpenBoard(slug)) return fail('NOT_FOUND', '文章不存在');

  const file = readComments();
  const tree = buildTree(file.items.filter((item) => item.slug === slug));

  return ok({
    slug,
    total: tree.reduce((sum, node) => sum + 1 + node.replies.length, 0),
    tree: tree.map((node) => ({
      comment: toPublic(node.item),
      replies: node.replies.map(toPublic),
    })),
  });
}

export async function POST(request: Request) {
  const ip = clientIp(request);
  const gate = rateLimit(`comment-write:${ip}`, WRITE_LIMIT, WRITE_WINDOW_MS);
  if (!gate.allowed) {
    return fail('RATE_LIMITED', '评论太频繁了，歇一会儿再来', { retryAfterSec: gate.retryAfterSec });
  }

  try {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return fail('BAD_REQUEST', '缺少 slug', { fields: { slug: 'slug 不能为空' } });
    if (!isOpenBoard(slug)) return fail('NOT_FOUND', '文章不存在');

    const validated = validateComment({ nickname: body.nickname, content: body.content });
    if (!validated.ok) {
      return fail('BAD_REQUEST', validated.message, { fields: { [validated.field]: validated.message } });
    }
    const { nickname, content } = validated.value;

    // 反垃圾分两类：honeypot / too-fast 假装成功；关键词、外链过多如实说明
    const verdict = checkSpam({
      website: body.website,
      renderedAt: body.renderedAt,
      content,
    });
    if (verdict.blocked) {
      console.warn(`[api/comments] 拦截一次提交：${verdict.reason}（${ip}）`);
      if ('message' in verdict) {
        return fail('BAD_REQUEST', verdict.message, { fields: { content: verdict.message } });
      }
      return ok({ status: 'pending', id: null, silent: true });
    }

    const store = await cookies();
    const { id: visitorId, isNew } = resolveVisitor(store.get(VISITOR_COOKIE)?.value);
    if (isNew) {
      store.set(VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: VISITOR_MAX_AGE,
      });
    }

    const file = readComments();
    if (isDuplicate(file, { visitorId, content })) {
      return fail('BAD_REQUEST', '这条评论你刚刚发过了，等作者审核就行', {
        fields: { content: '内容重复' },
      });
    }

    const parentId = typeof body.parentId === 'string' && body.parentId.trim() ? body.parentId.trim() : null;

    // 落库。parentId 的合法性（同文章、已通过、只允许一级）由 addComment 内部裁决，
    // 不合格就退化成顶层评论 —— 宁可放平，也不产生孤儿回复。
    const created = await submitComment({ slug, nickname, content, parentId, visitorId });

    return ok({ status: created.status, id: created.id });
  } catch (error) {
    return bodyErrorResponse(error) ?? internal(error);
  }
}
