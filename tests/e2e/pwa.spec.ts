import { expect, test } from '@playwright/test';

/**
 * PWA（FR-703）的端到端验证。
 *
 * 只验"服务真的把这些东西发出去了"：manifest 可解析、SW 脚本可取且不被强缓存、
 * 离线页能独立打开、HTML 里挂了 manifest 与 apple-touch-icon。
 * 真正的"断网打开文章"要真机 + DevTools 的 Offline 复现，这里不假装覆盖。
 */

test('manifest 可访问、是合法 JSON、字段对得上页面标题', async ({ request, page }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('manifest');

  const manifest = await res.json();
  expect(manifest.start_url).toBe('/?source=pwa');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

  // manifest 里的名字必须和页面上的站点名一致（后台改站点名后不该出现两个名字）
  await page.goto('/');
  const title = (await page.title()).split('·')[0].trim();
  expect(manifest.name).toContain(title);
});

test('首页 HTML 挂上了 manifest 与 apple-touch-icon', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest/);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png',
  );
});

test('sw.js 可取，且被声明为不可强缓存', async ({ request }) => {
  const res = await request.get('/sw.js');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain("const VERSION = 'v1'");
  // 缓存住旧 sw.js = 改 VERSION 也不生效，必须 must-revalidate
  expect(res.headers()['cache-control']).toContain('must-revalidate');
});

test('离线页能独立打开，且写明断网时能做什么', async ({ page }) => {
  const res = await page.goto('/offline');
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('现在没有网络');
  await expect(page.getByRole('link', { name: '回首页' })).toBeVisible();
  // 离线页不该被收录
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('图标都是 200 且 content-type 为 png', async ({ request }) => {
  for (const icon of ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png']) {
    const res = await request.get(`/icons/${icon}`);
    expect(res.status(), icon).toBe(200);
    expect(res.headers()['content-type'], icon).toContain('image/png');
  }
});
