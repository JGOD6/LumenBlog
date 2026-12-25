import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/lib/markdown';

/**
 * 这些用例都对应"改坏一次就会静默出错"的地方：
 * 裸 HTML 是否真的降级、TOC 是否只收 h2/h3、行号开关是否只对多行生效。
 */

describe('renderMarkdown：标题与目录', () => {
  it('给标题生成 id，并把 h2/h3 收进 TOC', async () => {
    const { html, toc } = await renderMarkdown(['# 一级', '## 二级 标题', '### 三级', '#### 四级'].join('\n\n'));

    expect(html).toContain('id="一级"');
    expect(html).toContain('id="二级-标题"');
    // 只收 h2 / h3；h1 与 h4 不参与目录
    expect(toc.map((item) => item.text)).toEqual(['二级 标题', '三级']);
    expect(toc.map((item) => item.depth)).toEqual([2, 3]);
  });

  it('重复标题不产生重复 id', async () => {
    const { toc } = await renderMarkdown(['## 同名', '## 同名'].join('\n\n'));
    expect(new Set(toc.map((item) => item.id)).size).toBe(2);
  });

  it('h2/h3/h4 带一个悬停锚点，且不会被读屏念出来', async () => {
    const { html } = await renderMarkdown('## 带锚点');
    expect(html).toContain('class="heading-anchor"');
    expect(html).toContain('aria-hidden="true"');
  });
});

describe('renderMarkdown：不信任内容', () => {
  it('裸 HTML 降级为文本，而不是原样输出', async () => {
    const { html } = await renderMarkdown('正文\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>');
    // 关键断言：没有可执行的标签，只剩被转义的文本（rehype-stringify 用数字实体 &#x3C;）
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('&#x3C;script');
    expect(html).toContain('&#x3C;img');
  });

  it('内联 HTML 也不会被当成标签执行', async () => {
    const { html } = await renderMarkdown('这是 <b>加粗</b> 的例子');
    expect(html).not.toContain('<b>加粗</b>');
  });
});

describe('renderMarkdown：扩展语法', () => {
  it('GFM 表格与任务列表', async () => {
    const { html } = await renderMarkdown(
      ['| a | b |', '| --- | --- |', '| 1 | 2 |', '', '- [x] 已做', '- [ ] 未做'].join('\n'),
    );
    expect(html).toContain('<table>');
    expect(html).toContain('type="checkbox"');
  });

  it('KaTeX 行内与块级公式', async () => {
    const { html } = await renderMarkdown('行内 $x^2$\n\n$$\n\\int_0^1 x\\,dx\n$$');
    expect(html).toContain('class="katex"');
    expect(html).toContain('katex-display');
  });

  it(':::tip 之类的提示块变成 callout', async () => {
    const { html } = await renderMarkdown(':::note\n记一笔\n:::');
    expect(html).toContain('callout');
    expect(html).toContain('callout-title');
  });
});

describe('renderMarkdown：代码块', () => {
  it('多行代码块带行号标记，单行不带', async () => {
    const multi = await renderMarkdown(['```js', 'const a = 1;', 'const b = 2;', '```'].join('\n'));
    expect(multi.html).toContain('data-lines="multi"');
    expect(multi.html).toContain('data-line-count="2"');

    const single = await renderMarkdown(['```js', 'const only = 1;', '```'].join('\n'));
    expect(single.html).not.toContain('data-lines="multi"');
  });

  it('未知语言降级为 text，但仍然有工具栏与复制按钮', async () => {
    const { html } = await renderMarkdown(['```不存在的语言', 'x', '```'].join('\n'));
    expect(html).toContain('data-lang="text"');
    expect(html).toContain('class="code-head"');
    expect(html).toContain('aria-label="复制代码"');
  });

  it('代码块里的 HTML 不参与渲染（因为它在 code 里）', async () => {
    const { html } = await renderMarkdown(['```html', '<div onclick="x()">hi</div>', '```'].join('\n'));
    expect(html).toContain('code-block');
    // 内容被着色成 span，但 onclick 仍是纯文本，不会成为属性
    expect(html).not.toContain('<div onclick');
  });
});

describe('renderMarkdown：图片', () => {
  it('图片统一加懒加载与异步解码', async () => {
    const { html } = await renderMarkdown('![图](/uploads/2026/01/a.png)');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
  });
});
