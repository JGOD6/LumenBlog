#!/usr/bin/env node
/**
 * 生成 PWA / apple-touch 图标。
 *
 * 为什么不直接手放 PNG：图标必须和 `app/icon.svg`（favicon）视觉一致，
 * 一改 SVG 就得四张 PNG 全部重出。这里用已装的 Playwright 把 SVG 渲染成位图，
 * 一条命令重生成全部尺寸，避免"favicon 换了、手机主屏图标还是旧的"。
 *
 * 用法：node scripts/gen-icons.mjs
 * 产物：public/icons/{icon-192,icon-512,maskable-512,apple-touch-icon}.png
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.join(process.cwd(), 'public', 'icons');

/** 底图：与 app/icon.svg 同款（深底 + 靛蓝→青 光晕 + 米白小圆）。 */
function svg({ scale = 1 } = {}) {
  // maskable 图标要求主体落在中心 80% 的"安全区"里，否则被圆形/水滴形遮罩裁到。
  const t = scale === 1 ? '' : ` transform="translate(32 32) scale(${scale}) translate(-32 -32)"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4f46e5" />
      <stop offset="1" stop-color="#06b6d4" />
    </linearGradient>
  </defs>
  <rect width="64" height="64" fill="#0b0c0f" />
  <g${t}>
    <circle cx="24" cy="26" r="11" fill="url(#g)" opacity="0.95" />
    <circle cx="40" cy="38" r="7" fill="#fbfaf7" opacity="0.9" />
  </g>
</svg>`;
}

const TARGETS = [
  { file: 'icon-192.png', size: 192, scale: 1, radius: 0 },
  { file: 'icon-512.png', size: 512, scale: 1, radius: 0 },
  // maskable：主体缩到 78%，留出遮罩余量；背景铺满整块（不加圆角，系统自己裁）。
  { file: 'maskable-512.png', size: 512, scale: 0.78, radius: 0 },
  // iOS 主屏图标不支持透明与圆角，正方形不透明底最稳。
  { file: 'apple-touch-icon.png', size: 180, scale: 1, radius: 0 },
];

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ deviceScaleFactor: 1 });

await mkdir(OUT_DIR, { recursive: true });

for (const { file, size, scale } of TARGETS) {
  await page.setViewportSize({ width: size, height: size });
  const html = `<!doctype html><html><body style="margin:0;padding:0;overflow:hidden">
    <div style="width:${size}px;height:${size}px;line-height:0">${svg({ scale }).replace(
      'width="64" height="64"',
      `width="${size}" height="${size}"`,
    )}</div></body></html>`;
  await page.setContent(html, { waitUntil: 'load' });
  const png = await page.screenshot({ type: 'png', omitBackground: false });
  await writeFile(path.join(OUT_DIR, file), png);
  console.log(`✓ ${path.relative(process.cwd(), path.join(OUT_DIR, file))}  ${size}×${size}  ${png.length} B`);
}

await browser.close();
