/**
 * POST /api/comments/review —— 批量审核（FR-607，管理）
 *
 * body: { ids: string[], action: "approve" | "reject" | "delete" }
 *
 * 为什么是批量接口而不是 `PATCH /api/comments/[id]`：
 * 审核台的典型动作是"勾一堆一起通过"，逐条发请求既慢又容易半途失败。
 * 一个请求、一次落盘（`lib/fs-store.ts` 的同路径队列保证不丢更新）。
 *
 * 删除会**级联**带走该评论的回复，否则回复会变成孤儿：前台 buildTree 会把它
 * 降级成顶层评论，看起来就像凭空多出一条无上下文的发言。
 */
import { fail, internal, ok, readJsonBody } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { countPending, isReviewAction, readComments, reviewCommentStore } from '@/lib/comments';

export const dynamic = 'force-dynamic';

const MAX_BATCH = 100;

export async function POST(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  try {
    const body = await readJsonBody<{ ids?: unknown; action?: unknown }>(request);

    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((value): value is string => typeof value === 'string' && value.length > 0))]
      : [];
    if (ids.length === 0) return fail('BAD_REQUEST', '没有选中任何评论');
    if (ids.length > MAX_BATCH) return fail('BAD_REQUEST', `一次最多处理 ${MAX_BATCH} 条`);
    if (!isReviewAction(body.action)) {
      return fail('BAD_REQUEST', 'action 只能是 approve / reject / delete');
    }

    const result = await reviewCommentStore(ids, body.action);
    if (result.changed === 0) {
      return fail('NOT_FOUND', '选中的评论不存在或状态没有变化');
    }

    return ok({
      action: body.action,
      changed: result.changed,
      pending: countPending(readComments()),
    });
  } catch (error) {
    return internal(error);
  }
}
