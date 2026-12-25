#!/usr/bin/env node
/**
 * 内链检查 —— `npm run check:links`
 *
 * 只查**站内**的东西，不联网、不发请求，纯读文件：
 *   1. Markdown 里的路由链接（`/posts/xxx`、`/tags/xxx`、`/p/about`…）指向的文章/页面/标签是否真的存在
 *   2. Markdown 之间的相对链接（`../docs/09-…md`、`./xxx.md`）
 *   3. `![](/uploads/…)` 这类图片在 `data/uploads/` 下是否真的存在（缺失只报警告，因为 `data/` 不进版本库）
 *
 * 为什么值得有：删文章、改 slug、改专栏名都会让旧链接变成 404，而 404 不会让构建失败，
 * 也不会让测试变红 —— 只有真的点进去才会发现。这个脚本把这件事变成退出码。
 *
 * 用法：
 *   node scripts/check-links.mjs            检查 content/ 下所有 md
 *   node scripts/check-links.mjs --strict   把警告也当失败（CI 里想更严时用）
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT = path.join(ROOT, 'content');
const UPLOADS = path.join(ROOT, 'data', 'uploads');
const STRICT = process.argv.includes('--strict');

// ---------------------------------------------------------------------------
// 一、把站点"实际有哪些东西"读进来
// ---------------------------------------------------------------------------

/** 只解析本脚本用得上的 frontmatter 字段：标量 + `- item` 列表 */
function readFrontmatter(raw) {
  if (!raw.startsWith('---')) return {};
  const end = raw.indexOf('\n---', 3);
  if (end < 0) return {};
  const block = raw.slice(3, end).split(/\r?\n/);
  const out = {};
  let listKey = null;
  for (const line of block) {
    const item = line.match(/^\s*-\s+(.*)$/);
    if (item && listKey) {
      out[listKey].push(item[1].trim());
      continue;
    }
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value === '') {
      listKey = key;
      out[key] = [];
    } else {
      listKey = null;
      out[key] = value.trim();
    }
  }
  return out;
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

const postFiles = fs.existsSync(path.join(CONTENT, 'posts'))
  ? fs.readdirSync(path.join(CONTENT, 'posts')).filter((n) => n.endsWith('.md'))
  : [];

const published = new Set();
const drafts = new Set();
const tags = new Set();
const categories = new Set();
const series = new Set();

for (const name of postFiles) {
  const full = path.join(CONTENT, 'posts', name);
  const fm = readFrontmatter(fs.readFileSync(full, 'utf8'));
  const slug = fm.slug || name.replace(/\.md$/, '');
  const isDraft = String(fm.status ?? '') === 'draft';
  (isDraft ? drafts : published).add(slug);
  for (const t of fm.tags ?? []) tags.add(t);
  for (const c of fm.categories ?? []) categories.add(c);
  if (fm.series) series.add(fm.series);
}

const pageFiles = fs.existsSync(path.join(CONTENT, 'pages'))
  ? fs.readdirSync(path.join(CONTENT, 'pages')).filter((n) => n.endsWith('.md'))
  : [];
const pages = new Set();
for (const name of pageFiles) {
  const fm = readFrontmatter(fs.readFileSync(path.join(CONTENT, 'pages', name), 'utf8'));
  pages.add(fm.slug || name.replace(/\.md$/, ''));
}

// 静态页面与机器可读路由：这些只要存在就是 200
const STATIC_ROUTES = new Set([
  '/',
  '/posts',
  '/archive',
  '/tags',
  '/categories',
  '/series',
  '/search',
  '/guestbook',
  '/offline',
  '/rss.xml',
  '/atom.xml',
  '/sitemap.xml',
  '/robots.txt',
  '/manifest.webmanifest',
  '/icon.svg',
  '/search-index.json',
]);

// public/ 下真实存在的文件（`/sw.js`、`/icons/…`）
const publicFiles = new Set();
function walkPublic(dir, prefix = '') {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) walkPublic(path.join(dir, entry.name), rel);
    else publicFiles.add(rel);
  }
}
walkPublic(path.join(ROOT, 'public'));

// ---------------------------------------------------------------------------
// 二、把每个 md 里的链接抠出来，逐条判定
// ---------------------------------------------------------------------------

const errors = [];
const warnings = [];
// `[文字](目标)` 与 `![alt](目标)`；目标后面允许有 `"title"`
const MD_LINK = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

function report(file, lineNo, level, target, reason) {
  const where = `${path.relative(ROOT, file).replace(/\\/g, '/')}:${lineNo}`;
  (level === 'error' ? errors : warnings).push(`${where}  ${target}  —— ${reason}`);
}

function checkRoute(file, lineNo, target) {
  // 去掉 ?query 与 #hash，只留路径
  const bare = target.split('#')[0].split('?')[0];
  const decoded = decodeURIComponent(bare);

  if (STATIC_ROUTES.has(decoded)) return;
  if (publicFiles.has(decoded)) return;

  const seg = decoded.split('/').filter(Boolean);

  if (seg[0] === 'posts' && seg.length === 2) {
    if (published.has(seg[1])) return;
    if (drafts.has(seg[1])) {
      report(file, lineNo, 'warn', target, '指向草稿，线上是 404（草稿不进路由）');
      return;
    }
    report(file, lineNo, 'error', target, '没有这个 slug 的文章');
    return;
  }
  if (seg[0] === 'tags' && seg.length === 2) {
    if (tags.has(seg[1])) return;
    report(file, lineNo, 'error', target, `没有这个标签（现有 ${tags.size} 个）`);
    return;
  }
  if (seg[0] === 'categories' && seg.length === 2) {
    if (categories.has(seg[1])) return;
    report(file, lineNo, 'error', target, '没有这个分类');
    return;
  }
  if (seg[0] === 'series' && seg.length === 2) {
    if (series.has(seg[1])) return;
    report(file, lineNo, 'error', target, '没有这个专栏');
    return;
  }
  if (seg[0] === 'p' && seg.length === 2) {
    if (pages.has(seg[1])) return;
    report(file, lineNo, 'error', target, `没有这个独立页（content/pages 下 ${pages.size} 个）`);
    return;
  }
  if (seg[0] === 'uploads') {
    // 上传物在 data/ 下，不进版本库：缺失只提醒，不判错
    const rel = decoded.replace(/^\/uploads\//, '');
    if (fs.existsSync(path.join(UPLOADS, rel))) return;
    report(file, lineNo, 'warn', target, 'data/uploads 下没有这个文件（可能是换了机器或清过 data）');
    return;
  }

  report(file, lineNo, 'error', target, '未知的站内路径，没有任何路由会响应它');
}

function checkRelative(file, lineNo, target) {
  const noHash = target.split('#')[0];
  if (!noHash) return; // 纯锚点
  const resolved = path.resolve(path.dirname(file), decodeURIComponent(noHash));
  if (fs.existsSync(resolved)) return;
  report(file, lineNo, 'error', target, '相对路径指向的文件不存在');
}

let checkedLinks = 0;
for (const file of walk(CONTENT)) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const match of line.matchAll(MD_LINK)) {
      const target = match[1];
      if (/^(https?:|mailto:|data:|#)/.test(target)) continue; // 外链、邮件、纯锚点不查
      checkedLinks += 1;
      if (target.startsWith('/')) checkRoute(file, index + 1, target);
      else checkRelative(file, index + 1, target);
    }
  });
}

// ---------------------------------------------------------------------------
// 三、输出
// ---------------------------------------------------------------------------
const dim = (s) => `\u001b[2m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const yellow = (s) => `\u001b[33m${s}\u001b[0m`;
const green = (s) => `\u001b[32m${s}\u001b[0m`;

console.log(
  dim(
    `扫描 content/ 下 ${postFiles.length + pageFiles.length} 个 md、${checkedLinks} 条站内链接；` +
      `已知：${published.size} 篇已发布 / ${drafts.size} 篇草稿 / ${tags.size} 个标签 / ` +
      `${categories.size} 个分类 / ${series.size} 个专栏 / ${pages.size} 个独立页`,
  ),
);

for (const line of errors) console.log(red(`  ✗ ${line}`));
for (const line of warnings) console.log(yellow(`  ! ${line}`));

if (errors.length === 0 && warnings.length === 0) {
  console.log(green(`✓ 内链全部有效（0 错误 / 0 警告）`));
  process.exit(0);
}

if (errors.length === 0) {
  console.log(yellow(`\n${warnings.length} 条警告，0 条错误${STRICT ? '（--strict 下视为失败）' : ''}`));
  process.exit(STRICT ? 1 : 0);
}

console.log(red(`\n${errors.length} 条错误、${warnings.length} 条警告`));
process.exit(1);
