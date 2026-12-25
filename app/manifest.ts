import type { MetadataRoute } from 'next';
import { getSite } from '@/lib/settings';

/**
 * PWA manifest（FR-703）。
 *
 * 为什么用 `app/manifest.ts` 而不是 `public/manifest.webmanifest`：
 * 站点名/描述是后台可改的（`data/settings.json`），写死的 JSON 文件会和页面上的
 * 标题不一致 —— 安装到主屏后会显示一个"旧名字"。这里复用 `getSite()`，一处改、处处同步。
 *
 * `force-dynamic`：manifest 只在安装/更新时被请求几次，动态读本地文件的成本可以忽略；
 * 换来的是"后台改完站点名，下次安装立刻是新名字"，不用重启或重建。
 */
export const dynamic = 'force-dynamic';

export default function manifest(): MetadataRoute.Manifest {
  const site = getSite();

  return {
    id: '/',
    name: site.title,
    short_name: site.name,
    description: site.description,
    lang: 'zh-CN',
    dir: 'ltr',
    // `?source=pwa`：将来做统计时能区分"从主屏图标进来"和"从浏览器进来"。
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui', 'browser'],
    background_color: '#fbfaf7',
    theme_color: '#4f46e5',
    categories: ['blog', 'technology', 'news'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // maskable 单独一张：主体缩到中心安全区，被圆形/水滴遮罩裁到时不会切掉内容。
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: '搜索文章', short_name: '搜索', url: '/search' },
      { name: '留言板', short_name: '留言', url: '/guestbook' },
      { name: '写新文章', short_name: '写作', url: '/admin/posts/new' },
    ],
    prefer_related_applications: false,
  };
}
