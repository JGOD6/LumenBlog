/**
 * 纯文本工具：摘要、字数、阅读时长。
 * 这些函数不依赖渲染管线，因此列表页可以在不渲染 HTML 的情况下拿到摘要与时长。
 */

/** 去掉 Markdown 语法，得到近似纯文本（用于摘要与字数统计） */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ') // 代码块
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]*`/g, ' ') // 行内代码
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ') // 图片
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1') // 链接保留文字
    .replace(/^\s{0,3}#{1,6}\s+/gm, '') // 标题标记
    .replace(/^\s{0,3}>\s?/gm, '') // 引用
    .replace(/^\s{0,3}[-*+]\s+/gm, '') // 无序列表
    .replace(/^\s{0,3}\d+\.\s+/gm, '') // 有序列表
    .replace(/^\s*\|.*\|\s*$/gm, ' ') // 表格
    .replace(/^\s*:::[a-z]*.*$/gm, ' ') // 提示块
    .replace(/<\/?[a-z][^>]*>/gi, ' ') // 内联 HTML
    .replace(/[*_~]{1,3}/g, '') // 强调
    .replace(/\$\$[\s\S]*?\$\$/g, ' ') // 块级公式
    .replace(/\$[^$\n]*\$/g, ' ') // 行内公式
    .replace(/^\s*---+\s*$/gm, ' ') // 分隔线
    .replace(/\[\^[^\]]*]/g, ' ') // 脚注引用
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * 统计字数：中文按字计，西文按词计（混合文本更接近真实阅读量）。
 */
export function countWords(text: string): number {
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff]/g)?.length ?? 0;
  const latin = text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff]/g, ' ').match(/[A-Za-z0-9][A-Za-z0-9'’_-]*/g)?.length ?? 0;
  return cjk + latin;
}

/** 阅读时长（分钟），按每分钟 350 字计，最少 1 分钟 */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 350));
}

/** 截断到指定长度，尽量在标点处收尾 */
export function excerpt(text: string, length = 120): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= length) return clean;
  const sliced = clean.slice(0, length);
  const pivot = Math.max(
    sliced.lastIndexOf('。'),
    sliced.lastIndexOf('，'),
    sliced.lastIndexOf('；'),
    sliced.lastIndexOf('. '),
  );
  const cut = pivot > length * 0.6 ? sliced.slice(0, pivot + 1) : sliced;
  return `${cut.trim()}…`;
}

/** 转义 HTML 特殊字符（用于把用户输入当纯文本展示） */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 用于计数的稳定哈希（不含加密含义，仅用于生成确定性视觉参数） */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}
