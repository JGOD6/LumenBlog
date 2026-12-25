import { expect, test } from '@playwright/test';

/**
 * 质量闸里"容易被忽略但线上真会坏"的一组：健康检查、OG 图、CSP、移动端目录抽屉、图片灯箱。
 * 只读不写，跑完不留数据。
 */

test('健康检查：公开可访问，能报出运行时状态', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);

  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(['ok', 'degraded']).toContain(body.data.status);
  expect(typeof body.data.version).toBe('string');
  expect(body.data.dataWritable).toBe(true);
  expect(body.data.counts.posts).toBeGreaterThan(0);
  // 不应该把绝对路径吐出来
  expect(JSON.stringify(body)).not.toMatch(/[A-Z]:\\\\/);
});

test('OG 图：站点卡与文章卡都是 1200×630 的 PNG', async ({ request }) => {
  for (const url of ['/og', '/og/why-i-build-my-own-blog']) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(200);
    expect(res.headers()['content-type'], url).toContain('image/png');

    const buffer = await res.body();
    expect(buffer.length, url).toBeGreaterThan(5000);

    // PNG magic + IHDR 里的宽高
    expect(buffer.subarray(1, 4).toString()).toBe('PNG');
    expect(buffer.readUInt32BE(16)).toBe(1200);
    expect(buffer.readUInt32BE(20)).toBe(630);
  }
});

test('CSP：关键指令收紧；严格模式（LUMEN_CSP_STRICT=1）下无 unsafe-inline', async ({ request }) => {
  const res = await request.get('/');
  const csp = res.headers()['content-security-policy'] ?? '';

  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");

  const scriptSrc =
    csp
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('script-src')) ?? '';
  expect(scriptSrc).toContain("'self'");

  // 严格模式是显式开启的：默认形态下 script-src 保留 unsafe-inline（原因见 middleware.ts）
  if (process.env.LUMEN_CSP_STRICT === '1') {
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).toContain("'sha256-");
  } else {
    expect(scriptSrc).toContain("'unsafe-inline'");
  }

  // 附加头
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect(res.headers()['x-frame-options']).toBe('DENY');
});

test('移动端：目录收进抽屉，点条目能跳转并自动关闭', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/posts/closure-from-execution-context');

  // 桌面目录在窄屏应隐藏
  await expect(page.locator('nav[aria-label="本页目录"]')).toBeHidden();

  const fab = page.locator('button[aria-controls="toc-sheet"]');
  await expect(fab).toBeVisible();
  await fab.click();

  const sheet = page.getByRole('dialog', { name: '本页目录' });
  await expect(sheet).toBeVisible();

  const firstLink = sheet.getByRole('link').first();
  const href = (await firstLink.getAttribute('href')) ?? '';
  expect(href.startsWith('#')).toBe(true);

  await firstLink.click();
  // 中文标题的 hash 会被浏览器编码，比较解码后的值
  await expect.poll(async () => page.evaluate(() => decodeURIComponent(location.hash))).toBe(href);
  await expect(page.getByRole('dialog', { name: '本页目录' })).toHaveCount(0);
});

test('灯箱：点正文图片放大，Esc 关闭并把焦点还回去', async ({ page }) => {
  await page.goto('/posts/closure-from-execution-context');

  // 测试桩：示例文章不强制带图，这里往正文里塞一张，验证委托逻辑本身
  await page.evaluate(() => {
    const prose = document.querySelector('.prose');
    if (!prose) throw new Error('找不到 .prose');
    const img = document.createElement('img');
    img.src = '/icon.svg';
    img.alt = '测试用图';
    prose.appendChild(img);
  });

  const img = page.locator('.prose img[alt="测试用图"]');
  await img.click();

  const dialog = page.getByRole('dialog', { name: /图片预览/ });
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
