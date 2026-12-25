import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { HeadingCopy } from '@/components/site/HeadingCopy';
import { ImageLightbox } from '@/components/site/ImageLightbox';
import { ServiceWorkerRegistrar } from '@/components/site/ServiceWorkerRegistrar';
import { websiteJsonLd } from '@/lib/seo';
import { getSite } from '@/lib/settings';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  // 站点配置由服务端读取（可能被后台改过），再作为纯数据传给客户端 Header
  const site = getSite();

  return (
    <>
      <Header config={site} />
      <main id="main">{children}</main>
      <Footer site={site} />
      <HeadingCopy />
      <ImageLightbox />
      <ServiceWorkerRegistrar />
      <script
        type="application/ld+json"
        // 结构固定、内容来自本地配置，不存在注入风险
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd()) }}
      />
    </>
  );
}
