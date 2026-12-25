import { describe, expect, it } from 'vitest';
import { highlightParts, makeSnippet, searchDocs, tokenize, WEIGHTS, type SearchDoc } from '@/lib/search';

function doc(partial: Partial<SearchDoc> & { slug: string }): SearchDoc {
  return {
    title: '',
    summary: '',
    categories: [],
    tags: [],
    publishedAt: '2026-01-01',
    readingMinutes: 3,
    body: '',
    ...partial,
  };
}

describe('tokenize', () => {
  it('中文按 bigram 切', () => {
    expect(tokenize('闭包')).toEqual(['闭包']);
    expect(tokenize('渲染策略')).toEqual(['渲染', '染策', '策略']);
  });

  it('单个汉字也算一个 token', () => {
    expect(tokenize('我')).toEqual(['我']);
  });

  it('西文按词切，保留 . 与 -', () => {
    expect(tokenize('Next.js')).toEqual(['next.js']);
    expect(tokenize('fs-store')).toEqual(['fs-store']);
  });

  it('中英混排都能切出来', () => {
    const tokens = tokenize('用 Vue 写 组件');
    expect(tokens).toContain('vue');
    expect(tokens).toContain('组件');
  });

  it('空白查询返回空数组（上层据此短路）', () => {
    expect(tokenize('   ')).toEqual([]);
    expect(searchDocs([doc({ slug: 'a', title: '随便' })], '   ')).toEqual([]);
  });
});

describe('searchDocs：打分', () => {
  const titleHit = doc({ slug: 'title', title: '闭包是什么' });
  const bodyHit = doc({ slug: 'body', title: '无关标题', body: '顺便提一下闭包这个词' });

  it('标题命中排在正文命中前面', () => {
    const hits = searchDocs([bodyHit, titleHit], '闭包');
    expect(hits.map((hit) => hit.doc.slug)).toEqual(['title', 'body']);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it('命中字段越多权重越高：标签 > 分类 > 摘要 > 正文', () => {
    const tags = doc({ slug: 'tags', tags: ['闭包'] });
    const categories = doc({ slug: 'categories', categories: ['闭包'] });
    const summary = doc({ slug: 'summary', summary: '闭包' });
    const body = doc({ slug: 'body', body: '闭包' });
    const hits = searchDocs([body, summary, categories, tags], '闭包');

    expect(hits.map((hit) => hit.doc.slug)).toEqual(['tags', 'categories', 'summary', 'body']);
    expect(WEIGHTS.tags).toBeGreaterThan(WEIGHTS.categories);
    expect(WEIGHTS.categories).toBeGreaterThan(WEIGHTS.summary);
    expect(WEIGHTS.summary).toBeGreaterThan(WEIGHTS.body);
  });

  it('覆盖率加成：两个词都命中的文档排在只命中一个的前面', () => {
    const both = doc({ slug: 'both', title: '闭包与作用域' });
    const onlyOne = doc({ slug: 'one', title: '闭包' });
    const hits = searchDocs([onlyOne, both], '闭包 作用域');
    expect(hits[0].doc.slug).toBe('both');
  });

  it('同分时按发布时间倒序', () => {
    const older = doc({ slug: 'older', title: '闭包', publishedAt: '2025-01-01' });
    const newer = doc({ slug: 'newer', title: '闭包', publishedAt: '2026-06-01' });
    const hits = searchDocs([older, newer], '闭包');
    expect(hits.map((hit) => hit.doc.slug)).toEqual(['newer', 'older']);
  });

  it('limit 生效', () => {
    const docs = Array.from({ length: 10 }, (_, i) => doc({ slug: `d${i}`, title: '闭包' }));
    expect(searchDocs(docs, '闭包', 3)).toHaveLength(3);
  });

  it('完全不命中返回空数组', () => {
    expect(searchDocs([doc({ slug: 'a', title: '闭包' })], '量子力学')).toEqual([]);
  });
});

describe('makeSnippet', () => {
  it('正文没命中时退回摘要', () => {
    const target = doc({ slug: 'a', title: '闭包', summary: '这是摘要' });
    expect(makeSnippet(target, ['闭包'])).toBe('这是摘要');
  });

  it('命中在中间时两侧加省略号', () => {
    const body = `${'前'.repeat(200)}闭包${'后'.repeat(200)}`;
    const snippet = makeSnippet(doc({ slug: 'a', body }), ['闭包'], 20);
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet).toContain('闭包');
  });
});

describe('highlightParts', () => {
  it('命中片段被标记，其余保持原样', () => {
    expect(highlightParts('闭包是函数', ['闭包'])).toEqual([
      { text: '闭包', hit: true },
      { text: '是函数', hit: false },
    ]);
  });

  it('命中落在开头/结尾时不丢片段', () => {
    expect(highlightParts('闭包', ['闭包'])).toEqual([{ text: '闭包', hit: true }]);
    expect(highlightParts('这是闭包', ['闭包'])).toEqual([
      { text: '这是', hit: false },
      { text: '闭包', hit: true },
    ]);
  });

  it('多词、大小写不敏感', () => {
    const parts = highlightParts('Next.js 与 next', ['next.js', 'next']);
    expect(parts.filter((part) => part.hit).length).toBeGreaterThan(0);
    expect(parts.map((part) => part.text).join('')).toBe('Next.js 与 next');
  });

  it('token 含正则元字符也不会抛错', () => {
    expect(() => highlightParts('数组 [a] 与 (b)', ['[a]', '(b)'])).not.toThrow();
    const parts = highlightParts('数组 [a]', ['[a]']);
    expect(parts.some((part) => part.hit)).toBe(true);
  });

  it('空文本或空 token 原样返回', () => {
    expect(highlightParts('', ['闭包'])).toEqual([{ text: '', hit: false }]);
    expect(highlightParts('闭包', [])).toEqual([{ text: '闭包', hit: false }]);
  });
});
