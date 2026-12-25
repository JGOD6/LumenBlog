/**
 * 搜索索引（GET /search-index.json）
 * 构建期静态生成，客户端首次打开命令面板时按需拉取。
 */
import { getSearchIndex } from '@/features/posts/service';

export const dynamic = 'force-static';
export const revalidate = 300;

export function GET() {
  return Response.json(
    { generatedAt: new Date().toISOString(), docs: getSearchIndex() },
    { headers: { 'cache-control': 'public, max-age=0, must-revalidate' } },
  );
}
