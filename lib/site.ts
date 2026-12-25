/**
 * 站点级配置（M4 之前是代码常量；后台设置页接入后改为读取 data/settings.json）。
 * 所有文案集中在这里，页面里不允许出现硬编码的站点名与导航。
 */

export const site = {
  name: 'Lumen',
  cnName: '流明',
  title: 'Lumen · 流明',
  tagline: '把想清楚的事写下来',
  description: '一个关于代码、系统与思考的个人博客。写技术，也写技术之外的那部分。',
  author: {
    /**
     * 这几个默认值是"出厂值"：data/settings.json 不存在时（例如刚 clone 下来、
     * 或 data/ 丢了）站点仍然显示正确的主人，而不是 hi@example.com 这种占位。
     * 后台设置页保存过的字段会覆盖这里。
     */
    name: 'your-github-name',
    role: '计算机科学与技术 · 后端与工程化',
    bio: '在写代码，也在想为什么这么写。喜欢把复杂的问题拆到能一眼看懂为止。',
  },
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
    github: 'https://github.com/your-github-name',
    email: 'you@example.com',
    rss: '/rss.xml',
  },
  footer: {
    copyright: '内容采用 CC BY-NC-SA 4.0 许可',
    icp: '',
    builtWith: 'Next.js + 手写 CSS',
  },
} as const;

export type SiteConfig = typeof site;
