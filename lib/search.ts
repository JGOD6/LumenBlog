/**
 * 站内搜索的纯逻辑：没有 React、没有 IO、没有副作用。
 * 命令面板（SearchDialog）和独立搜索页（/search）共用这一份打分，避免两处行为不一致。
 */

export interface SearchDoc {
  slug: string;
  title: string;
  summary: string;
  categories: string[];
  tags: string[];
  publishedAt: string;
  readingMinutes: number;
  body: string;
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  snippet: string;
}

export interface HighlightPart {
  text: string;
  hit: boolean;
}

/** 命中权重：标题 > 标签 > 分类 > 摘要 > 正文 */
export const WEIGHTS = {
  title: 12,
  tags: 6,
  categories: 4,
  summary: 3,
  body: 1,
} as const;

const SNIPPET_RADIUS = 42;

/**
 * 中文按二元组切、西文按词切：不引入分词库也能得到可用的匹配粒度。
 * 例："闭包" → ["闭包"]；"渲染策略渲染" → ["渲染","染策","策略","略渲","渲染"]
 */
export function tokenize(query: string, max = 24): string[] {
  const lower = query.toLowerCase().trim();
  const tokens = new Set<string>();

  for (const match of lower.matchAll(/[a-z0-9][a-z0-9'’._+-]*/g)) {
    if (match[0].length > 0) tokens.add(match[0]);
  }

  for (const match of lower.matchAll(/[\u3400-\u4dbf\u4e00-\u9fff]+/g)) {
    const run = match[0];
    if (run.length === 1) {
      tokens.add(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i += 1) tokens.add(run.slice(i, i + 2));
  }

  return [...tokens].slice(0, max);
}

/** 取第一个命中位置附近的一段正文，两端按需加省略号 */
export function makeSnippet(doc: SearchDoc, tokens: string[], radius = SNIPPET_RADIUS): string {
  const body = doc.body;
  const lower = body.toLowerCase();
  const positions = tokens
    .map((token) => lower.indexOf(token))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b);

  if (positions.length === 0) return doc.summary;
  const start = Math.max(0, positions[0] - radius);
  const end = Math.min(body.length, positions[0] + radius * 2);
  return `${start > 0 ? '…' : ''}${body.slice(start, end).trim()}${end < body.length ? '…' : ''}`;
}

export function searchDocs(docs: SearchDoc[], query: string, limit = 8): SearchHit[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];

  const hits: SearchHit[] = [];

  for (const doc of docs) {
    const title = doc.title.toLowerCase();
    const tags = doc.tags.join(' ').toLowerCase();
    const categories = doc.categories.join(' ').toLowerCase();
    const summary = doc.summary.toLowerCase();
    const body = doc.body.toLowerCase();

    let score = 0;
    let matched = 0;

    for (const token of tokens) {
      let weight = 0;
      if (title.includes(token)) weight += WEIGHTS.title;
      if (tags.includes(token)) weight += WEIGHTS.tags;
      if (categories.includes(token)) weight += WEIGHTS.categories;
      if (summary.includes(token)) weight += WEIGHTS.summary;
      if (body.includes(token)) weight += WEIGHTS.body;
      if (weight > 0) matched += 1;
      score += weight;
    }

    if (score === 0) continue;
    // 覆盖率加成：命中的 token 越多排序越靠前，避免单个高频词把无关结果顶上去
    hits.push({ doc, score: score * (1 + matched / tokens.length), snippet: makeSnippet(doc, tokens) });
  }

  return hits
    .sort((a, b) => b.score - a.score || b.doc.publishedAt.localeCompare(a.doc.publishedAt))
    .slice(0, limit);
}

/**
 * 把命中词切出来，交给调用方渲染 <mark>。
 * 返回结构而不是 JSX，这样服务端组件和客户端组件都能用。
 */
export function highlightParts(text: string, tokens: string[]): HighlightPart[] {
  if (tokens.length === 0 || !text) return [{ text, hit: false }];

  const escaped = tokens
    .filter((token) => token.length > 0)
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length);

  if (escaped.length === 0) return [{ text, hit: false }];

  // split 带捕获组时，奇数位一定是命中项。先按原始下标判定奇偶，再丢掉空片段，
  // 否则命中落在开头/结尾时空字符串被剔除会让后面的奇偶整体错位。
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'gi'));
  return parts
    .map((part, index) => ({ text: part, hit: index % 2 === 1 }))
    .filter((part) => part.text.length > 0);
}
