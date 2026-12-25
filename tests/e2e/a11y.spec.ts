import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * 无障碍扫描（M5 收口的一条）。
 *
 * 只拦 `critical` 与 `serious`：`minor`/`moderate` 里有大量"设计师会争论"的条目
 * （对比度差一点点、landmark 命名口味不同），全拦下来只会让人把这条测试删掉。
 *
 * 扫的是**读者能看到的四个典型页面**：首页（卡片密集 + 渐变）、文章页（正文 + 目录 + 代码块）、
 * 留言板（表单 + 列表）、搜索页（结果高亮）。后台不扫 —— 它需要口令，且不是公开入口。
 */
const RULES = { tags: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] };

async function scan(page: Page, path: string) {
  await page.goto(path);
  // 等页面把客户端组件挂上去（评论区/主题切换都在 hydration 之后才稳定）
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page }).withTags(RULES.tags).analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'critical' || violation.impact === 'serious',
  );

  // 报告写清楚：哪个页面、哪条规则、命中几个节点、第一个节点长什么样
  const summary = blocking.map((violation) => {
    const first = violation.nodes[0];
    return [
      `${violation.id}（${violation.impact}）：${violation.help}`,
      `  节点 ${violation.nodes.length} 个，首个：${first?.target.join(' ')}`,
      `  ${first?.failureSummary?.split('\n').join(' ')}`,
    ].join('\n');
  });

  expect(blocking, `\n${path} 有 ${blocking.length} 条 serious/critical 问题：\n${summary.join('\n')}`).toEqual([]);
}

test.describe('无障碍：读者侧四个页面无 serious/critical 问题', () => {
  test('首页', async ({ page }) => {
    await scan(page, '/');
  });

  test('文章页', async ({ page }) => {
    await scan(page, '/posts/closure-from-execution-context');
  });

  test('留言板', async ({ page }) => {
    await scan(page, '/guestbook');
  });

  test('搜索页', async ({ page }) => {
    await scan(page, `/search?q=${encodeURIComponent('闭包')}`);
  });
});
