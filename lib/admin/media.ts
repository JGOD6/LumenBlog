/**
 * 媒体库（M4）
 *
 * 安全边界：
 * - 扩展名与 MIME 都不可信，**只认文件头魔数**。一张改名成 .png 的 .svg
 *   能携带脚本，而 SVG 是图片格式里唯一可以带脚本的，因此直接不让传 SVG；
 * - 落盘名不采用用户提供的文件名（`../`、NTFS 保留名、超长名都会出问题），
 *   只用「年月目录 + 时间戳 + 随机串 + 清洗后的原名」；
 * - 上限 8MB（docs/04 §0.3），在读取 buffer 之前先用 size 判断，避免把 500MB 读进内存。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR, ensureDir, removeFile, safeFileName, writeFileAtomic } from '@/lib/fs-store';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export interface MediaItem {
  name: string;
  /** 相对 public 的路径，可直接塞进 <img src> */
  url: string;
  size: number;
  uploadedAt: string;
}

type Sniffed = { ext: string; mime: string } | null;

/** 文件头魔数 → 真实类型。认不出的一律拒绝。 */
function sniff(buffer: Buffer): Sniffed {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: '.png', mime: 'image/png' };
  }
  // GIF: GIF87a / GIF89a
  if (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a') {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: '.webp', mime: 'image/webp' };
  }
  // AVIF / HEIF: ....ftypavif
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') return { ext: '.avif', mime: 'image/avif' };
  }
  return null;
}

export interface SaveUploadResult {
  item: MediaItem;
  note?: string;
}

export function saveUpload(originalName: string, buffer: Buffer): SaveUploadResult {
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(`文件超过 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)}MB 上限`);
  }
  const kind = sniff(buffer);
  if (!kind) {
    throw new Error('只支持真实的 JPG / PNG / GIF / WebP / AVIF 图片（SVG 出于安全考虑不支持）');
  }

  const now = new Date();
  const folder = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dir = path.join(UPLOAD_DIR, folder);
  ensureDir(dir);

  const base = safeFileName(path.parse(originalName).name, 'image').slice(0, 40);
  const stamp = `${now.getTime().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const fileName = `${base}-${stamp}${kind.ext}`;
  const absolute = path.join(dir, fileName);

  writeFileAtomic(absolute, buffer);

  return {
    item: {
      name: fileName,
      url: `/uploads/${folder}/${fileName}`,
      size: buffer.length,
      uploadedAt: now.toISOString(),
    },
    note: path.extname(originalName).toLowerCase() !== kind.ext
      ? `原扩展名 ${path.extname(originalName) || '（无）'} 与真实格式 ${kind.ext} 不一致，已按真实格式保存`
      : undefined,
  };
}

/** 媒体库列表：以磁盘为准，不做索引文件（索引会和手动删文件的结果对不上） */
export function listMedia(limit = 200): MediaItem[] {
  const out: MediaItem[] = [];
  let folders: string[] = [];
  try {
    folders = fs.readdirSync(UPLOAD_DIR);
  } catch {
    return [];
  }

  for (const folder of folders) {
    const dir = path.join(UPLOAD_DIR, folder);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(dir);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;

    let files: string[] = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (file.startsWith('.')) continue;
      try {
        const fileStat = fs.statSync(path.join(dir, file));
        out.push({
          name: file,
          url: `/uploads/${folder}/${file}`,
          size: fileStat.size,
          uploadedAt: fileStat.mtime.toISOString(),
        });
      } catch {
        /* 被占用的文件跳过 */
      }
    }
  }

  return out.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, limit);
}

/**
 * 删除媒体。参数是 `/uploads/202612/xxx.png` 这样的 URL 或 `202612/xxx.png`。
 * 只接受落在 data/uploads 内的路径，其余（`..`、绝对路径、协议名）一律拒绝。
 */
export function deleteMedia(relative: string): { deleted: boolean } {
  const cleaned = relative.replace(/^\/+/, '').replace(/^uploads\/?/, '');
  if (!cleaned || cleaned.includes('..') || path.isAbsolute(cleaned) || /^[a-z]+:/i.test(cleaned)) {
    throw new Error('非法的媒体路径');
  }
  const absolute = path.resolve(UPLOAD_DIR, cleaned);
  const root = path.resolve(UPLOAD_DIR);
  if (!absolute.startsWith(root + path.sep)) throw new Error('非法的媒体路径');
  return { deleted: removeFile(absolute) };
}
