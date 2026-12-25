/**
 * 上传文件的读取路由（M4）
 *
 * `GET /uploads/<月份>/<文件名>` —— 从 `data/uploads/` 读盘返回。
 *
 * 为什么不直接用 `public/uploads/`：`public/` 的文件清单是 `next build` 时
 * 快照进 routes-manifest 的，`next start` 只认构建那一刻存在的文件。后台在
 * 运行期上传的图片放进去会稳定 404（实测：上传返回 200，图片地址 404），
 * 表现为「媒体库缩略图裂图、文章里的封面全空」。
 *
 * 于是文件存到 `data/uploads/`，由这里接管 URL。顺带得到三个好处：
 * 1. 上传物不进版本库、不进构建产物；
 * 2. 响应头完全可控（下面给了 immutable 长缓存，因为文件名带随机串不会变）；
 * 3. 路径校验只在一处做。
 */
import fs from 'node:fs/promises';
import path from 'node:path';

import { UPLOAD_DIR } from '@/lib/fs-store';

interface Params {
  params: Promise<{ path: string[] }>;
}

/** 只允许图片扩展名，且与上传侧的白名单保持一致 */
const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

/** 把 URL 段收敛成安全的相对路径；任何可疑段一律判非法 */
function resolveSafe(segments: string[]): string | null {
  if (segments.length === 0 || segments.length > 4) return null;
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') return null;
    if (segment.includes('/') || segment.includes('\\') || segment.includes('\0')) return null;
    if (segment.includes(':')) return null;
  }
  const relative = segments.join('/');
  const absolute = path.resolve(UPLOAD_DIR, relative);
  const root = path.resolve(UPLOAD_DIR);
  // 二次确认：解析后仍必须在根目录内
  if (absolute !== root && !absolute.startsWith(root + path.sep)) return null;
  return absolute;
}

export async function GET(_request: Request, { params }: Params) {
  const { path: segments } = await params;
  const absolute = resolveSafe(segments);
  if (!absolute) return new Response('Not Found', { status: 404 });

  const ext = path.extname(absolute).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) return new Response('Not Found', { status: 404 });

  try {
    const file = await fs.readFile(absolute);
    return new Response(new Uint8Array(file), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(file.byteLength),
        // 文件名含时间戳 + 随机串，内容不会变，可以放心长缓存
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'EISDIR') return new Response('Not Found', { status: 404 });
    console.error('[uploads] 读取失败：', error);
    return new Response('Internal Server Error', { status: 500 });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
