---
title: 用 CSS 变量搭一套能用三年的设计系统
slug: css-variables-design-system
summary: 不引入任何 UI 框架和 CSS-in-JS，只用 CSS 变量、@layer 和 CSS Modules，把颜色、间距、字体、动效收敛成一份可被全站引用的契约。
categories:
  - 技术
tags:
  - CSS
  - 设计系统
  - 前端工程
series: 博客搭建记
seriesOrder: 2
publishedAt: 2026-12-05
---

一个站点的视觉崩坏，通常不是因为一开始设计得丑，而是因为三个月后有人在某个页面里写了一个 `#f5f5f5`。

设计系统的核心不是"有一份规范文档"，而是**让乱写变得麻烦，让统一变得顺手**。这篇文章记录我用原生 CSS 做这件事的方式。

## 为什么不用 UI 框架

先把话说清楚：Tailwind 和组件库不是不好，是我的场景不合适。

- 站点只有一套视觉，不需要"多主题、多尺寸、多变体"的组合爆炸。
- 视觉语言里有大量非标准的东西：极光光斑、书脊细线、渐变描边卡片。工具类表达这些很别扭。
- 依赖越少，三年后越容易升级。这一条对我最重要。

原生 CSS 的代价是写得慢一点，收益是**你写的每一行都能被自己解释**。

## 第一层：把决策变成变量

所有颜色只允许出现在 token 层，一次定义，两套值：

```css
:root {
  --bg: #fbfaf7;          /* 暖白纸 */
  --text: #17181c;
  --border: #e7e3d9;
  --accent: #4f46e5;
  --radius-card: 16px;
  --shadow-card: 0 1px 2px rgb(23 24 28 / 4%);
}

[data-theme='dark'] {
  --bg: #0b0c0f;
  --text: #eceae4;
  --border: #23262c;
  --accent: #818cf8;
}
```

深色模式没有一行业务代码，只是把同一组变量换了一套值。这就是变量方案最大的红利。

:::tip
`color-scheme` 一定要跟着主题一起设，否则原生控件（滚动条、输入框、日期选择器）会保持浅色，看起来像没做完。
:::

## 第二层：用 @layer 管住层叠

CSS 的老问题是"谁覆盖谁"要靠权重猜。`@layer` 让顺序变成显式声明：

```css
@layer reset, tokens, base, prose, components, utilities;
```

顺序一旦写死，后面每一层的优先级就确定了：`utilities` 永远压得住 `components`，`base` 永远压不住 `prose`。加样式时不用再算 `!important`。

## 第三层：组件用 CSS Modules 隔离

全局只放三类东西：reset、token、基础排版。组件的样式跟着组件走：

```css
/* PostCard.module.css */
.card {
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  transition: transform var(--dur-2) var(--ease-out),
              box-shadow var(--dur-2) var(--ease-out);
}

.card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-md);
}
```

类名被自动加哈希，不会和别处撞车。同时因为引用的全是变量，卡片换主题不需要改任何组件代码。

## 第四层：动效也进 token

动效最容易失控 —— 每个人都觉得自己那 300ms 最合适。所以把它也变成常量：

| Token | 值 | 用在哪 |
| --- | --- | --- |
| `--dur-1` | 120ms | 颜色、边框等微反馈 |
| `--dur-2` | 200ms | 悬停抬升、背景过渡 |
| `--dur-3` | 320ms | 卡片入场、浮层出现 |
| `--ease-out` | `cubic-bezier(.22,1,.36,1)` | 绝大多数出场 |
| `--ease-in-out` | `cubic-bezier(.65,0,.35,1)` | 展开/收起 |

再加一条硬规则：**只动 `transform` 和 `opacity`**。这两者走合成层，不触发布局重排，滚动时才不会掉帧。

## 顺手做对的无障碍

变量方案让对比度检查变得便宜：只要校验 token 对，就等于校验了全站。

- 正文与背景对比度 ≥ 4.5:1，大字 ≥ 3:1；
- 焦点环用 `:focus-visible`，2px 描边 + 2px 偏移，任何背景上都看得见；
- `prefers-reduced-motion` 下把所有时长压到 0.01ms —— 一行媒体查询，尊重晕动症用户。

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

## 收益与成本

用了三个月的真实感受：

1. **改视觉变快了。** 换主色是改一个十六进制值，不是全局搜索替换。
2. **新页面很难丑。** 因为能用的颜色和间距就那么多，随便拼都不出戏。
3. **写样式确实慢一点。** 没有"顺手一个 class"的爽感，需要先想清楚这个值属于哪一层。

如果重来一次，我还是会这么选。设计系统真正解决的问题不是"省时间"，而是**让三个月后的自己和今天的自己做出同样的决定**。
