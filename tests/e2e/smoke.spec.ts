import { expect, test } from '@playwright/test';

/**
 * 读者侧冒烟，10 条：
 * 1. 首页（标题 / 主导航 / 文章卡片）
 * 2. 搜索页（命中「闭包」并高亮）
 * 3. 文章页（右侧目录、代码块行号、标题锚点复制）
 * 4. 评论区（挂载完成，空表单不可提交）
 * 5. 后台守卫（未登录访问 /admin 被送到登录页）
 * 6. 留言板（独立页挂在保留 slug 上，表单可用）
 * 7. 首页订阅（填了邮箱才让提交，蜜罐字段移出焦点顺序）
 * 8. 文章列表越界与非法页码（0 / 2 / 999 / abc / -1 都不炸）
 * 9. 主题持久化（切一次后 reload 仍记得，键为 lumen-theme）
 * 10. 不存在的文章返回 404，而不是 500
 *
 * 覆盖的是"上线后最容易坏、坏了最丢人"的地方；只读不写，跑完不留数据。
 */

test('首页：站点标题、主导航、文章卡片', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/Lumen/);
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  const firstPost = page.locator('main a[href^="/posts/"]').first();
  await expect(firstPost).toBeVisible();
  await expect(firstPost).toHaveAttribute('href', /\/posts\/.+/);
});

test('搜索：命中「闭包」并高亮', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('闭包')}`);

  await expect(page.locator('main')).toContainText('闭包');
  // 高亮用 <mark>
  await expect(page.locator('mark').first()).toBeVisible();
});

test('文章页：目录在、代码块带行号、点锚点能复制链接', async ({ page }) => {
  await page.goto('/posts/closure-from-execution-context');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('闭包');
  await expect(page.getByText('目录', { exact: true })).toBeVisible();

  // 行号：至少一个多行代码块被打了标记
  const multiLineBlocks = page.locator('.code-block[data-lines="multi"]');
  expect(await multiLineBlocks.count()).toBeGreaterThan(0);

  // 点标题锚点 → hash 变化 + 出现「已复制」状态 + 剪贴板里是完整链接
  const anchor = page.locator('a.heading-anchor').first();
  await anchor.hover();
  await anchor.click();

  await expect(page).toHaveURL(/#.+/);
  await expect(anchor).toHaveAttribute('data-copied', 'true');

  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toContain('/posts/closure-from-execution-context#');

  // 反应条：三个按钮在服务端就渲染出来了（计数是挂载后才拉，所以只断按钮本身）
  const reactions = page.getByRole('group', { name: '对这篇文章的反应' });
  await expect(reactions).toBeVisible();
  for (const label of ['有用', '精彩', '有启发']) {
    await expect(reactions.getByRole('button', { name: new RegExp(label) })).toBeVisible();
  }
});

test('文章页：评论区挂载完成，空表单不会让人提交', async ({ page }) => {
  await page.goto('/posts/why-i-build-my-own-blog');

  const comments = page.locator('section[aria-labelledby="comments-heading"]');
  await expect(comments).toBeVisible();
  await expect(comments.getByRole('heading', { level: 2 })).toContainText('评论');

  const nickname = comments.getByPlaceholder('随便起个名字');
  const body = comments.locator('textarea[name="content"]');
  const submit = comments.getByRole('button', { name: '发表评论' });

  // 客户端组件挂载后才会把骨架换成表单/空态，等它出现
  await expect(nickname).toBeVisible();
  await expect(submit).toBeDisabled();

  await nickname.fill('测试读者');
  await body.fill('两个字段都填了才允许提交');
  await expect(submit).toBeEnabled();

  // 刻意不点提交：E2E 跑的是真实数据目录，写一条评论会污染 data/comments.json。
  // 提交链路由 tests/unit/comments.test.ts 与接口冒烟覆盖。
});

test('后台守卫：未登录访问 /admin 被送到登录页', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
  // 登录页有两种形态：本机已初始化过（1 个密码框）与全新实例（首次设置密码，2 个密码框）。
  // 不加 .first() 的话，后者会让 strict mode 直接报「resolved to 2 elements」——
  // 本地有 data/admin.json 永远碰不到，CI 上一上来就撞（2026-12-25 首次上 CI 时抓到）。
  await expect(page.locator('input[type="password"]').first()).toBeVisible();
});

test('留言板：独立页面挂在留言 slug 上，表单可用', async ({ page }) => {
  await page.goto('/guestbook');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('留言板');

  const board = page.locator('section[aria-labelledby="comments-heading"]');
  await expect(board).toBeVisible();
  // 留言板复用评论区组件，只是标题换了词
  await expect(board.getByRole('heading', { level: 2 })).toContainText('留言');

  const submit = board.getByRole('button', { name: '留言' });
  await expect(board.getByPlaceholder('随便起个名字')).toBeVisible();
  await expect(submit).toBeDisabled();

  await board.getByPlaceholder('随便起个名字').fill('测试路人');
  await board.locator('textarea[name="content"]').fill('留言板能用就行');
  await expect(submit).toBeEnabled();

  // 同样不点提交（会写真实 data/comments.json）
});

test('首页订阅：邮箱填了才让提交，蜜罐字段藏起来', async ({ page }) => {
  await page.goto('/');

  const section = page.locator('section[aria-labelledby="subscribe-heading"]');
  await expect(section).toBeVisible();

  const email = section.locator('input[type="email"]');
  const button = section.getByRole('button', { name: '订阅' });
  await expect(email).toBeVisible();
  await expect(button).toBeDisabled();

  await email.fill('reader@example.com');
  await expect(button).toBeEnabled();

  // 蜜罐在视口外，且读屏与键盘都够不到
  const honeypot = section.locator('input[name="website"]');
  expect(await honeypot.evaluate((el) => el.tabIndex)).toBe(-1);

  // 不提交：E2E 跑真实 data/，写一封订阅会留下脏数据
});

test('文章列表：越界与非法页码都不炸（不返回 500）', async ({ page }) => {
  // 站点现在只有 5 篇已发布文章、每页 8 条，所以"第 2 页"是空的。
  // 真正值得测的是边界：手工改 URL 的人不少，越界/乱填不应该变成错误页。
  for (const query of ['?page=0', '?page=2', '?page=999', '?page=abc', '?page=-1']) {
    const response = await page.goto(`/posts${query}`);
    expect(response?.status(), `/posts${query} 的状态码`).toBe(200);
    await expect(page.locator('main')).toBeVisible();
    // 列表标题还在，说明没被错误边界接管
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('主题：切到深色后刷新仍然记得', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');

  // 初始是"跟随系统"（这台机器上没有显式选择）
  const toggle = page.getByRole('button', { name: /切换主题/ }).first();
  await expect(toggle).toBeVisible();
  await toggle.click();

  const afterSwitch = await html.getAttribute('data-theme');
  expect(afterSwitch).toBeTruthy();

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', afterSwitch!);

  // 存的是同一个值：localStorage 键存在且非空
  const stored = await page.evaluate(() => window.localStorage.getItem('lumen-theme'));
  expect(stored).toBeTruthy();

  // 还原，别把下一个用例的初始状态改掉
  await page.evaluate(() => window.localStorage.removeItem('lumen-theme'));
});

test('不存在的文章返回 404，而不是 500', async ({ page }) => {
  const response = await page.goto('/posts/this-slug-does-not-exist');

  expect(response?.status()).toBe(404);
  await expect(page.locator('body')).toBeVisible();
});
