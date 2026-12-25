/**
 * GET /og —— 站点默认 OG 图（首页、列表页、独立页、404 都用它）
 *
 * 构建期静态化：线上是一次读取，不占运行时。换站点名/标语后需要重新 build
 * （与 `NEXT_PUBLIC_SITE_URL` 同一个约束，见 docs/09 §3）。
 */
import { getSite } from '@/lib/settings';
import { ogResponse } from '@/lib/og';

export const dynamic = 'force-static';

export async function GET() {
  const site = getSite();
  const host = (() => {
    try {
      return new URL(site.url).host;
    } catch {
      return 'localhost';
    }
  })();

  return ogResponse({
    title: site.title,
    eyebrow: 'FIELD NOTES',
    footer: `${site.author.name} · ${host}`,
    siteName: site.name,
    mark: host,
  });
}
