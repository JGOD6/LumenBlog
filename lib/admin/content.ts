/**
 * 后台的文章写入层（M4）
 *
 * 读走 `features/posts/repository.ts`（带 mtime 缓存），写只在这里发生。
 * 之所以不让后台直接 `fs.writeFileSync`，是因为一条文章的生命周期里有三件事
 * 必须一起做对，散落在 route handler 里迟早会漏：
 *   1. slug 冲突检测（同一 slug 两个文件 = 站点上随机显示其中一个）
 *   2. 改 slug 时的旧路径记录（否则外链全断）
 *   3. 写入后让 Next 的缓存失效（ISR 页面 + content 读取缓存）
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { POSTS_DIR, readAllPosts, readPostSource, invalidateContentCache } from '@/features/posts/repository';
import type { PostMeta } from '@/features/posts/types';
import { DATA_DIR, readJson, safeFileName, writeFileAtomic, removeFile, ensureDir, TRASH_DIR } from '@/lib/fs-store';

const REDIRECT_FILE = path.join(DATA_DIR, 'redirects.json');

export type PostStatusInput = 'draft' | 'published' | 'scheduled' | 'archived';

export interface PostInput {
  title: string;
  slug?: string;
  summary?: string;
  content: string;
  categories?: string[];
  tags?: string[];
  series?: string | null;
  seriesOrder?: number | null;
  cover?: string | null;
  coverAlt?: string | null;
  status?: PostStatusInput;
  publishedAt?: string | null;
  featured?: boolean;
  pinned?: boolean;
  lang?: 'zh' | 'en';
}

export interface PostEditorData {
  meta: PostMeta;
  content: string;
  /** 文件实际路径（相对项目根），用于界面上显示"这篇躺哪个文件" */
  sourcePath: string;
}

/* --------------------------------- 工具 ---------------------------------- */

/** 由标题生成 slug：保留汉字与字母数字，标点折成连字符 */
export function slugify(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"’“”]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function toIso(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
}

export function listAllPosts(): PostMeta[] {
  return readAllPosts();
}

export function readForEdit(slug: string): PostEditorData | null {
  const source = readPostSource(slug);
  if (!source) return null;
  return {
    meta: source.meta,
    content: source.content,
    sourcePath: path.relative(process.cwd(), source.absolutePath),
  };
}

/* ------------------------------- 重定向表 -------------------------------- */

export type RedirectMap = Record<string, string>;

export function readRedirects(): RedirectMap {
  return readJson<RedirectMap>(REDIRECT_FILE, {});
}

export function lookupRedirect(slug: string): string | null {
  const map = readRedirects();
  const next = map[slug];
  return next && next !== slug ? next : null;
}

function rememberRedirect(oldSlug: string, newSlug: string): void {
  if (oldSlug === newSlug) return;
  const map = readRedirects();
  map[oldSlug] = newSlug;
  // 反向链（a→b，b→c）折叠成 a→c，避免多次跳转
  for (const [from, to] of Object.entries(map)) {
    if (to === oldSlug) map[from] = newSlug;
  }
  writeFileAtomic(REDIRECT_FILE, `${JSON.stringify(map, null, 2)}\n`);
}

/* --------------------------------- 保存 ---------------------------------- */

export interface SaveResult {
  meta: PostMeta;
  created: boolean;
  /** slug 发生变化时的旧值，调用方据此清理缓存与提示用户 */
  previousSlug?: string;
}

const TITLE_MAX = 120;
const SUMMARY_MAX = 300;

export function savePost(input: PostInput, existingSlug?: string): SaveResult {
  const title = input.title.trim();
  if (!title) throw new Error('标题不能为空');
  if (title.length > TITLE_MAX) throw new Error(`标题不能超过 ${TITLE_MAX} 字`);

  const content = input.content ?? '';
  const desiredSlug = (input.slug?.trim() || slugify(title) || `post-${Date.now()}`).replace(/^\/+|\/+$/g, '');
  if (!/^[\p{L}\p{N}._-]+$/u.test(desiredSlug)) {
    throw new Error('slug 只能包含汉字、字母、数字、点、下划线与连字符');
  }

  const previous = existingSlug ? readPostSource(existingSlug) : null;
  if (existingSlug && !previous) throw new Error('要修改的文章不存在');

  // 目标 slug 是否已被别的文件占用
  const occupied = readAllPosts().find((post) => post.slug === desiredSlug);
  if (occupied && occupied.slug !== existingSlug) {
    const err = new Error(`slug「${desiredSlug}」已被另一篇文章占用`);
    (err as Error & { fields?: Record<string, string> }).fields = { slug: '已被占用' };
    throw err;
  }

  const now = new Date().toISOString();
  const createdAt = previous?.meta.publishedAt ?? toIso(input.publishedAt, now);
  const publishedAt = previous ? toIso(input.publishedAt, previous.meta.publishedAt) : toIso(input.publishedAt, now);

  const frontmatter: Record<string, unknown> = {
    title,
    slug: desiredSlug,
    summary: (input.summary ?? '').trim().slice(0, SUMMARY_MAX) || undefined,
    publishedAt,
    updatedAt: now,
    status: input.status ?? previous?.meta.status ?? 'draft',
  };
  if (!previous) frontmatter.createdAt = createdAt;

  const categories = (input.categories ?? []).map((item) => item.trim()).filter(Boolean);
  const tags = (input.tags ?? []).map((item) => item.trim().replace(/^#/, '')).filter(Boolean);
  if (categories.length) frontmatter.categories = categories;
  if (tags.length) frontmatter.tags = tags;
  if (input.series) {
    frontmatter.series = input.series.trim();
    if (typeof input.seriesOrder === 'number' && Number.isFinite(input.seriesOrder)) {
      frontmatter.seriesOrder = input.seriesOrder;
    }
  }
  if (input.cover) frontmatter.cover = input.cover.trim();
  if (input.coverAlt) frontmatter.coverAlt = input.coverAlt.trim();
  if (input.featured) frontmatter.featured = true;
  if (input.pinned) frontmatter.pinned = true;
  if (input.lang === 'en') frontmatter.lang = 'en';

  // gray-matter 用 js-yaml 序列化：字符串日期会输出成裸 timestamp，读回来是 Date，
  // repository 的 toISOString 已能处理两种形态，所以不再手工拼 YAML 头。
  const body = matter.stringify(content.trim() ? `\n${content.trim()}\n` : '\n', frontmatter);

  const targetFile = path.join(POSTS_DIR, `${safeFileName(desiredSlug, 'post')}.md`);
  ensureDir(POSTS_DIR);
  writeFileAtomic(targetFile, body);

  // 改 slug 时删掉旧文件，旧路径进重定向表
  if (previous && path.resolve(previous.absolutePath) !== path.resolve(targetFile)) {
    removeFile(previous.absolutePath);
    rememberRedirect(existingSlug as string, desiredSlug);
  }

  invalidateContentCache();
  const saved = readPostSource(desiredSlug);
  if (!saved) throw new Error('写入成功但回读失败，请检查 content/posts 目录');

  return {
    meta: saved.meta,
    created: !previous,
    previousSlug: previous && previous.meta.slug !== saved.meta.slug ? previous.meta.slug : undefined,
  };
}

/* --------------------------------- 删除 ---------------------------------- */

export interface DeleteResult {
  trashedTo: string;
  restorable: boolean;
}

/**
 * 删除 = 移到 data/trash/（软删除）。
 * 理由：后台一个误点就永久丢一篇长文，代价太高；回收站让这个操作可逆。
 */
export function trashPost(slug: string): DeleteResult {
  const source = readPostSource(slug);
  if (!source) throw new Error('文章不存在');

  ensureDir(TRASH_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `${stamp}__${path.basename(source.absolutePath)}`;
  const target = path.join(TRASH_DIR, name);
  fs.renameSync(source.absolutePath, target);
  invalidateContentCache();

  return { trashedTo: path.relative(process.cwd(), target), restorable: true };
}

export function listTrash(): Array<{ name: string; size: number; at: string }> {
  try {
    return fs
      .readdirSync(TRASH_DIR)
      .filter((name) => name.endsWith('.md'))
      .map((name) => {
        const stat = fs.statSync(path.join(TRASH_DIR, name));
        return {
          name,
          size: stat.size,
          at: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.at.localeCompare(a.at));
  } catch {
    return [];
  }
}
