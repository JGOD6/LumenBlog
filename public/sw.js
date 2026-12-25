/* eslint-env serviceworker */
/**
 * Lumen Service Worker（FR-703）
 *
 * 目标不是"全站离线可用"，而是三件具体的事：
 *   1. 装到手机主屏后能像 App 一样打开（HTML 走网络，断网也有壳）
 *   2. 断网/地铁里打开曾经看过的文章，还能读到内容
 *   3. 静态资源（CSS/JS/字体/图标）不再每次回源，弱网下首屏更快
 *
 * 明确**不**做的事：
 *   - 不缓存 `/api/*`：评论、订阅、审核都是实时数据，缓存会造成"看到已删除的评论"这类错觉。
 *   - 不缓存 `/admin/*`：后台页面是登录态内容，落进磁盘缓存等于把管理界面留在设备上。
 *   - 不缓存 `RSC: 1` 请求：App Router 的客户端导航靠它拿 payload，
 *     一旦把 HTML 当 RSC 返回，页面会直接崩（这是这类 SW 最常见的坑）。
 *
 * 版本升级：改 VERSION 常量即触发 install 重新预缓存 + activate 清旧缓存。
 */

const VERSION = 'v1';
const STATIC_CACHE = `lumen-static-${VERSION}`;
const PAGE_CACHE = `lumen-pages-${VERSION}`;
const IMAGE_CACHE = `lumen-images-${VERSION}`;

/** 预缓存：离线壳 + 图标。注意路径要和 app 里真实产出的一致。 */
const PRECACHE = [
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

/** 只缓 GET；写请求（评论、订阅、审核）必须直连。 */
const CACHEABLE_METHOD = 'GET';

/** 这些前缀一律放行，不读也不写缓存。 */
const BYPASS_PREFIXES = ['/api/', '/admin'];

/** 图片缓存上限，超过就按插入顺序淘汰最老的（Cache API 本身不 LRU）。 */
const IMAGE_LIMIT = 60;

/**
 * 是不是"更新"而不是"首次安装"。
 * 首次安装不能 `clients.claim()`：那会让 SW 立刻接管一个已经渲染好的页面，
 * 触发 `controllerchange`，注册脚本又会刷新一次 —— 读者第一次来就被莫名的刷新一下。
 * 首次安装让页面自然地在下次导航时进入 SW 管理即可。
 */
let isUpdate = false;

self.addEventListener('install', (event) => {
  isUpdate = Boolean(self.registration.active);
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // 用 addAll 会因为任意一个 404 整体失败，这里逐个 add、失败只警告。
      Promise.all(
        PRECACHE.map((url) =>
          cache.add(url).catch(() => console.warn('[sw] 预缓存失败：', url)),
        ),
      ),
    ),
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([STATIC_CACHE, PAGE_CACHE, IMAGE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lumen-') && !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => (isUpdate ? self.clients.claim() : undefined)),
  );
});

self.addEventListener('message', (event) => {
  // 页面发现新版本时让我们立刻接管；不接管的话旧 worker 会一直服务到所有标签页关闭。
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== CACHEABLE_METHOD) return;

  const url = new URL(request.url);

  // 跨域资源（比如将来的 CDN）交给浏览器自己处理，避免把别人的响应塞进我们的缓存。
  if (url.origin !== self.location.origin) return;

  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  // App Router 的客户端导航请求。返回 HTML 会让 React 树错乱，必须直连。
  if (request.headers.get('RSC') === '1' || url.pathname.startsWith('/_next/data/')) return;

  // 带 `_rsc` 的预取请求同上。
  if (url.searchParams.has('_rsc')) return;

  const dest = request.destination;

  if (dest === 'document') {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (dest === 'image') {
    event.respondWith(cacheFirstImage(request));
    return;
  }

  if (dest === 'style' || dest === 'script' || dest === 'font') {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
  }
});

/**
 * 页面：网络优先，超时 3.5s 或用缓存。
 * 为什么不是 cache-first：博客内容会改（错字、补段落），读者不该看到上周的版本。
 * 但要给弱网一个上限 —— 手机信号差时干等 30s 不如直接给缓存。
 */
async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetchWithTimeout(request, 3500);
    // 只缓存成功的 200；404/500 不缓存，否则错页会粘住。
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;
    // 搜索页这类带参数的地址没缓存过，退一步给离线圈，至少不是浏览器的恐龙页。
    const offline = await caches.match('/offline');
    if (offline) return offline;
    return new Response('当前离线，且这个页面还没有被缓存过。', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}

/** 图片：缓存优先（图片有内容哈希或长期不变），命中后后台不刷新。 */
async function cacheFirstImage(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      await trimCache(IMAGE_CACHE, IMAGE_LIMIT);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // 没图就返回 1×1 透明 PNG，避免破图标。
    return new Response(
      Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)),
      { headers: { 'content-type': 'image/png' } },
    );
  }
}

/** 静态资源：先给缓存（快），同时后台更新（保证下次是最新）。 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);

  return cached || (await network) || Response.error();
}

/** fetch + 超时：AbortController 而不是 Promise.race，才能真正掐断连接。 */
function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

/** 超出上限时删掉最老的若干条（keys() 大致按插入顺序）。 */
async function trimCache(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= limit) return;
  await Promise.all(keys.slice(0, keys.length - limit).map((key) => cache.delete(key)));
}
