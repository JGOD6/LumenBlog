/**
 * 站点级配置（出厂默认值）。
 *
 * 三层优先级：这里的常量 < `data/settings.json`（后台「站点设置」写的）< 环境变量（只对 url 生效）。
 * 页面里不允许出现硬编码的站点名与导航，全部从这里取。
 *
 * 作为模板，这里刻意**不含任何真实个人信息**：作者名是站名，社交链接留空，
 * 页脚只显示版权说明。读者拿到模板后有三条路改成自己的：
 * 1. 打开 `/admin/settings` 在后台改（写进 `data/settings.json`，不需要动代码）；
 * 2. 想连默认值一起改（例如 fork 后想让新 clone 直接是自己的站名）就改本文件；
 * 3. 只改域名：设 `NEXT_PUBLIC_SITE_URL`，不用碰任何文件。
 */
export const site = {
  name: 'Lumen',
  cnName: '流明',
  title: 'Lumen · 流明',
  tagline: '把想清楚的事写下来',
  description: '一个关于代码、系统与思考的个人博客。写技术，也写技术之外的那部分。',
  author: {
    /**
     * 这几个默认值是"出厂值"：`data/settings.json` 不存在时（刚 clone 下来、
     * 或 `data/` 丢了）站点仍然有一份完整文案，而不是 `hi@example.com` 这种占位。
     * 后台设置页保存过的字段会覆盖这里。
     */
    name: 'Lumen',
    role: '独立开发者 · 后端与工程化',
    bio: '在写代码，也在想为什么这么写。喜欢把复杂的问题拆到能一眼看懂为止。',
  },
  /**
   * 站点地址：canonical、RSS、sitemap、`og:url`、JSON-LD 全用它。
   * 上线前一定要换掉（三种改法见 docs/09 §3），否则搜索引擎收录的是一堆 localhost。
   */
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  nav: [
    { href: '/', label: '首页' },
    { href: '/posts', label: '文章' },
    { href: '/series', label: '专栏' },
    { href: '/categories', label: '分类' },
    { href: '/tags', label: '标签' },
    { href: '/archive', label: '归档' },
    { href: '/guestbook', label: '留言板' },
    { href: '/p/about', label: '关于' },
  ],
  social: {
    /**
     * 留空 = 页脚不显示对应链接（见 components/site/Footer.tsx）。
     * 模板不带任何真实账号，读者在后台「站点设置」里填自己的即可。
     */
    github: '',
    email: '',
    rss: '/rss.xml',
  },
  footer: {
    copyright: '内容采用 CC BY-NC-SA 4.0 许可',
    icp: '',
    builtWith: 'Next.js + 手写 CSS',
  },
} as const;

export type SiteConfig = typeof site;
