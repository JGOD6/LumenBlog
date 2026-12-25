import { fail, ok } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { MAX_UPLOAD_BYTES, listMedia, saveUpload } from '@/lib/admin/media';

/** GET /api/upload —— 媒体库列表（后台媒体页 & 编辑器插图面板共用） */
export async function GET(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;
  const url = new URL(request.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 60) || 60, 1), 200);
  return ok({ items: listMedia(limit), maxBytes: MAX_UPLOAD_BYTES });
}

/**
 * POST /api/upload —— multipart 上传
 *
 * 先看 `Content-Length` 再读 body：一个 500MB 的请求不该被完整读进内存之后才拒绝。
 * 真正的类型判定在 `lib/admin/media.ts`，这里只做体积与数量的门禁。
 */
export async function POST(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  const declared = Number(request.headers.get('content-length') ?? 0);
  // multipart 有边界与头部开销，留 64KB 余量
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
    return fail('PAYLOAD_TOO_LARGE', `文件超过 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB 上限`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('BAD_REQUEST', '请求体不是合法的 multipart/form-data');
  }

  const file = form.get('file');
  if (!(file instanceof File)) return fail('BAD_REQUEST', '缺少 file 字段');
  if (file.size === 0) return fail('BAD_REQUEST', '文件是空的');
  if (file.size > MAX_UPLOAD_BYTES) {
    return fail('PAYLOAD_TOO_LARGE', `文件超过 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB 上限`);
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = saveUpload(file.name || 'image', buffer);
    return ok({ item: result.item, note: result.note ?? null });
  } catch (error) {
    const message = error instanceof Error ? error.message : '上传失败';
    if (message.includes('上限') || message.includes('只支持')) return fail('BAD_REQUEST', message);
    console.error('[api/upload] 失败：', error);
    return fail('INTERNAL', message);
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
