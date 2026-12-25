import { fail, ok } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { deleteMedia, listMedia } from '@/lib/admin/media';
import { revalidateContent } from '@/lib/admin/revalidate';

/** GET /api/media?limit=120 —— 媒体库列表 */
export async function GET(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 120) || 120, 1), 200);
  return ok({ items: listMedia(limit) });
}

/** DELETE /api/media?path=/uploads/202612/xxx.png —— 物理删除 */
export async function DELETE(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  const target = new URL(request.url).searchParams.get('path');
  if (!target) return fail('BAD_REQUEST', '缺少 path 参数');

  try {
    const result = deleteMedia(target);
    if (!result.deleted) return fail('NOT_FOUND', '文件不存在或已被删除');
    revalidateContent();
    return ok({ deleted: true, path: target });
  } catch (error) {
    const message = error instanceof Error ? error.message : '删除失败';
    if (message.includes('非法')) return fail('FORBIDDEN', message);
    console.error('[api/media] 删除失败：', error);
    return fail('INTERNAL', message);
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
