import { NextResponse, type NextRequest } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 安全响应头（主要是 CSP）。
 *
 * 为什么放在 middleware 而不是 next.config.ts 的 headers()：
 *   CSP 需要给内联 <script> 发 sha256 白名单，而 hash 只能从**构建产物 html**里算出来。
 *   而 `headers()` 在 build 期间就求值并写进 routes-manifest，那时没有 html。
 *   所以改成：`next build` 结束后由 scripts/gen-csp.mjs 生成 .next/csp-hashes.json，
 *   middleware 在每个请求上读它拼头。文件只读一次（进程内缓存）。
 *
 * 为什么默认还会带 'unsafe-inline'：
 *   App Router 的流式渲染会把 RSC payload 切成若干段 `self.__next_f.push(...)` 内联脚本。
 *   本项目 32 个 SSG 页面实测产生 **214 条**指纹、header 约 11.3KB；
 *   更关键的是 `/search`、`/posts?page=N`、`/admin/*` 和动态路由抛出的 404 都是
 *   **运行时渲染**，它们的内联脚本在构建期根本不存在，无法进白名单。
 *   所以默认只做"其余 8 条指令全收紧"（挡住插入 <script>/<object>、劫持 base、被 iframe 套），
 *   script-src 的严格化用 LUMEN_CSP_STRICT=1 显式开启（代价见下方常量注释）。
 *   详见 docs/02 §11.3 的实测记录。
 */

export const config = {
  // 静态资源不必过 middleware（省掉每个 chunk 一次函数调用）
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico).*)'],
  runtime: 'nodejs',
};

let cachedHashes: string[] | null = null;
let warned = false;

function scriptHashes(): string[] {
  if (cachedHashes) return cachedHashes;
  try {
    const file = path.join(process.cwd(), '.next', 'csp-hashes.json');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { scriptSrc?: string[] };
    cachedHashes = Array.isArray(parsed.scriptSrc) ? parsed.scriptSrc : [];
  } catch {
    // 拿不到指纹就退回不写 CSP（好过把站点打死）
    cachedHashes = [];
  }
  return cachedHashes;
}

/**
 * 允许的最大 hash 条数（严格模式下用）。本项目构建出来约 214 条，头部约 11.3KB，
 * 超过 Nginx 默认 8KB 的 header buffer。
 */
const MAX_HASHES = Number(process.env.LUMEN_CSP_MAX_HASHES ?? 400);

/**
 * 是否启用 hash 严格模式（script-src 不带 'unsafe-inline'）。
 *
 * 默认关闭，原因不是"懒得做"，而是实测做不通：
 *   - `gen-csp.mjs` 只能扫描**构建期落盘**的 html，也就是 SSG 页面；
 *   - 本项目还有一批**运行时渲染**的页面：`/search`（读 query）、`/posts?page=N`（分页）、
 *     `/admin/*`（读 session）、以及任何由动态路由 `notFound()` 出来的 404 ——
 *     它们的 html 在请求时才生成，里面的 `self.__next_f.push(...)` 无法进白名单。
 *   - 打开严格模式后这些页面会被浏览器拦掉 hydration：实测 5 条 E2E 直接红
 *     （搜索页、后台守卫、列表分页、404、以及基于搜索页的 axe 审计）。
 * 所以默认走"其余 8 条指令全收紧"的形态，把 script-src 的严格化留给真正全静态的部署：
 * 设 LUMEN_CSP_STRICT=1 即可开启，前提是站点没有动态渲染页（或接受那些页面不可用）。
 */
const STRICT = process.env.LUMEN_CSP_STRICT === '1';

function buildCsp(): string {
  const hashes = scriptHashes();
  const strict = STRICT && hashes.length > 0 && hashes.length <= MAX_HASHES;
  if (STRICT && hashes.length > MAX_HASHES && !warned) {
    warned = true;
    console.warn(
      `[csp] 内联脚本 ${hashes.length} 条，超过阈值 ${MAX_HASHES}，script-src 仍降级为 'unsafe-inline'。` +
        '请调大 LUMEN_CSP_MAX_HASHES 并放宽反代 header buffer。',
    );
  }
  const scriptSrc = strict ? ["'self'", ...hashes].join(' ') : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // style 属性（Shiki 的 --shiki-* 变量、进度条宽度）无法用 hash 表达，只能放行 inline
    "style-src 'self' 'unsafe-inline'",
    `script-src ${scriptSrc}`,
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join('; ');
}

export function middleware(request: NextRequest) {
  const response = NextResponse.next();

  // 开发模式不放 CSP：HMR 会注入大量动态脚本，会直接打断热更新
  if (process.env.NODE_ENV === 'production') {
    response.headers.set('Content-Security-Policy', buildCsp());
    // 纵深防御：即使 CSP 被绕过，也别让浏览器瞎猜类型 / 泄露 referrer
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }

  return response;
}
