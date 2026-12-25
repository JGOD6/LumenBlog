import type { MetadataRoute } from 'next';
import {
  getCategories,
  getPages,
  getPublishedPosts,
  getSeriesGroups,
  getTags,
} from '@/features/posts/service';
import { getSite } from '@/lib/settings';
const site = getSite();

export const revalidate = 3600;

export default function sitemap(): MetadataRoute.Sitemap {
  const posts = getPublishedPosts();
  const pages = getPages();
  const tags = getTags();
  const categories = getCategories();
  const series = getSeriesGroups();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${site.url}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${site.url}/posts`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${site.url}/series`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${site.url}/categories`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${site.url}/tags`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${site.url}/archive`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${site.url}/guestbook`, changeFrequency: 'weekly', priority: 0.5 },
  ];

  const postRoutes: MetadataRoute.Sitemap = posts.map((post) => ({
    url: `${site.url}/posts/${post.slug}`,
    lastModified: new Date(post.updatedAt),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const pageRoutes: MetadataRoute.Sitemap = pages.map((page) => ({
    url: `${site.url}/p/${page.slug}`,
    lastModified: new Date(page.updatedAt),
    changeFrequency: 'monthly',
    priority: 0.5,
  }));

  const tagRoutes: MetadataRoute.Sitemap = tags.map((tag) => ({
    url: `${site.url}/tags/${encodeURIComponent(tag.name)}`,
    lastModified: tag.latestAt ? new Date(tag.latestAt) : undefined,
    changeFrequency: 'weekly',
    priority: 0.4,
  }));

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((category) => ({
    url: `${site.url}/categories/${encodeURIComponent(category.name)}`,
    changeFrequency: 'weekly',
    priority: 0.5,
  }));

  const seriesRoutes: MetadataRoute.Sitemap = series.map((group) => ({
    url: `${site.url}/series/${encodeURIComponent(group.id)}`,
    lastModified: group.posts[0] ? new Date(group.posts[0].updatedAt) : undefined,
    changeFrequency: 'weekly',
    priority: 0.6,
  }));

  return [
    ...staticRoutes,
    ...postRoutes,
    ...pageRoutes,
    ...tagRoutes,
    ...categoryRoutes,
    ...seriesRoutes,
  ];
}
