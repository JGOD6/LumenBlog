/**
 * 内容仓库：负责"文件 → 数据"的读取与规范化。
 * 只做读取，不做渲染（渲染在 features/posts/service.ts），也不做业务过滤。
 *
 * 缓存策略：按文件 mtime 失效。一个文件没改过，就不会重复解析 frontmatter。
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { frontmatterSchema, type RawFrontmatter } from './schema';
import type { PageMeta, PageDetail, PostMeta, PostStatus } from './types';
import { countWords, excerpt, readingMinutes, stripMarkdown } from '@/lib/text';

const CONTENT_DIR = path.join(process.cwd(), 'content');
export const POSTS_DIR = path.join(CONTENT_DIR, 'posts');
export const PAGES_DIR = path.join(CONTENT_DIR, 'pages');

interface SourceEntry {
  mtimeMs: number;
  raw: RawFrontmatter;
  content: string;
}

const sourceCache = new Map<string, SourceEntry>();

function listMarkdownFiles(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.md'))
      .sort();
  } catch {
    return [];
  }
}

function toISOString(value: unknown, fallback: string): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return fallback;
}

function titleFromContent(content: string): string | null {
  const match = /^#\s+(.+)$/m.exec(content);
  return match?.[1]?.trim() ?? null;
}

function readSource(filePath: string): SourceEntry | null {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    sourceCache.delete(filePath);
    return null;
  }

  const cached = sourceCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached;

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = matter(raw);
    const validated = frontmatterSchema.safeParse(parsed.data);

    if (!validated.success) {
      console.warn(
        `[content] frontmatter 校验失败，已按默认值处理：${path.relative(process.cwd(), filePath)}`,
        validated.error.issues,
      );
    }

    const entry: SourceEntry = {
      mtimeMs: stat.mtimeMs,
      raw: validated.success ? validated.data : ({} as RawFrontmatter),
      content: parsed.content.trim(),
    };
    sourceCache.set(filePath, entry);
    return entry;
  } catch (error) {
    console.error(`[content] 读取失败，已跳过：${filePath}`, error);
    return null;
  }
}

function resolveStatus(raw: RawFrontmatter, publishedAt: string, now: number): PostStatus {
  if (raw.status) {
    if (raw.status === 'scheduled' && new Date(publishedAt).getTime() <= now) return 'published';
    return raw.status;
  }
  if (raw.draft === true) return 'draft';
  if (new Date(publishedAt).getTime() > now) return 'scheduled';
  return 'published';
}

function buildPostMeta(filePath: string, entry: SourceEntry, now: number): PostMeta {
  const fileName = path.basename(filePath, '.md');
  const fallbackDate = new Date(entry.mtimeMs).toISOString();
  const raw = entry.raw;

  const slug = (raw.slug ?? fileName).trim().replace(/\s+/g, '-').toLowerCase();
  const title = (raw.title ?? titleFromContent(entry.content) ?? fileName).trim();
  const plain = stripMarkdown(entry.content);
  const wordCount = countWords(plain);
  const summary = (raw.summary ?? raw.description ?? excerpt(plain, 120)).trim();
  const publishedAt = toISOString(raw.publishedAt ?? raw.date, fallbackDate);
  const updatedAt = toISOString(raw.updatedAt, publishedAt);

  return {
    slug,
    title,
    summary,
    cover: raw.cover?.trim() || undefined,
    coverAlt: raw.coverAlt?.trim() || undefined,
    categories: raw.categories ?? [],
    tags: raw.tags ?? [],
    series: raw.series ?? undefined,
    seriesOrder: typeof raw.seriesOrder === 'number' ? raw.seriesOrder : undefined,
    status: resolveStatus(raw, publishedAt, now),
    publishedAt,
    updatedAt,
    featured: raw.featured === true,
    pinned: raw.pinned === true,
    lang: raw.lang ?? 'zh',
    wordCount,
    readingMinutes: readingMinutes(wordCount),
    sourcePath: path.relative(process.cwd(), filePath),
  };
}

/** 全部文章（含草稿），按发布时间倒序；同 slug 时后者覆盖并告警 */
export function readAllPosts(now = Date.now()): PostMeta[] {
  const map = new Map<string, PostMeta>();

  for (const name of listMarkdownFiles(POSTS_DIR)) {
    const filePath = path.join(POSTS_DIR, name);
    const entry = readSource(filePath);
    if (!entry) continue;
    const meta = buildPostMeta(filePath, entry, now);
    if (map.has(meta.slug)) {
      console.warn(`[content] slug 重复："${meta.slug}"，以 ${name} 为准`);
    }
    map.set(meta.slug, meta);
  }

  return [...map.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export interface PostSource {
  meta: PostMeta;
  content: string;
  raw: RawFrontmatter;
  absolutePath: string;
}

export function readPostSource(slug: string, now = Date.now()): PostSource | null {
  for (const name of listMarkdownFiles(POSTS_DIR)) {
    const filePath = path.join(POSTS_DIR, name);
    const candidateSlug = name.replace(/\.md$/, '');
    const entry = readSource(filePath);
    if (!entry) continue;
    const meta = buildPostMeta(filePath, entry, now);
    if (meta.slug !== slug && candidateSlug !== slug) continue;
    return { meta, content: entry.content, raw: entry.raw, absolutePath: filePath };
  }
  return null;
}

/* ------------------------------- 独立页面 -------------------------------- */

export function readAllPages(): PageMeta[] {
  const pages: PageMeta[] = [];
  for (const name of listMarkdownFiles(PAGES_DIR)) {
    const filePath = path.join(PAGES_DIR, name);
    const entry = readSource(filePath);
    if (!entry) continue;
    const slug = (entry.raw.slug ?? name.replace(/\.md$/, '')).trim();
    const fallbackDate = new Date(entry.mtimeMs).toISOString();
    pages.push({
      slug,
      title: (entry.raw.title ?? titleFromContent(entry.content) ?? slug).trim(),
      summary: (entry.raw.summary ?? entry.raw.description ?? '').trim(),
      updatedAt: toISOString(entry.raw.updatedAt ?? entry.raw.publishedAt ?? entry.raw.date, fallbackDate),
      sourcePath: path.relative(process.cwd(), filePath),
    });
  }
  return pages;
}

export function readPageSource(slug: string): { meta: PageMeta; content: string } | null {
  for (const name of listMarkdownFiles(PAGES_DIR)) {
    const filePath = path.join(PAGES_DIR, name);
    const entry = readSource(filePath);
    if (!entry) continue;
    const pageSlug = (entry.raw.slug ?? name.replace(/\.md$/, '')).trim();
    if (pageSlug !== slug) continue;
    const fallbackDate = new Date(entry.mtimeMs).toISOString();
    return {
      meta: {
        slug: pageSlug,
        title: (entry.raw.title ?? pageSlug).trim(),
        summary: (entry.raw.summary ?? entry.raw.description ?? '').trim(),
        updatedAt: toISOString(entry.raw.updatedAt ?? entry.raw.publishedAt, fallbackDate),
        sourcePath: path.relative(process.cwd(), filePath),
      },
      content: entry.content,
    };
  }
  return null;
}

/** 调试用：清空读取缓存（内容写入后调用） */
export function invalidateContentCache(filePath?: string): void {
  if (filePath) sourceCache.delete(filePath);
  else sourceCache.clear();
}

export type { PageDetail };
