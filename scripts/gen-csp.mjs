/**
 * 扫描构建产物里所有内联 <script>，算出 sha256 白名单，写到 .next/csp-hashes.json。
 *
 * 为什么要在文件里写一遍：`next.config.ts` 的 headers() 在**构建期**求值一次，
 * 那时 html 还没生成，拿不到 hash；所以只能在 build 之后算，再由 middleware
 * 在运行时读这个文件拼 CSP 头。见 middleware.ts。
 *
 * 由 `npm run build` 自动调用（见 package.json）。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const appDir = path.join(root, '.next', 'server', 'app');
const outFile = path.join(root, '.next', 'csp-hashes.json');

if (!fs.existsSync(appDir)) {
  console.error('[csp] 找不到 .next/server/app，先跑 next build');
  process.exit(1);
}

/** 递归收集 .html */
function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (/\.html$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

// 只认没有 src 的 <script>；有 src 的走 'self'，不需要 hash
const SCRIPT_RE = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;

const hashes = new Set();
const files = walk(appDir);

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  for (const match of html.matchAll(SCRIPT_RE)) {
    const body = match[1];
    if (!body || !body.trim()) continue;
    const digest = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
    hashes.add(`'sha256-${digest}'`);
  }
}

const list = [...hashes].sort();
fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), pages: files.length, scriptSrc: list }, null, 2));

// 头体积预警：Nginx 默认 large_client_header_buffers 是 8k，超了会 400（见 docs/09 §7）
const headerBytes = list.reduce((sum, item) => sum + item.length + 1, 0) + 40;
const kb = (headerBytes / 1024).toFixed(1);
console.log(`[csp] ${files.length} 个 html，${list.length} 条内联脚本指纹 -> .next/csp-hashes.json`);
console.log(`[csp] script-src 头部体积约 ${kb}KB${headerBytes > 8192 ? '（> 8KB，反代需放宽 header buffer，或设 LUMEN_CSP_MAX_HASHES=0 降级）' : ''}`);
