#!/usr/bin/env node
/**
 * 全站备份：npm run backup
 *
 * 打包两份东西到 backups/lumen-YYYYMMDD-HHmm.zip：
 *   content/  —— 文章与独立页的 Markdown（唯一的真源）
 *   data/     —— 实例状态：站点设置、上传的图片、重定向表、回收站、管理口令哈希
 *
 * 有意排除：
 *   data/.secret  会话签名密钥。恢复后所有人重新登录即可，没必要把钥匙随备份流出去。
 *
 * 实现上用 Node 内置能力手写最小 ZIP（store + 可选 deflate），
 * 图片/字体这类已压缩文件直接 store，避免对几十 MB 做无效压缩。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const contentDir = path.join(root, 'content');
const dataDir = path.join(root, 'data');
const backupDir = path.join(root, 'backups');

/** 不随备份走的文件（相对 root 的 posix 路径） */
const EXCLUDE = new Set(['data/.secret', 'data/.secret.tmp']);

/** 已压缩的格式：直接 store */
const NO_DEFLATE = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.woff',
  '.woff2',
  '.zip',
  '.mp4',
  '.webm',
  '.pdf',
]);

if (!fs.existsSync(contentDir)) {
  console.error('找不到 content/ 目录，请在项目根目录执行。');
  process.exit(1);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

const now = new Date();
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(
  now.getMinutes(),
)}`;

const sources = [contentDir, dataDir].filter((dir) => fs.existsSync(dir));
const files = sources
  .flatMap((dir) => walk(dir))
  .map((full) => ({ full, name: path.relative(root, full).split(path.sep).join('/') }))
  .filter((item) => !EXCLUDE.has(item.name))
  .sort((a, b) => (a.name < b.name ? -1 : 1));

if (files.length === 0) {
  console.error('content/ 与 data/ 都是空的，没什么可备份。');
  process.exit(1);
}

// ---- 最小 ZIP 写入（deflate 压缩，兼容 unzip / 资源管理器 / macOS 归档工具）
const chunks = [];
const central = [];
let offset = 0;

const crcTable = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

for (const { full, name } of files) {
  const data = fs.readFileSync(full);
  const ext = path.extname(name).toLowerCase();
  const skipDeflate = NO_DEFLATE.has(ext) || data.length < 256;
  const deflated = skipDeflate ? data : zlib.deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  // 压缩没变小就用 store
  const useDeflate = !skipDeflate && deflated.length < data.length;
  const payload = useDeflate ? deflated : data;
  const method = useDeflate ? 8 : 0;
  const nameBuf = Buffer.from(name, 'utf8');

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);

  chunks.push(local, nameBuf, payload);

  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(0x0800, 8);
  entry.writeUInt16LE(method, 10);
  entry.writeUInt16LE(0, 12);
  entry.writeUInt16LE(0, 14);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(payload.length, 20);
  entry.writeUInt32LE(data.length, 24);
  entry.writeUInt16LE(nameBuf.length, 28);
  entry.writeUInt16LE(0, 30);
  entry.writeUInt16LE(0, 32);
  entry.writeUInt16LE(0, 34);
  entry.writeUInt16LE(0, 36);
  entry.writeUInt32LE(0, 38);
  entry.writeUInt32LE(offset, 42);
  central.push(entry, nameBuf);

  offset += local.length + nameBuf.length + payload.length;
}

const centralSize = central.reduce((sum, buffer) => sum + buffer.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

fs.mkdirSync(backupDir, { recursive: true });
const target = path.join(backupDir, `lumen-${stamp}.zip`);
fs.writeFileSync(target, Buffer.concat([...chunks, ...central, end]));

const size = fs.statSync(target).size;
const byRoot = new Map();
for (const { name } of files) {
  const top = name.split('/')[0];
  byRoot.set(top, (byRoot.get(top) ?? 0) + 1);
}
const summary = [...byRoot.entries()].map(([k, v]) => `${k}/ ${v} 个`).join('，');

console.log(`已备份 ${files.length} 个文件（${summary}）→ ${path.relative(root, target)}（${(size / 1024).toFixed(1)} KB）`);
console.log('已排除 data/.secret（会话密钥），恢复后需重新登录。');
console.log('恢复方式：解压后把 content/ 与 data/ 覆盖回项目根目录即可。');
