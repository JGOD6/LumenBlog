/**
 * Markdown 渲染管线（架构文档 §6）
 *
 * parse → gfm → math → 裸 HTML 降级为文本 → 提示块 → rehype：
 * katex → 标题锚点/TOC → 代码高亮(Shiki) → 图片属性 → stringify
 *
 * 安全策略：**不允许多少裸 HTML**。markdown 里的 `<script>` 会被转成文本节点，
 * 因此最终 HTML 只由本管线生成，React 侧可以安全地使用 dangerouslySetInnerHTML。
 */

import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { toString } from 'hast-util-to-string';
import GithubSlugger from 'github-slugger';
import { createHighlighter } from 'shiki';

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>;

export interface TocItem {
  depth: number;
  text: string;
  id: string;
}

export interface RenderedMarkdown {
  html: string;
  toc: TocItem[];
}

/** 管线版本：修改渲染逻辑后 +1，使旧缓存失效（v2 = 代码块行号） */
export const PIPELINE_VERSION = 2;

/* -------------------------------------------------------------------------- */
/* Shiki：进程内单例 highlighter，固定语言集合，避免构建产物膨胀                  */
/* -------------------------------------------------------------------------- */

const LANGS = [
  'text',
  'js',
  'jsx',
  'ts',
  'tsx',
  'json',
  'bash',
  'shell',
  'css',
  'html',
  'markdown',
  'python',
  'sql',
  'yaml',
  'diff',
  'go',
  'rust',
  'java',
  'csharp',
  'powershell',
] as const;

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  highlighterPromise ??= createHighlighter({
    // -default 变体是 GitHub 现行配色，比旧版 github-light 的 token 色更深、更稳过 AA
    themes: ['github-light-default', 'github-dark-default'],
    langs: [...LANGS],
  });
  return highlighterPromise;
}

/* -------------------------------------------------------------------------- */
/* remark 插件                                                                */
/* -------------------------------------------------------------------------- */

/** 把裸 HTML 节点降级为纯文本（安全策略的第一道防线） */
function remarkNeutralizeHtml() {
  return (tree: any) => {
    visit(tree, 'html', (node: any, index: number | undefined, parent: any) => {
      if (!parent || typeof index !== 'number') return;
      parent.children[index] = { type: 'text', value: node.value };
    });
  };
}

const CALLOUT_LABEL: Record<string, string> = {
  note: 'NOTE',
  tip: 'TIP',
  warn: 'WARNING',
  danger: 'DANGER',
};

/**
 * 类型别名：`:::warning` 是 VuePress/Docusaurus 用户的肌肉记忆，`[!IMPORTANT]`
 * 是 GitHub 的原生写法。全都接住，统一归到四类样式，避免"写了没效果"。
 */
const CALLOUT_ALIASES: Record<string, keyof typeof CALLOUT_LABEL> = {
  note: 'note',
  info: 'note',
  abstract: 'note',
  tip: 'tip',
  important: 'tip',
  hint: 'tip',
  warn: 'warn',
  warning: 'warn',
  caution: 'warn',
  attention: 'warn',
  danger: 'danger',
  error: 'danger',
  fail: 'danger',
  bug: 'danger',
};

/** 把任意别名收敛成四种标准类型，认不出则按 note 处理 */
function normalizeCalloutType(raw: string): keyof typeof CALLOUT_LABEL {
  return CALLOUT_ALIASES[raw.trim().toLowerCase()] ?? 'note';
}

const CALLOUT_OPEN = /^ {0,3}:::([A-Za-z]+)[ \t]*(.*)$/;
const CALLOUT_CLOSE = /^ {0,3}:::\s*$/;

/**
 * 提示块预处理：把
 *   :::tip 可选标题
 *   正文（可多段、可含列表与代码围栏）
 *   :::
 * 改写成 Blockquote + `[!TIP] 标题` 标记。
 *
 * 为什么不在 mdast 里做：`:::note` 紧跟正文时会被并进同一个 paragraph，
 * 而 paragraph 内部的强调整节点会让"单文本子节点"的判断失效。
 * 在原始字符串上按行改写，正文仍然是真正的 Markdown（加粗、列表、代码都能用）。
 */
function preprocessCallouts(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let inside = false;
  let fence: string | null = null;

  for (const line of lines) {
    if (inside) {
      const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fenceMatch) {
        fence = fence ? null : (fenceMatch[1] ?? '```');
        out.push(`> ${line}`);
        continue;
      }
      if (!fence && CALLOUT_CLOSE.test(line)) {
        inside = false;
        out.push('>');
        continue;
      }
      out.push(line.trim() ? `> ${line}` : '>');
      continue;
    }

    const open = CALLOUT_OPEN.exec(line);
    if (open && (open[1] ?? '').toLowerCase() in CALLOUT_ALIASES) {
      inside = true;
      fence = null;
      const type = normalizeCalloutType(open[1] ?? 'note');
      out.push(`> [!${type.toUpperCase()}] ${(open[2] ?? '').trim()}`.trimEnd());
      continue;
    }

    out.push(line);
  }

  return out.join('\n');
}

/** 把带 `[!NOTE]` 标记的 blockquote 换成带样式的提示块 */
function rehypeCallouts() {
  return (tree: any) => {
    visit(tree, 'element', (node: any, index: number | undefined, parent: any) => {
      if (node.tagName !== 'blockquote' || !parent || typeof index !== 'number') return;
      const first = (node.children ?? []).find((child: any) => child?.type === 'element');
      if (!first || first.tagName !== 'p') return;
      const lead = (first.children ?? [])[0];
      if (!lead || lead.type !== 'text') return;

      const match = /^\[!([A-Za-z]+)\][ \t]*(.*)(?:\n|$)/.exec(String(lead.value));
      if (!match) return;

      const type = normalizeCalloutType(match[1] ?? 'note');
      const title = (match[2] ?? '').trim() || CALLOUT_LABEL[type] || 'NOTE';

      const rest = String(lead.value).slice(match[0].length).replace(/^\n/, '');
      if (rest.trim()) {
        lead.value = rest;
      } else {
        first.children.shift();
        if (first.children.length === 0) {
          node.children = node.children.filter((child: any) => child !== first);
        }
      }

      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['callout', `callout-${type}`] },
        children: [
          {
            type: 'element',
            tagName: 'span',
            properties: { className: ['callout-title'] },
            children: [{ type: 'text', value: title }],
          },
          ...(node.children ?? []),
        ],
      };
    });
  };
}

/* -------------------------------------------------------------------------- */
/* rehype 插件                                                                */
/* -------------------------------------------------------------------------- */

/** 标题：生成 GitHub 风格 id、收集 TOC、追加悬停锚点 */
function rehypeHeadings(collector: TocItem[]) {
  return (tree: any) => {
    const slugger = new GithubSlugger();
    visit(tree, 'element', (node: any) => {
      if (!/^h[1-6]$/.test(node.tagName)) return;
      const depth = Number(node.tagName.slice(1));
      const text = toString(node).trim();
      const id = slugger.slug(text || `section-${depth}`);
      node.properties = { ...(node.properties ?? {}), id };

      if (depth >= 2 && depth <= 3) {
        collector.push({ depth, text, id });
      }
      if (depth >= 2 && depth <= 4) {
        node.children.push({
          type: 'element',
          tagName: 'a',
          properties: {
            href: `#${id}`,
            className: ['heading-anchor'],
            'aria-hidden': 'true',
            tabIndex: -1,
          },
          children: [{ type: 'text', value: '#' }],
        });
      }
    });
  };
}

/** 代码块：包装工具栏（语言 + 复制）并做构建期着色 */
function rehypeShiki() {
  return async (tree: any) => {
    const highlighter = await getHighlighter();
    const targets: Array<{ parent: any; node: any }> = [];

    visit(tree, 'element', (node: any, index: number | undefined, parent: any) => {
      if (node.tagName !== 'pre' || !parent || typeof index !== 'number') return;
      targets.push({ parent, node });
    });

    for (const { parent, node } of targets) {
      const codeEl = (node.children ?? []).find((c: any) => c?.type === 'element' && c.tagName === 'code');
      const code = codeEl ? toString(codeEl) : toString(node);

      const classNames: string[] = Array.isArray(codeEl?.properties?.className)
        ? codeEl.properties.className.map(String)
        : [];
      const langClass = classNames.find((c) => c.startsWith('language-'));
      const requested = langClass ? langClass.slice('language-'.length).toLowerCase() : 'text';
      const lang = (LANGS as readonly string[]).includes(requested) ? requested : 'text';

      const { children } = highlighter.codeToHast(code.replace(/\n$/, ''), {
        lang,
        themes: { light: 'github-light-default', dark: 'github-dark-default' },
        defaultColor: false,
      });
      const pre = (children as any[]).find((c) => c?.type === 'element' && c.tagName === 'pre');
      if (!pre) continue;

      // 行号由 CSS 计数器画（::before 不会被复制进剪贴板），这里只告诉 CSS「这不止一行」
      const lineCount = code.replace(/\n$/, '').split('\n').length;

      const wrapper = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: ['code-block'],
          'data-lang': lang,
          ...(lineCount > 1 ? { 'data-lines': 'multi', 'data-line-count': String(lineCount) } : {}),
        },
        children: [
          {
            type: 'element',
            tagName: 'div',
            properties: { className: ['code-head'] },
            children: [
              {
                type: 'element',
                tagName: 'span',
                properties: { className: ['code-lang'] },
                children: [{ type: 'text', value: lang }],
              },
              {
                type: 'element',
                tagName: 'button',
                properties: {
                  type: 'button',
                  className: ['copy-btn'],
                  'aria-label': '复制代码',
                },
                children: [{ type: 'text', value: '复制' }],
              },
            ],
          },
          pre,
        ],
      };

      const at = parent.children.indexOf(node);
      if (at >= 0) parent.children.splice(at, 1, wrapper);
    }
  };
}

/** 图片：懒加载 + 异步解码，避免阻塞首屏 */
function rehypeImages() {
  return (tree: any) => {
    visit(tree, 'element', (node: any) => {
      if (node.tagName !== 'img') return;
      node.properties = {
        ...(node.properties ?? {}),
        loading: 'lazy',
        decoding: 'async',
      };
    });
  };
}

/* -------------------------------------------------------------------------- */
/* 对外入口                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 渲染 Markdown。注意每次都新建 processor —— 因为 rehypeHeadings 会往闭包里收集 TOC，
 * 复用实例会把上一篇的目录带到下一篇。Shiki highlighter 是模块级单例，不受影响。
 */
export async function renderMarkdown(markdown: string): Promise<RenderedMarkdown> {
  const toc: TocItem[] = [];
  const source = preprocessCallouts(markdown);

  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkNeutralizeHtml)
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeCallouts)
    .use(rehypeKatex, { strict: false })
    .use(rehypeHeadings, toc)
    .use(rehypeShiki)
    .use(rehypeImages)
    .use(rehypeStringify)
    .process(source);

  return { html: String(file), toc };
}
