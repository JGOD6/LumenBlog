/**
 * GET /api/admin/subscribers?format=json|csv —— 订阅者列表与导出（FR-609，管理）
 *
 * 导出放在**服务端**做，不把整个名单先塞进页面再让前端拼 CSV：
 * 名单会一天天长，页面只需要展示最近一批，而 CSV 需要全量。
 * 走 `guardApi`，所以浏览器直接点 `<a href>` 下载也能带上会话 Cookie。
 *
 * CSV 带 BOM（Excel 友好）；文件名叫 `subscribers-YYYY-MM-DD.csv`。
 */
import { fail, ok } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { readSubscribers, summarize, toCsv } from '@/lib/subscribers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  const format = new URL(request.url).searchParams.get('format') ?? 'json';
  if (format !== 'json' && format !== 'csv') {
    return fail('BAD_REQUEST', 'format 只能是 json 或 csv');
  }

  const file = readSubscribers();

  if (format === 'csv') {
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(toCsv(file), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="subscribers-${stamp}.csv"`,
        'cache-control': 'no-store',
      },
    });
  }

  return ok({
    summary: summarize(file),
    items: [...file.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
}
