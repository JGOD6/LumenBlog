import { fail, ok } from '@/lib/api';
import { guardApi, isSession } from '@/lib/auth';
import { renderMarkdown } from '@/lib/markdown';
import { countWords, readingMinutes, stripMarkdown } from '@/lib/text';

/**
 * POST /api/posts/preview —— 编辑器右侧预览
 *
 * 为什么走服务端而不在客户端挂一个 markdown 库：
 * 预览必须和成稿**完全同一条管线**（提示块、KaTeX、Shiki 双主题、标题锚点），
 * 否则"预览好看、发布变形"是必然的。代价是每次预览一个往返，用 320ms 防抖盖住。
 *
 * 注意这里不做裸 HTML 的安全处理以外的输出编码 —— 管线本身已把裸 HTML 降级为文本。
 */
export async function POST(request: Request) {
  const guard = await guardApi(request);
  if (!isSession(guard)) return guard;

  try {
    const body = (await request.json()) as { markdown?: string };
    const markdown = typeof body.markdown === 'string' ? body.markdown : '';
    if (markdown.length > 200_000) return fail('PAYLOAD_TOO_LARGE', '正文过长，预览已跳过');

    const started = Date.now();
    const rendered = await renderMarkdown(markdown);
    const plain = stripMarkdown(markdown);

    return ok({
      html: rendered.html,
      toc: rendered.toc,
      words: countWords(plain),
      minutes: readingMinutes(countWords(plain)),
      renderMs: Date.now() - started,
    });
  } catch (error) {
    console.error('[api/posts/preview] 渲染失败：', error);
    return fail('INTERNAL', '预览渲染失败');
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
