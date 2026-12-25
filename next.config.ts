import type { NextConfig } from 'next';

/**
 * Lumen 的 Next 配置刻意保持极小：
 * - 不启用图片优化器（需要 sharp 原生模块，见 ADR-004 的依赖约束），图片一律用 <img> + 固定宽高比容器。
 * - 不引入任何 PostCSS 插件，样式全部是原生 CSS（ADR-002）。
 *
 * `/uploads/*` 的缓存头写在 `app/uploads/[...path]/route.ts` 里，不再用 headers()：
 * 那个目录不由 public 提供（运行期上传的文件在 public 下会 404），见该文件的注释。
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      {
        // Service Worker 脚本本身绝不能被浏览器缓存：
        // 一旦缓存住旧 sw.js，改 VERSION 也不会生效，读者会一直停在旧缓存策略上。
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
