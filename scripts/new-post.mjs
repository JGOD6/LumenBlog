#!/usr/bin/env node
/**
 * 新建文章脚手架：npm run new -- "文章标题"
 * 生成 content/posts/<slug>.md，自动写好 frontmatter 与示例结构。
 * 中文标题会生成时间戳型 slug（拼音化需要额外依赖，这里保持零依赖）。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const postsDir = path.join(root, 'content', 'posts');

const title = process.argv.slice(2).join(' ').trim();

if (!title) {
  console.error('用法：npm run new -- "文章标题"');
  process.exit(1);
}

function pad(value) {
  return String(value).padStart(2, '0');
}

const now = new Date();
const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(
  now.getMinutes(),
)}`;

const ascii = title
  .toLowerCase()
  .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
  .replace(/^-+|-+$/g, '');

const slug = /[a-z0-9]/.test(ascii) && !/[\u4e00-\u9fff]/.test(ascii) ? ascii : `post-${stamp}`;

if (/\s/.test(slug) || slug.length === 0) {
  console.error('标题无法生成合法 slug，请改用英文标题，或手动创建文件。');
  process.exit(1);
}

const file = path.join(postsDir, `${slug}.md`);

if (fs.existsSync(file)) {
  console.error(`文件已存在：${path.relative(root, file)}`);
  process.exit(1);
}

const template = `---
title: "${title}"
date: ${date}
summary: "一句话说清这篇要解决的问题。"
category: 技术
tags:
  - 待补
status: draft
---

开头先给结论：读者读完这一段就该知道这篇文章值不值得继续看。

## 第一节

正文从这里开始。支持 GFM（表格、任务列表、删除线）、KaTeX 公式、Shiki 代码高亮，
以及下面的提示块语法。

:::tip
提示块支持 tip / note / warn / danger 四种语气，内部可以继续写 **Markdown**。
:::

\`\`\`ts
export function hello(name: string): string {
  return \`hello, \${name}\`;
}
\`\`\`

## 小结

- 一句话结论
- 一个可执行的下一步
`;

fs.mkdirSync(postsDir, { recursive: true });
fs.writeFileSync(file, template, 'utf8');

console.log(`已创建：${path.relative(root, file)}`);
console.log('status 为 draft，写完改成 published 才会出现在站点上。');
