import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/**
 * PWA（FR-703）的单测。
 *
 * 这一层能测的不是"装到手机上好不好用"（那只能真机看），而是**一旦写错就会静默失效**的契约：
 *   - manifest 里少一张 maskable 图 → Android 装出来图标被裁一半
 *   - SW 里把 `/api/` 或 `RSC` 请求也缓存 → 后台/导航拿到脏响应，现象离原因极远
 *   - 图标尺寸标错 → 浏览器拒绝安装，控制台一句话都不报
 * 所以这几条断言都是"改坏了肉眼看不出来"的地方。
 */

/** 从 PNG 的 IHDR 里读真实宽高，防止"文件名写着 512、实际是 192"。 */
function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(join(ROOT, file));
  expect(buf.subarray(1, 4).toString('ascii'), `${file} 不是 PNG`).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('Web App Manifest', () => {
  const m = manifest();

  it('名字与描述来自站点配置，不是写死的字符串', () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.description).toBeTruthy();
    // 安装到主屏后显示的是 short_name，太长会被系统截断
    expect((m.short_name as string).length).toBeLessThanOrEqual(12);
  });

  it('start_url 在 scope 内、display 为 standalone（否则装上还是浏览器壳）', () => {
    expect(m.start_url).toBe('/?source=pwa');
    expect(m.scope).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.start_url?.startsWith(m.scope as string)).toBe(true);
  });

  it('图标：192 + 512 各一张 any，另有一张 maskable', () => {
    const icons = m.icons ?? [];
    const byPurpose = (p: string) => icons.filter((i) => i.purpose === p);
    expect(byPurpose('any').map((i) => i.sizes)).toEqual(
      expect.arrayContaining(['192x192', '512x512']),
    );
    expect(byPurpose('maskable')).toHaveLength(1);
  });

  it('每张图标的声明尺寸与 PNG 真实尺寸一致', () => {
    for (const icon of m.icons ?? []) {
      expect(icon.type).toBe('image/png');
      expect(icon.src).toMatch(/^\/icons\/.+\.png$/);
      const size = pngSize(`public${icon.src}`);
      expect(`${size.width}x${size.height}`, `${icon.src} 实测尺寸`).toBe(icon.sizes);
    }
  });

  it('背景色与主题色是合法色值（写错会让安装横幅变白块）', () => {
    for (const color of [m.background_color, m.theme_color]) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('shortcuts 都指向站内绝对路径', () => {
    for (const shortcut of m.shortcuts ?? []) {
      expect(shortcut.url.startsWith('/')).toBe(true);
      expect(shortcut.name).toBeTruthy();
    }
  });
});

describe('Service Worker', () => {
  const sw = read('public/sw.js');

  it('预缓存里有离线页与 manifest（否则断网连兜底页都没有）', () => {
    expect(sw).toContain("'/offline'");
    expect(sw).toContain("'/manifest.webmanifest'");
  });

  it('/api 与 /admin 被显式排除缓存', () => {
    // 这两个前缀一旦进缓存：评论会显示已删除的内容，后台页面会留在设备磁盘上
    expect(sw).toMatch(/BYPASS_PREFIXES\s*=\s*\[\s*'\/api\/'\s*,\s*'\/admin'\s*\]/);
  });

  it('RSC 请求（客户端路由导航）直接放行，不缓存', () => {
    // 这是这类 SW 最常见的崩法：把 HTML 当 RSC payload 返回，页面白屏
    expect(sw).toContain("request.headers.get('RSC') === '1'");
    expect(sw).toContain('_next/data/');
    expect(sw).toContain("url.searchParams.has('_rsc')");
  });

  it('只处理 GET，写请求直连', () => {
    expect(sw).toContain("const CACHEABLE_METHOD = 'GET'");
    expect(sw).toContain('request.method !== CACHEABLE_METHOD');
  });

  it('缓存名前缀统一为 lumen-（activate 靠它做清理，改名会漏清旧缓存）', () => {
    expect(sw).toMatch(/lumen-static-\$\{VERSION\}/);
    expect(sw).toMatch(/lumen-pages-\$\{VERSION\}/);
    expect(sw).toMatch(/lumen-images-\$\{VERSION\}/);
    expect(sw).toContain("k.startsWith('lumen-')");
  });

  it('首次安装不 claim（否则读者第一次来会被莫名刷新一次）', () => {
    expect(sw).toContain('isUpdate = Boolean(self.registration.active)');
    expect(sw).toContain('isUpdate ? self.clients.claim() : undefined');
  });
});

describe('PWA 交付物在磁盘上', () => {
  it('图标都真实存在且非空', () => {
    for (const file of [
      'public/icons/icon-192.png',
      'public/icons/icon-512.png',
      'public/icons/maskable-512.png',
      'public/icons/apple-touch-icon.png',
    ]) {
      expect(statSync(join(ROOT, file)).size).toBeGreaterThan(1000);
    }
  });

  it('apple-touch-icon 是正方形（iOS 会把非正方形拉变形）', () => {
    const size = pngSize('public/icons/apple-touch-icon.png');
    expect(size.width).toBe(size.height);
  });
});
