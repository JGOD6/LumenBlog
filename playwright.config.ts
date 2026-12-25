import { defineConfig } from '@playwright/test';

const PORT = 3055;
const baseURL = `http://localhost:${PORT}`;

/**
 * E2E 分两类：
 * - `smoke.spec.ts` / `a11y.spec.ts`：读者侧只读路径，不碰写操作，任何环境都能跑；
 * - `api.spec.ts`：接口层集成测试（守卫 / CSRF / 限流 / 输入校验）。其中 CSRF 那 4 条
 *   需要后台口令，用 `LUMEN_TEST_PASSWORD` 环境变量注入，没设就自动 skip ——
 *   口令绝不进仓库，所以默认 `npm run test:e2e` 永远是绿的。
 *
 * 用本机已装的 Chrome（channel: 'chrome'），避免下载 playwright 自带浏览器。
 * **CI 里没有 Chrome**，所以检测到 `CI` 环境变量时退回 Playwright 自带的 Chromium
 * （workflow 里跑 `npx playwright install --with-deps chromium`）。
 * 前置：先 `npm run build`（webServer 跑的是 next start）。
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: { timeout: 6_000 },
  fullyParallel: false,
  workers: 1,
  // CI 上偶发一次抖动就红，给 1 次重试；本地保持 0，别掩盖真问题。
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    baseURL,
    channel: process.env.CI ? undefined : 'chrome',
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    video: 'off',
  },
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: true,
    timeout: 90_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
