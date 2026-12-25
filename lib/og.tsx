import fs from 'node:fs';
import path from 'node:path';
import { ImageResponse } from 'next/og';

/**
 * 动态 OG 图（FR-505）。
 *
 * 做成"一个可以静态化的 route handler"而不是 `opengraph-image.tsx` 文件约定，
 * 理由有三条：
 *   1. URL 稳定且可枚举（`/og` 与 `/og/<slug>`），metadata 里写死，E2E 可以直接请求它；
 *   2. 配合 `dynamic = 'force-static'` + `generateStaticParams`，构建期就把 PNG 生成好，
 *      线上是纯静态文件，不占运行时；
 *   3. 渲染逻辑集中在这一个文件里，三种页面（首页、文章、独立页）共用。
 *
 * 中文字形：satori（ImageResponse 的渲染器）**必须显式提供字体文件**，内置的只有拉丁子集。
 * 所以这里约定一个可选目录 `assets/fonts/`：把任意一个 `.ttf` / `.otf`（例如思源黑体）
 * 丢进去，构建时就会被读进来，中文标题正常渲染；不放也能跑 —— 中文文本会自动退回
 * 拉丁占位（站点名 / JOURNAL / 日期），不会出现"豆腐块"。见 docs/09 §5。
 */
export const OG_SIZE = { width: 1200, height: 630 } as const;

type OgFont = { name: string; data: ArrayBuffer; weight: 700; style: 'normal' };

let fontCache: OgFont[] | null | undefined;

export function loadOgFonts(): OgFont[] {
  if (fontCache !== undefined) return fontCache ?? [];
  try {
    const dir = path.join(process.cwd(), 'assets', 'fonts');
    const file = fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .find((name) => /\.(ttf|otf)$/i.test(name))
      : undefined;
    if (!file) {
      fontCache = null;
      return [];
    }
    const buffer = fs.readFileSync(path.join(dir, file));
    const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
    fontCache = [{ name: 'LumenOG', data, weight: 700, style: 'normal' }];
    return fontCache;
  } catch (error) {
    console.warn('[og] 读取 assets/fonts 失败，退回拉丁字形：', error);
    fontCache = null;
    return [];
  }
}

const HAS_CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

/** 截断到指定字符数，超长补省略号（satori 不会自动截断，会直接溢出） */
function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
}

/** 去掉非 ASCII 可见字符，用于"没有中文字体时"的降级文案 */
function toAscii(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type OgInput = {
  /** 主标题：文章标题 / 站点标题 */
  title: string;
  /** 小标题：分类 / 栏目，渲染成 accent 色的小字 */
  eyebrow: string;
  /** 页脚一行：日期 · 阅读时长 · 站点名 */
  footer: string;
  /** 站点名（纯拉丁时的兜底标题） */
  siteName: string;
  /** 右下角装饰：文章序号或站点域名 */
  mark: string;
};

export function ogResponse(input: OgInput): ImageResponse {
  const fonts = loadOgFonts();
  const cjkOk = fonts.length > 0;

  const title = cjkOk || !HAS_CJK.test(input.title) ? clip(input.title, 46) : input.siteName;
  const eyebrow = cjkOk || !HAS_CJK.test(input.eyebrow) ? input.eyebrow : 'JOURNAL';
  const footerRaw = cjkOk || !HAS_CJK.test(input.footer) ? input.footer : toAscii(input.footer);
  const footer = footerRaw || input.siteName;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px 80px',
          background: '#0b0c0f',
          color: '#eceae4',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* 两团光晕：与站点的 hero 渐变同一套色（靛蓝 + 青） */}
        <div
          style={{
            position: 'absolute',
            top: -220,
            left: -140,
            width: 720,
            height: 720,
            borderRadius: 999,
            background: 'radial-gradient(circle, rgba(129,140,248,0.36), rgba(11,12,15,0) 70%)',
            display: 'flex',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: -260,
            right: -160,
            width: 780,
            height: 780,
            borderRadius: 999,
            background: 'radial-gradient(circle, rgba(34,211,238,0.24), rgba(11,12,15,0) 70%)',
            display: 'flex',
          }}
        />

        {/* 顶部：标志 + 字标 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 13,
              background: 'linear-gradient(135deg, #818cf8, #22d3ee)',
              display: 'flex',
            }}
          />
          <div style={{ display: 'flex', fontSize: 25, letterSpacing: 7, color: '#9aa0a6' }}>LUMEN</div>
        </div>

        {/* 中间：小标题 + 主标题 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', fontSize: 24, letterSpacing: 3, color: '#818cf8' }}>{eyebrow}</div>
          <div
            style={{
              display: 'flex',
              fontSize: cjkOk ? 60 : 78,
              lineHeight: cjkOk ? 1.34 : 1.28,
              fontWeight: 700,
              maxWidth: 940,
              letterSpacing: cjkOk ? 0 : 1,
            }}
          >
            {title}
          </div>
        </div>

        {/* 底部：一行元信息 + 右侧装饰 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            fontSize: 23,
            color: '#7e848e',
          }}
        >
          <div style={{ display: 'flex' }}>{footer}</div>
          <div style={{ display: 'flex', fontSize: 21, letterSpacing: 2, color: '#5f6570' }}>{input.mark}</div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: fonts.length > 0 ? fonts : undefined,
      headers: {
        // 构建期已静态化，运行期只需要长缓存；内容随 slug 变，故 immutable
        'Cache-Control': 'public, max-age=0, s-maxage=31536000, immutable',
      },
    },
  );
}
