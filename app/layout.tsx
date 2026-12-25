import type { Metadata, Viewport } from 'next';
import { getSite } from '@/lib/settings';
import './globals.css';

/**
 * 站点文案可能被后台改过（data/settings.json），所以 metadata 是动态生成的。
 * 注意这里**没有**读 cookies/headers，因此依然是可静态化的 —— 只在构建或
 * revalidate 时执行一次，不影响首屏。
 */
export async function generateMetadata(): Promise<Metadata> {
  const site = getSite();

  return {
    metadataBase: new URL(site.url),
    title: {
      default: site.title,
      template: `%s · ${site.name}`,
    },
    description: site.description,
    applicationName: site.title,
    authors: [{ name: site.author.name }],
    creator: site.author.name,
    keywords: ['博客', '技术', '编程', '前端', '后端', '系统设计', site.author.name],
    alternates: {
      canonical: '/',
      types: { 'application/rss+xml': '/rss.xml' },
    },
    openGraph: {
      type: 'website',
      locale: 'zh_CN',
      url: site.url,
      siteName: site.title,
      title: site.title,
      description: site.description,
      // 动态生成的站点卡（构建期静态化，见 app/og/route.tsx）
      images: [{ url: '/og', width: 1200, height: 630, alt: site.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: site.title,
      description: site.description,
      images: [{ url: '/og', width: 1200, height: 630, alt: site.title }],
    },
    // favicon 由 app/icon.svg 自动注入；iOS 主屏图标不认 SVG，得单独指一张 PNG。
    icons: {
      icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf7' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0c0f' },
  ],
};

/**
 * 主题脚本必须内联在 <head> 中同步执行：
 * 等 React  hydrate 再切主题会出现一帧白屏（需求 FR-701 明确禁止闪烁）。
 */
const themeScript = `(function(){try{var s=localStorage.getItem('lumen-theme')||'system';var m=window.matchMedia('(prefers-color-scheme: dark)').matches;var t=(s==='dark'||(s==='system'&&m))?'dark':'light';var r=document.documentElement;r.dataset.theme=t;r.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          跳到正文
        </a>
        {children}
      </body>
    </html>
  );
}
