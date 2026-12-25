import type { TocItem } from '@/lib/markdown';

export type PostStatus = 'draft' | 'scheduled' | 'published' | 'archived';

/** 列表页需要的最小信息（不含正文与 HTML，避免把整站内容塞进内存/响应） */
export interface PostMeta {
  slug: string;
  title: string;
  summary: string;
  cover?: string;
  coverAlt?: string;
  categories: string[];
  tags: string[];
  series?: string;
  seriesOrder?: number;
  status: PostStatus;
  publishedAt: string;
  updatedAt: string;
  featured: boolean;
  pinned: boolean;
  lang: 'zh' | 'en';
  wordCount: number;
  readingMinutes: number;
  /** 源文件相对路径，仅用于内部缓存与调试 */
  sourcePath: string;
}

/** 详情页：在 meta 基础上增加渲染结果 */
export interface PostDetail extends PostMeta {
  content: string;
  html: string;
  toc: TocItem[];
}

export interface TaxonomyItem {
  name: string;
  count: number;
  latestAt: string;
}

export interface SeriesGroup {
  id: string;
  title: string;
  posts: PostMeta[];
}

export interface PageMeta {
  slug: string;
  title: string;
  summary: string;
  updatedAt: string;
  sourcePath: string;
}

export interface PageDetail extends PageMeta {
  html: string;
  toc: TocItem[];
}

export interface AdjacentPosts {
  prev: PostMeta | null;
  next: PostMeta | null;
}
