import type { Metadata } from 'next';
import { getSite } from '@/lib/settings';
import type { PostMeta } from '@/features/posts/types';

interface MetadataInput {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  /** 社交卡片图（1.91:1）。缺省用 `/og`，文章页传 `/og/<slug>`，见 app/og/ 下的两个 route */
  ogImagePath?: string;
  type?: 'website' | 'article';
  publishedAt?: string;
  updatedAt?: string;
  noindex?: boolean;
  /**
   * 首页的标题本身已经包含站点名（「Lumen · 流明 — 把想清楚的事写下来」），
   * 再套根布局的 `%s · Lumen` 模板会变成「… · Lumen · Lumen」。
   * 这种自带站点名的标题必须走 absolute，绕开模板。
   */
  absoluteTitle?: boolean;
}

/** 全站唯一的 metadata 生成出口，保证每页都有 canonical / og / twitter 卡片 */
export function buildMetadata({
  title,
  description,
  path = '/',
  image,
  ogImagePath,
  type = 'website',
  publishedAt,
  updatedAt,
  noindex,
  absoluteTitle,
}: MetadataInput = {}): Metadata {
  // 站点文案可能被后台改过，所以每次读一次配置（内部按 mtime 缓存）
  const site = getSite();
  const desc = description ?? site.description;
  const url = new URL(path, site.url).toString();
  // 社交卡片永远用动态生成的那张（尺寸统一、有站名），封面图留给页面内的视觉和 JSON-LD
  const ogImage = new URL(ogImagePath ?? '/og', site.url).toString();
  const ogAlt = title ?? site.title;

  return {
    title: absoluteTitle && title ? { absolute: title } : title,
    description: desc,
    alternates: { canonical: url, types: { 'application/rss+xml': '/rss.xml' } },
    robots: noindex ? { index: false, follow: false } : undefined,
    openGraph: {
      type,
      url,
      title: ogAlt,
      description: desc,
      siteName: site.title,
      locale: 'zh_CN',
      images: [{ url: ogImage, width: 1200, height: 630, alt: ogAlt }],
      publishedTime: publishedAt,
      modifiedTime: updatedAt,
    },
    twitter: {
      card: 'summary_large_image',
      title: ogAlt,
      description: desc,
      images: [{ url: ogImage, width: 1200, height: 630, alt: ogAlt }],
    },
  };
}

export function postMetadata(post: PostMeta): Metadata {
  return buildMetadata({
    title: post.title,
    description: post.summary,
    path: `/posts/${post.slug}`,
    ogImagePath: `/og/${post.slug}`,
    image: post.cover,
    type: 'article',
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
  });
}

/* -------------------------------- JSON-LD -------------------------------- */

export function websiteJsonLd() {
  const site = getSite();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: site.title,
    description: site.description,
    url: site.url,
    inLanguage: 'zh-CN',
    potentialAction: {
      '@type': 'SearchAction',
      target: `${site.url}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function articleJsonLd(post: PostMeta) {
  const site = getSite();
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.summary,
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    author: { '@type': 'Person', name: site.author.name },
    publisher: { '@type': 'Organization', name: site.title },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${site.url}/posts/${post.slug}` },
    image: [
      post.cover
        ? new URL(post.cover, site.url).toString()
        : new URL(`/og/${post.slug}`, site.url).toString(),
    ],
    keywords: post.tags.join(','),
    articleSection: post.categories.join(','),
    wordCount: post.wordCount,
    inLanguage: 'zh-CN',
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  const site = getSite();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: new URL(item.path, site.url).toString(),
    })),
  };
}
