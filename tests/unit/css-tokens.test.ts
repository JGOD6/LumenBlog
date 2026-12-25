import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

/** 只扫源码里的 CSS，跳过依赖与构建产物。 */
function collectCss(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.next' || entry === '.git') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) collectCss(full, out);
    else if (entry.endsWith('.css')) out.push(full);
  }
  return out;
}

const files = collectCss(ROOT);
/** 全量 CSS 源文本：定义既可能来自 globals.css，也可能来自任意模块的局部定义。 */
const allCss = files.map((f) => readFileSync(f, 'utf8')).join('\n');

/** `--foo: bar` 形式（含 @property 与内联风格的定义都不在这里，见下面的白名单）。 */
const defined = new Set<string>();
for (const m of allCss.matchAll(/(--[a-z0-9-]+)\s*:/g)) defined.add(m[1]);

/**
 * 由 JS 在运行时写入元素 inline style 的变量：shiki 双主题、封面渐变、评论头像色相。
 * 它们不该出现在 CSS 的 `:root` 里，所以豁免。
 */
const RUNTIME_VARS = new Set([
  '--shiki-light',
  '--shiki-dark',
  '--hue',
  '--x1',
  '--x2',
  '--y1',
  '--y2',
  '--c1',
  '--c2',
]);

function undefinedRefs(text: string): string[] {
  const missing = new Set<string>();
  for (const m of text.matchAll(/var\((--[a-z0-9-]+)/g)) {
    if (!defined.has(m[1]) && !RUNTIME_VARS.has(m[1])) missing.add(m[1]);
  }
  return [...missing];
}

describe('CSS 自定义属性', () => {
  it('扫到了 CSS 文件，说明遍历没走空', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('每个 var(--x) 都有定义或明确属于运行时注入', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const missing = undefinedRefs(readFileSync(file, 'utf8'));
      if (missing.length > 0) offenders.push(`${relative(ROOT, file)} → ${missing.join(', ')}`);
    }
    // 失败信息直接指到文件，省得再翻
    expect(offenders).toEqual([]);
  });

  it('间距刻度连续到 --sp-5 / --sp-10（历史上漏过这两个，静默退化成 0）', () => {
    const globals = readFileSync(join(ROOT, 'app/globals.css'), 'utf8');
    for (const name of ['--sp-4', '--sp-5', '--sp-6', '--sp-8', '--sp-10', '--sp-12']) {
      expect(globals).toContain(`${name}:`);
    }
  });
});
