/**
 * 文章领域服务：把仓库的原始数据变成页面需要的东西
 * （筛选、排序、分类聚合、相关推荐、渲染结果缓存）。
 *
 * 所有页面只允许通过本文件拿文章数据，不允许直接读 content/ 目录。
 */
import fs from 'node:fs';
import { renderMarkdown, PIPELINE_VERSION, type RenderedMarkdown } from '@/lib/markdown';
import { getPostPv, readStats } from '@/lib/stats';
import { stripMarkdown } from '@/lib/text';
import {
  readAllPages,
  readAllPosts,
  readPageSource,
  readPostSource,
} from './repository';
import type {
  AdjacentPosts,
  PageDetail,
  PostDetail,
  PostMeta,
  SeriesGroup,
  TaxonomyItem,
} from './types';

/** 渲染结果缓存：key 含文件 mtime 与管线版本，改文件或改管线都会自动失效 */
const renderCache = new Map<string, { mtimeMs: number; rendered: RenderedMarkdown }>();

function countBy(items: string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) map.set(item, (map.get(item) ?? 0) + 1);
  return map;
}

/* --------------------------------- 列表 ---------------------------------- */

/** 置顶优先，其次按发布时间倒序 */
function sortForList(posts: PostMeta[]): PostMeta[] {
  return [...posts].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}

/**
 * 公开文章（published），已置顶优先。
 * 不做请求级 memo：读文件本身已按 mtime 缓存，排序几十条的代价可以忽略，
 * 而不依赖 React 的缓存上下文（在 generateStaticParams 等渲染流程外也能安全调用）。
 */
export function getPublishedPosts(): PostMeta[] {
  return sortForList(readAllPosts().filter((post) => post.status === 'published'));
}

export function getFeaturedPosts(limit = 3): PostMeta[] {
  const published = getPublishedPosts();
  const featured = published.filter((post) => post.featured);
  const pool = featured.length > 0 ? featured : published.slice(0, limit);
  return pool.slice(0, limit);
}

export function getPostsByTag(tag: string): PostMeta[] {
  return getPublishedPosts().filter((post) => post.tags.includes(tag));
}

export function getPostsByCategory(category: string): PostMeta[] {
  return getPublishedPosts().filter((post) => post.categories.includes(category));
}

export interface ListQuery {
  page?: number;
  pageSize?: number;
  tag?: string;
  category?: string;
  sort?: 'newest' | 'popular';
}

export interface ListResult {
  items: PostMeta[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function getPostList(query: ListQuery = {}): ListResult {
  const pageSize = Math.min(Math.max(query.pageSize ?? 8, 1), 50);
  let posts = getPublishedPosts();

  if (query.tag) posts = posts.filter((post) => post.tags.includes(query.tag as string));
  if (query.category) posts = posts.filter((post) => post.categories.includes(query.category as string));

  if (query.sort === 'popular') {
    // 按真实浏览量排序；还没人看过的文章（PV 为 0）退化成按篇幅，至少不是随机顺序
    const stats = readStats();
    posts = [...posts].sort(
      (a, b) => getPostPv(stats, b.slug) - getPostPv(stats, a.slug) || b.wordCount - a.wordCount,
    );
  }

  const total = posts.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(query.page ?? 1, 1), totalPages);
  const start = (page - 1) * pageSize;

  return {
    items: posts.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

/* --------------------------------- 详情 ---------------------------------- */

/**
 * 取文章详情。默认只返回已发布文章 —— 草稿在公开路由上等同于不存在（需求 FR-102）。
 */
export async function getPostBySlug(slug: string, options: { includeDrafts?: boolean } = {}): Promise<PostDetail | null> {
  const source = readPostSource(slug);
  if (!source) return null;
  if (!options.includeDrafts && source.meta.status !== 'published') return null;

  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(source.absolutePath).mtimeMs;
  } catch {
    mtimeMs = 0;
  }

  const cacheKey = `${source.absolutePath}:${PIPELINE_VERSION}`;
  const cached = renderCache.get(cacheKey);
  let rendered: RenderedMarkdown;

  if (cached && cached.mtimeMs === mtimeMs) {
    rendered = cached.rendered;
  } else {
    rendered = await renderMarkdown(source.content);
    renderCache.set(cacheKey, { mtimeMs, rendered });
  }

  return {
    ...source.meta,
    content: source.content,
    html: rendered.html,
    toc: rendered.toc,
  };
}

/** 上/下篇：按时间线，上一篇更早，下一篇更新 */
export function getAdjacentPosts(slug: string): AdjacentPosts {
  const posts = getPublishedPosts();
  const index = posts.findIndex((post) => post.slug === slug);
  if (index === -1) return { prev: null, next: null };
  return {
    prev: posts[index + 1] ?? null,
    next: posts[index - 1] ?? null,
  };
}

/** 相关文章：标签/分类的 Jaccard 相似度，同分时优先更新的文章 */
export function getRelatedPosts(slug: string, limit = 3): PostMeta[] {
  const posts = getPublishedPosts();
  const current = posts.find((post) => post.slug === slug);
  if (!current) return [];

  const currentKeys = new Set([...current.tags, ...current.categories]);

  return posts
    .filter((post) => post.slug !== slug)
    .map((post) => {
      const keys = new Set([...post.tags, ...post.categories]);
      const intersection = [...keys].filter((key) => currentKeys.has(key)).length;
      const union = new Set([...currentKeys, ...keys]).size || 1;
      return { post, score: intersection / union };
    })
    .sort((a, b) => b.score - a.score || b.post.publishedAt.localeCompare(a.post.publishedAt))
    .slice(0, limit)
    .map((item) => item.post);
}

/* -------------------------------- 分类聚合 -------------------------------- */

export function getTags(): TaxonomyItem[] {
  const posts = getPublishedPosts();
  const counter = countBy(posts.flatMap((post) => post.tags));
  const latest = new Map<string, string>();
  for (const post of posts) {
    for (const tag of post.tags) {
      const known = latest.get(tag);
      if (!known || post.publishedAt > known) latest.set(tag, post.publishedAt);
    }
  }
  return [...counter.entries()]
    .map(([name, count]) => ({ name, count, latestAt: latest.get(name) ?? '' }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function getCategories(): TaxonomyItem[] {
  const posts = getPublishedPosts();
  const counter = countBy(posts.flatMap((post) => post.categories));
  return [...counter.entries()]
    .map(([name, count]) => ({ name, count, latestAt: '' }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function getSeriesGroups(): SeriesGroup[] {
  const posts = getPublishedPosts();
  const groups = new Map<string, PostMeta[]>();
  for (const post of posts) {
    if (!post.series) continue;
    const list = groups.get(post.series) ?? [];
    list.push(post);
    groups.set(post.series, list);
  }
  return [...groups.entries()]
    .map(([id, list]) => ({
      id,
      title: id,
      posts: list.sort(
        (a, b) => (a.seriesOrder ?? 999) - (b.seriesOrder ?? 999) || a.publishedAt.localeCompare(b.publishedAt),
      ),
    }))
    .sort((a, b) => b.posts.length - a.posts.length);
}

export function getArchive(): Array<{ year: string; posts: PostMeta[] }> {
  const posts = getPublishedPosts();
  const map = new Map<string, PostMeta[]>();
  for (const post of posts) {
    const year = post.publishedAt.slice(0, 4);
    const list = map.get(year) ?? [];
    list.push(post);
    map.set(year, list);
  }
  return [...map.entries()]
    .map(([year, list]) => ({ year, posts: list }))
    .sort((a, b) => Number(b.year) - Number(a.year));
}

/* -------------------------------- 搜索索引 -------------------------------- */

export interface SearchDoc {
  slug: string;
  title: string;
  summary: string;
  categories: string[];
  tags: string[];
  publishedAt: string;
  readingMinutes: number;
  /** 去语法后的正文纯文本，客户端用来做 bigram 匹配 */
  body: string;
}

/**
 * 搜索索引：构建期生成一次，作为静态 JSON 下发。
 * 正文截断到 1600 字 —— 足够覆盖关键词，又不会把整站内容塞进首屏。
 */
export function getSearchIndex(): SearchDoc[] {
  return getPublishedPosts().map((post) => {
    const source = readPostSource(post.slug);
    const body = source ? stripMarkdown(source.content).replace(/\s+/g, ' ').slice(0, 1600) : '';
    return {
      slug: post.slug,
      title: post.title,
      summary: post.summary,
      categories: post.categories,
      tags: post.tags,
      publishedAt: post.publishedAt,
      readingMinutes: post.readingMinutes,
      body,
    };
  });
}

/* -------------------------------- 独立页面 -------------------------------- */

export async function getPage(slug: string): Promise<PageDetail | null> {
  const source = readPageSource(slug);
  if (!source) return null;
  const rendered = await renderMarkdown(source.content);
  return { ...source.meta, html: rendered.html, toc: rendered.toc };
}

export function getPages() {
  return readAllPages();
}

/* --------------------------------- 站点统计 ------------------------------- */

export interface SiteStats {
  posts: number;
  words: number;
  tags: number;
  categories: number;
}

export function getSiteStats(): SiteStats {
  const posts = getPublishedPosts();
  return {
    posts: posts.length,
    words: posts.reduce((sum, post) => sum + post.wordCount, 0),
    tags: getTags().length,
    categories: getCategories().length,
  };
}
