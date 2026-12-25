'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch, errorText } from './client';
import styles from './MarkdownPane.module.css';

interface MarkdownPaneProps {
  value: string;
  onChange: (value: string) => void;
  /** 保存中/已保存的提示由外层交给这里渲染在工具栏右侧 */
  statusText?: string;
}

interface PreviewState {
  html: string;
  words: number;
  minutes: number;
  renderMs: number;
  error: string | null;
}

const EMPTY_PREVIEW: PreviewState = { html: '', words: 0, minutes: 0, renderMs: 0, error: null };

/** 工具栏：每一项都是"在当前选区上做一次文本变换"，没有富文本编辑器的中间层 */
const TOOLS = [
  { id: 'h2', label: 'H2', title: '二级标题（Ctrl+2）' },
  { id: 'h3', label: 'H3', title: '三级标题（Ctrl+3）' },
  { id: 'bold', label: 'B', title: '加粗（Ctrl+B）', strong: true },
  { id: 'italic', label: 'I', title: '斜体（Ctrl+I）', italic: true },
  { id: 'code', label: '‹›', title: '行内代码' },
  { id: 'codeblock', label: '```', title: '代码块（Ctrl+K）' },
  { id: 'link', label: '↗', title: '链接（Ctrl+L）' },
  { id: 'image', label: '▤', title: '图片' },
  { id: 'quote', label: '❝', title: '引用' },
  { id: 'callout', label: '⚠', title: '提示块' },
  { id: 'table', label: '⊞', title: '表格' },
  { id: 'math', label: '∑', title: '公式' },
  { id: 'hr', label: '—', title: '分隔线' },
] as const;

type ToolId = (typeof TOOLS)[number]['id'];

export function MarkdownPane({ value, onChange, statusText }: MarkdownPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [preview, setPreview] = useState<PreviewState>(EMPTY_PREVIEW);
  const [rendering, setRendering] = useState(false);
  const [layout, setLayout] = useState<'split' | 'write' | 'read'>('split');

  /* ------------------------------ 选区变换 ------------------------------ */

  const replaceRange = useCallback(
    (start: number, end: number, text: string, selectStart?: number, selectEnd?: number) => {
      const next = value.slice(0, start) + text + value.slice(end);
      onChange(next);
      // 等 React 把新值写回 DOM 再恢复光标，否则设置 selection 会被覆盖
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        const s = selectStart ?? start + text.length;
        const e = selectEnd ?? s;
        el.setSelectionRange(s, e);
      });
    },
    [onChange, value],
  );

  const wrapSelection = useCallback(
    (before: string, after: string, placeholder: string) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = value.slice(start, end) || placeholder;
      replaceRange(start, end, `${before}${selected}${after}`, start + before.length, start + before.length + selected.length);
    },
    [replaceRange, value],
  );

  const prefixLines = useCallback(
    (prefix: string | ((index: number) => string)) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const lineEnd = value.indexOf('\n', end);
      const stop = lineEnd === -1 ? value.length : lineEnd;
      const block = value.slice(lineStart, stop);
      const lines = block.split('\n');
      const next = lines
        .map((line, index) => `${typeof prefix === 'function' ? prefix(index) : prefix}${line}`)
        .join('\n');
      replaceRange(lineStart, stop, next, lineStart, lineStart + next.length);
    },
    [replaceRange, value],
  );

  const insertBlock = useCallback(
    (text: string, careOffset?: number) => {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const needsLeadingBreak = start > 0 && value[start - 1] !== '\n';
      const payload = `${needsLeadingBreak ? '\n' : ''}${text}`;
      replaceRange(start, el.selectionEnd, payload, start + payload.length - (careOffset ?? 0));
    },
    [replaceRange, value],
  );

  const runTool = useCallback(
    (id: ToolId) => {
      switch (id) {
        case 'h2':
          prefixLines('## ');
          break;
        case 'h3':
          prefixLines('### ');
          break;
        case 'bold':
          wrapSelection('**', '**', '粗体文字');
          break;
        case 'italic':
          wrapSelection('*', '*', '斜体文字');
          break;
        case 'code':
          wrapSelection('`', '`', 'code');
          break;
        case 'codeblock':
          insertBlock('```ts\n\n```\n', 5);
          break;
        case 'link':
          wrapSelection('[', '](https://)', '链接文字');
          break;
        case 'image':
          insertBlock('![图片说明](/uploads/202612/example.png)\n', 0);
          break;
        case 'quote':
          prefixLines('> ');
          break;
        case 'callout':
          insertBlock(':::tip 小提示\n这里是可以加粗、列表、代码的正文。\n:::\n', 0);
          break;
        case 'table':
          insertBlock('| 列一 | 列二 |\n| --- | --- |\n| 值 | 值 |\n', 0);
          break;
        case 'math':
          insertBlock('$$\nE = mc^2\n$$\n', 5);
          break;
        case 'hr':
          insertBlock('\n---\n', 0);
          break;
        default:
          break;
      }
    },
    [insertBlock, prefixLines, wrapSelection],
  );

  /* -------------------------------- 预览 -------------------------------- */

  useEffect(() => {
    setRendering(true);
    const timer = setTimeout(async () => {
      const result = await apiFetch<{ html: string; words: number; minutes: number; renderMs: number }>(
        '/api/posts/preview',
        { method: 'POST', body: JSON.stringify({ markdown: value }) },
      );
      setRendering(false);
      if (!result.ok) {
        setPreview((prev) => ({ ...prev, error: errorText(result.error) }));
        return;
      }
      setPreview({ ...result.data, error: null });
    }, 420);

    return () => clearTimeout(timer);
  }, [value]);

  /* ------------------------------ 键盘快捷键 ----------------------------- */

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = textareaRef.current;
    if (!el) return;
    const mod = event.metaKey || event.ctrlKey;

    // Tab 缩进：插入两个空格而不是跳出输入框
    if (event.key === 'Tab') {
      event.preventDefault();
      replaceRange(el.selectionStart, el.selectionEnd, '  ');
      return;
    }

    if (mod && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      runTool('bold');
      return;
    }
    if (mod && event.key.toLowerCase() === 'i') {
      event.preventDefault();
      runTool('italic');
      return;
    }
    if (mod && event.key === '2') {
      event.preventDefault();
      runTool('h2');
      return;
    }
    if (mod && event.key === '3') {
      event.preventDefault();
      runTool('h3');
      return;
    }
    if (mod && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      runTool('codeblock');
      return;
    }
    if (mod && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      runTool('link');
      return;
    }
    if (mod && event.key === 'Enter') {
      // Ctrl+Enter 交给外层"保存并发布"（冒泡上去）
      return;
    }
  }

  const previewClass = useMemo(() => `prose ${styles.prose}`, []);

  return (
    <section className={styles.pane} aria-label="正文编辑器">
      <div className={styles.bar}>
        <div className={styles.tools} role="toolbar" aria-label="插入">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={`${styles.tool} ${'strong' in tool && tool.strong ? styles.bold : ''} ${
                'italic' in tool && tool.italic ? styles.italic : ''
              }`}
              title={tool.title}
              onClick={() => runTool(tool.id)}
            >
              {tool.label}
            </button>
          ))}
        </div>

        <div className={styles.barRight}>
          <span className={styles.counter}>
            {preview.words} 字 · {preview.minutes} 分钟
            {rendering ? <em className={styles.live}>渲染中…</em> : null}
          </span>
          <div className={styles.layouts} role="group" aria-label="视图模式">
            {(['write', 'split', 'read'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`${styles.layoutBtn} ${layout === mode ? styles.layoutActive : ''}`}
                onClick={() => setLayout(mode)}
                title={mode === 'write' ? '只看编辑' : mode === 'split' ? '左右分栏' : '只看预览'}
              >
                {mode === 'write' ? '写' : mode === 'split' ? '分' : '读'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={`${styles.body} ${styles[layout]}`}>
        {layout !== 'read' ? (
          <div className={styles.writeCol}>
            <textarea
              ref={textareaRef}
              className={styles.textarea}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={'在这里写正文，支持 Markdown。\n\n## 小标题\n\n- 列表、**加粗**、`行内代码`\n- :::tip 提示块 :::、$公式$、```代码块```'}
              spellCheck={false}
              aria-label="Markdown 正文"
            />
            {statusText ? <span className={styles.status}>{statusText}</span> : null}
          </div>
        ) : null}

        {layout !== 'write' ? (
          <div className={styles.readCol}>
            <div className={styles.readHead}>
              <span>预览</span>
              {preview.renderMs > 0 ? <span className={styles.ms}>{preview.renderMs}ms</span> : null}
            </div>
            {preview.error ? (
              <p className={styles.previewError}>{preview.error}</p>
            ) : (
              <div
                className={previewClass}
                // 渲染结果来自 lib/markdown.ts，管线内已把裸 HTML 降级为文本（见该文件注释）
                dangerouslySetInnerHTML={{
                  __html:
                    preview.html ||
                    '<p style="color:var(--text-faint);font-size:0.92rem">开始写，右边就会出现效果。</p>',
                }}
              />
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
