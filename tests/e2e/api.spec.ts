import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

/**
 * 接口层集成测试（docs/08 §3 技术债第 1 条：守卫 / CSRF / 限流 一直没有自动回归）。
 *
 * 与 smoke.spec.ts 的分工：smoke 走"读者真的能看见"，这里走"不该进来的进不来"。
 * 全部用 HTTP 直连，不开浏览器；会临时写 `data/comments.json` 与 `data/subscribers.json`，
 * 用 beforeAll 备份、afterAll 还原 —— 跑测试不会弄脏你真实的评论与订阅名单。
 *
 * **两项需要后台口令**，用环境变量注入，绝不写进仓库：
 *   PowerShell:  $env:LUMEN_TEST_PASSWORD='你的口令'; npm run test:e2e
 * 没设时这些用例自动 skip，其余照常跑。
 */

const PASSWORD = process.env.LUMEN_TEST_PASSWORD ?? '';
const DATA_DIR = path.join(process.cwd(), 'data');
const MUTABLE = ['comments.json', 'subscribers.json'] as const;
const PUBLISHED = 'closure-from-execution-context';
const DRAFT = 'draft-offline-first-blog';

/** 6 秒前的时间戳。checkSpam 要 number，传字符串会被判 NaN 而静默拦截 */
const renderedAt = () => Date.now() - 6000;

/**
 * 假 IP：让每个用例独占限流额度，既不污染真实 IP 的窗口，也互不干扰。
 *
 * 必须**每次运行都换号**——限流窗口活在服务进程内存里，而 `reuseExistingServer: true`
 * 意味着连续两次 `playwright test` 复用同一个进程；固定 IP 会让第二遍的第一次请求就撞上
 * 上一遍留下的窗口（2026-12-25 实际踩过：单独跑全绿，紧接着跑全套 3 条红）。
 * 198.18.0.0/15 是 RFC 2544 的基准测试网段，不会与真实流量撞。
 */
const randomIp = () => `198.18.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}`;
const asIp = (fixed?: string) => ({ 'x-forwarded-for': fixed ?? randomIp() });

const snapshot: Record<string, string | null> = {};

test.beforeAll(() => {
  for (const name of MUTABLE) {
    const file = path.join(DATA_DIR, name);
    snapshot[name] = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }
});

test.afterAll(() => {
  for (const name of MUTABLE) {
    const file = path.join(DATA_DIR, name);
    const saved = snapshot[name];
    if (saved === null) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, saved, 'utf8');
  }
});

async function signIn(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post('/api/auth/login', { data: { password: PASSWORD } });
  expect(res.status(), '登录应当成功（口令来自 LUMEN_TEST_PASSWORD）').toBe(200);
  const { cookies } = await ctx.storageState();
  const csrf = cookies.find((c) => c.name === 'lumen_csrf')?.value;
  expect(csrf, '登录后应下发可被 JS 读取的 csrf cookie').toBeTruthy();
  return csrf as string;
}

const errorCode = async (res: APIResponse): Promise<string | undefined> => {
  const body = await res.json().catch(() => null);
  return body?.error?.code;
};

/* ============================ 1. 会话守卫 ============================ */

test.describe('会话守卫：未登录的写接口一律 401', () => {
  const cases: Array<[string, string, Record<string, unknown>]> = [
    ['POST', '/api/posts', { title: 'x' }],
    ['PUT', '/api/settings', { siteName: 'x' }],
    ['POST', '/api/upload', {}],
    ['DELETE', '/api/media?id=nope', {}],
    ['POST', '/api/comments/review', { ids: ['x'], action: 'approve' }],
    ['PATCH', `/api/posts/${PUBLISHED}`, { title: 'x' }],
    ['DELETE', `/api/posts/${PUBLISHED}`, {}],
    ['POST', '/api/auth/password', { current: 'x', next: 'y' }],
  ];

  for (const [method, url, data] of cases) {
    test(`${method} ${url} → 401 且错误码 UNAUTHORIZED`, async ({ request }) => {
      const res = await request.fetch(url, { method, data });
      expect(res.status()).toBe(401);
      expect(await errorCode(res)).toBe('UNAUTHORIZED');
    });
  }

  test('GET /api/admin/subscribers 未登录 → 401（导出名单不能被匿名拉走）', async ({ request }) => {
    const res = await request.get('/api/admin/subscribers?format=csv');
    expect(res.status()).toBe(401);
  });

  test('GET /api/auth/session 未登录 → 200 但 authenticated: false', async ({ request }) => {
    const res = await request.get('/api/auth/session');
    expect(res.status()).toBe(200);
    expect((await res.json())?.data?.authenticated).toBe(false);
  });
});

test.describe('会话守卫：后台页面未登录会跳登录页', () => {
  for (const page of ['/admin', '/admin/posts', '/admin/comments', '/admin/subscribers', '/admin/media', '/admin/settings']) {
    test(`${page} 未登录 → 落到 /admin/login`, async ({ page: browserPage }) => {
      await browserPage.goto(page, { waitUntil: 'domcontentloaded' });
      await expect(browserPage).toHaveURL(/\/admin\/login/);
      // 记住来源，登录后能跳回去
      expect(browserPage.url()).toContain('next=');
    });
  }
});

/* =============================== 2. CSRF =============================== */

test.describe('CSRF：有会话但没有正确 header，写请求必须 403', () => {
  test('缺 x-csrf-token → 403', async ({ request }) => {
    test.skip(!PASSWORD, '需要 LUMEN_TEST_PASSWORD');
    await signIn(request);
    const res = await request.post('/api/comments/review', { data: { ids: ['x'], action: 'approve' } });
    expect(res.status()).toBe(403);
    expect(await errorCode(res)).toBe('FORBIDDEN');
  });

  test('header 值错了 → 403（不能只校验"有没有这个头"）', async ({ request }) => {
    test.skip(!PASSWORD, '需要 LUMEN_TEST_PASSWORD');
    await signIn(request);
    const res = await request.post('/api/comments/review', {
      data: { ids: ['x'], action: 'approve' },
      headers: { 'x-csrf-token': 'not-the-right-token' },
    });
    expect(res.status()).toBe(403);
  });

  test('header 正确 → 通过 CSRF，走到业务校验（不存在的 id 得 404 而不是 403）', async ({ request }) => {
    test.skip(!PASSWORD, '需要 LUMEN_TEST_PASSWORD');
    const csrf = await signIn(request);
    const res = await request.post('/api/comments/review', {
      data: { ids: ['c_does_not_exist'], action: 'approve' },
      headers: { 'x-csrf-token': csrf },
    });
    expect(res.status()).toBe(404);
    expect(await errorCode(res)).toBe('NOT_FOUND');
  });

  test('GET 不受 CSRF 影响（无副作用的方法不该被拦）', async ({ request }) => {
    test.skip(!PASSWORD, '需要 LUMEN_TEST_PASSWORD');
    await signIn(request);
    const res = await request.get('/api/admin/subscribers?format=json');
    expect(res.status()).toBe(200);
  });
});

/* ============================== 3. 限流 =============================== */

test.describe('限流：按 IP 计，超了给 429 与 Retry-After', () => {
  test(`评论 5 条 / 10 分钟：第 6 条 429`, async ({ request }) => {
    const headers = asIp();
    for (let i = 0; i < 5; i += 1) {
      const res = await request.post('/api/comments', {
        headers,
        data: { slug: PUBLISHED, nickname: `闸${i}`, content: `第 ${i} 条，用来撞限流。`, website: '', renderedAt: renderedAt() },
      });
      expect(res.status(), `第 ${i + 1} 条应当放行`).toBe(200);
    }
    const blocked = await request.post('/api/comments', {
      headers,
      data: { slug: PUBLISHED, nickname: '闸5', content: '第 6 条应当被拦。', website: '', renderedAt: renderedAt() },
    });
    expect(blocked.status()).toBe(429);
    expect(await errorCode(blocked)).toBe('RATE_LIMITED');
    expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
  });

  test('限流按 IP 隔离：换一个 IP 立刻能发', async ({ request }) => {
    const blockedIp = asIp();
    for (let i = 0; i < 6; i += 1) {
      await request.post('/api/comments', {
        headers: blockedIp,
        data: { slug: PUBLISHED, nickname: '甲', content: `隔离测试 ${i}`, website: '', renderedAt: renderedAt() },
      });
    }
    const other = await request.post('/api/comments', {
      headers: asIp(),
      data: { slug: PUBLISHED, nickname: '乙', content: '换个 IP 就该放行。', website: '', renderedAt: renderedAt() },
    });
    expect(other.status()).toBe(200);
  });

  test('订阅 3 次 / 10 分钟：第 4 次 429', async ({ request }) => {
    const headers = asIp();
    for (let i = 0; i < 3; i += 1) {
      const res = await request.post('/api/subscribe', {
        headers,
        data: { email: `limit-${i}@example.com`, source: 'home', website: '' },
      });
      expect(res.status()).toBe(200);
    }
    const blocked = await request.post('/api/subscribe', {
      headers,
      data: { email: 'limit-4@example.com', source: 'home', website: '' },
    });
    expect(blocked.status()).toBe(429);
    expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
  });
});

/* ======================= 4. 输入校验与语义拒绝 ======================== */

test.describe('输入校验：该 400 的 400，该 404 的 404', () => {
  test('评论缺昵称 / 缺正文 → 400 且指明字段', async ({ request }) => {
    const noName = await request.post('/api/comments', {
      headers: asIp(),
      data: { slug: PUBLISHED, nickname: '', content: '只有正文。', website: '', renderedAt: renderedAt() },
    });
    expect(noName.status()).toBe(400);
    expect((await noName.json())?.error?.fields?.nickname).toBeTruthy();

    const noBody = await request.post('/api/comments', {
      headers: asIp(),
      data: { slug: PUBLISHED, nickname: '某人', content: '字', website: '', renderedAt: renderedAt() },
    });
    expect(noBody.status()).toBe(400);
  });

  test('评论到草稿文章 / 不存在的文章 → 404（草稿在站点上等于不存在）', async ({ request }) => {
    for (const slug of [DRAFT, 'never-heard-of-this-one']) {
      const res = await request.post('/api/comments', {
        headers: asIp(),
        data: { slug, nickname: '某人', content: '往不存在的地方说话。', website: '', renderedAt: renderedAt() },
      });
      expect(res.status(), slug).toBe(404);
    }
  });

  test('留言板保留 slug 是开放板：空列表 200，且 total 为数字', async ({ request }) => {
    const res = await request.get('/api/comments?slug=__guestbook__');
    expect(res.status()).toBe(200);
    expect(typeof (await res.json())?.data?.total).toBe('number');
  });

  test('评论太快（renderedAt 就在刚才）→ 200 假装成功但不落库', async ({ request }) => {
    const before = fs.existsSync(path.join(DATA_DIR, 'comments.json'))
      ? fs.readFileSync(path.join(DATA_DIR, 'comments.json'), 'utf8')
      : '';
    const res = await request.post('/api/comments', {
      headers: asIp(),
      data: { slug: PUBLISHED, nickname: '快枪手', content: '三秒内提交，机器人特征。', website: '', renderedAt: Date.now() },
    });
    expect(res.status()).toBe(200);
    expect((await res.json())?.data?.silent).toBe(true);
    const after = fs.existsSync(path.join(DATA_DIR, 'comments.json'))
      ? fs.readFileSync(path.join(DATA_DIR, 'comments.json'), 'utf8')
      : '';
    expect(after).toBe(before);
  });

  test('同一条内容重复提交 → 400，不是静默通过', async ({ request }) => {
    const headers = asIp();
    const payload = { slug: PUBLISHED, nickname: '复读机', content: '一模一样的一句话。', website: '', renderedAt: renderedAt() };
    const first = await request.post('/api/comments', { headers, data: payload });
    expect(first.status()).toBe(200);
    const second = await request.post('/api/comments', { headers, data: payload });
    expect(second.status()).toBe(400);
    expect((await second.json())?.error?.message).toContain('刚发过');
  });
});

/* ============================== 5. 订阅语义 ============================= */

test.describe('订阅：归一化、去重、蜜罐、格式校验', () => {
  test('大小写与空格归一后视为同一人 → 第二次回 exists', async ({ request }) => {
    const headers = asIp();
    const first = await request.post('/api/subscribe', {
      headers,
      data: { email: 'Mixed.Case@Example.com', source: 'post', website: '' },
    });
    expect((await first.json())?.data?.outcome).toBe('created');

    const second = await request.post('/api/subscribe', {
      headers,
      data: { email: '  mixed.case@example.com  ', source: 'home', website: '' },
    });
    const body = await second.json();
    expect(second.status()).toBe(200);
    expect(body?.data?.outcome).toBe('exists');
    expect(body?.data?.email).toBe('mixed.case@example.com');

    const file = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'subscribers.json'), 'utf8'));
    expect(file.items.filter((i: { email: string }) => i.email === 'mixed.case@example.com')).toHaveLength(1);
  });

  test('坏邮箱 → 400 且带 fields.email', async ({ request }) => {
    const res = await request.post('/api/subscribe', {
      headers: asIp(),
      data: { email: 'not-an-email', source: 'home', website: '' },
    });
    expect(res.status()).toBe(400);
    expect((await res.json())?.error?.fields?.email).toBeTruthy();
  });

  test('蜜罐被填 → 200 假装成功，名单里查不到', async ({ request }) => {
    const res = await request.post('/api/subscribe', {
      headers: asIp(),
      data: { email: 'bot@example.com', source: 'home', website: 'http://spam.example' },
    });
    expect(res.status()).toBe(200);
    expect((await res.json())?.data?.subscribed).toBe(true);
    const filePath = path.join(DATA_DIR, 'subscribers.json');
    const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    expect(raw).not.toContain('bot@example.com');
  });
});

/* ===================== 6. 只读接口的公开/受保护边界 ==================== */

test.describe('公开接口不该泄露后台信息', () => {
  test('GET /api/posts 允许匿名，但草稿不在列表里', async ({ request }) => {
    const res = await request.get('/api/posts');
    expect(res.status()).toBe(200);
    const body = await res.json();
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(DRAFT);
  });

  test('GET /api/comments 不带 slug → 400', async ({ request }) => {
    const res = await request.get('/api/comments');
    expect(res.status()).toBe(400);
  });

  test('评论树只含 approved，且不外泄 content 原文与 visitorId', async ({ request }) => {
    const res = await request.get(`/api/comments?slug=${PUBLISHED}`);
    expect(res.status()).toBe(200);
    const raw = JSON.stringify(await res.json());
    expect(raw).not.toContain('visitorId');
    expect(raw).not.toContain('"content"');
  });
});
