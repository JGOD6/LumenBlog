---
title: 草稿：把博客做成一个可以离线的小应用
slug: draft-offline-first-blog
summary: 这是一篇草稿，用来验证"草稿不会出现在任何公开页面"。你在首页、列表、标签、归档、RSS、Sitemap 里都不应该看到它。
categories:
  - 技术
tags:
  - PWA
status: draft
publishedAt: 2026-12-22
---

# 草稿

如果这篇出现在公开列表里，说明状态过滤有问题。

用来看的内容：

- 它应该只在本地文件里存在；
- 直接访问 `/posts/draft-offline-first-blog` 应该返回 404；
- `sitemap.xml`、`rss.xml` 里都不该出现它的标题。

## 待写

1. Service Worker 的缓存分组策略
2. 离线状态下评论该怎么办
3. 安装引导的时机
