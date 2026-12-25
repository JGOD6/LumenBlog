# Lumen · 流明

> 一个可以直接拿去用的个人技术博客模板：Markdown 是内容，文件是数据库，好看是必要条件。

**这是什么**：单作者、自托管、零外部依赖的完整博客系统 —— 读者侧 14 个页面 + 8 个资源路由（rss / atom / sitemap / robots / manifest / icon / search-index / uploads）+ 2 个动态 OG 图路由、后台 9 个页面、18 个 `/api` 接口（含 `/api/health`），自带评论审核、邮件订阅、全文搜索、PWA 离线阅读、图片灯箱、移动端目录抽屉。**不需要数据库、不需要对象存储、不需要任何第三方服务**，`npm ci` 之后就能跑；也可以 `docker compose up -d --build`。

**给谁用**：想有一个自己的技术博客、又不想把内容交给平台的人；想读一个真实体量的 Next.js 项目怎么从需求写到上线的人。

**完成度**：✅ M0–M4 全部交付，M5 打磨 8 项遗留已补齐（动态 OG 图 / Docker / 内链检查 / 灯箱 / 移动端目录 / Lighthouse 实测 / CSP 与安全头 / `/api/health`）；**193 例单测 + 58 条 E2E（smoke 10 / 接口 34 / PWA 5 / axe 4 / quality 5）全绿**，CI 双 job 在 GitHub Actions 上实跑通过。**Lighthouse 实测**：首页 99 / 100 / 100 / 100，LCP 1.9s；文章页 98 / 100 / 100 / 100，LCP 2.2s（CLS 均为 0）。逐条差距见 [`docs/08-项目现状与待办.md`](docs/08-项目现状与待办.md)。

> **默认后台密码：`lumen-2026`** ｜ 入口：前台页脚右下角「管理后台 ↗」或 `/admin`
> 首次登录后请立刻到「站点设置 → 账号安全」改掉（后台顶部会一直挂红色提醒直到你改）。
> 不想用默认口令：设环境变量 `LUMEN_ADMIN_PASSWORD=你的密码`，或 `LUMEN_DISABLE_DEFAULT_PASSWORD=1` 退回"首次访问自己设密码"。细节见 [docs/09 §2](docs/09-模板使用与部署接入手册.md)。

---

## 现在就能看到什么

![首页（浅色）](docs/screenshots/01-home-light.png)

| 已经能用 | 说明 |
| --- | --- |
| 首页 | 极光 hero、精选长卡、最近更新、标签云、RSS 订阅卡 |
| 文章列表 `/posts` | 标签筛选 + 最新/**最热（按真实浏览量）**排序 + 分页 |
| 文章详情 `/posts/[slug]` | 68ch 正文 + 右侧 sticky 目录（滚动高亮）+ 阅读进度 + 书脊细线 + 作者卡 + 上下篇 + 相关文章 |
| 互动 | 文章底部**反应条**（有用 / 精彩 / 有启发，再点一次即取消）；**评论区**（昵称 + 迷你 Markdown，支持一级回复，提交后待作者审核，反垃圾自动拦截刷屏与广告）；**留言板 `/guestbook`**（独立页，同一套反垃圾与审核规则）；**邮箱订阅**（首页与文章页尾部，不发验证信、不追踪，随时可退）；浏览量按天统计（PV/UV），后台仪表盘看「今日浏览 / 今日访客 / 累计浏览 + 7 天柱图 + 最多人读 Top 5 + 待审/已通过评论 + 订阅者」 |
| 内容能力 | GFM 表格、任务列表、KaTeX 公式、Shiki 双主题代码高亮（20 种语言）+ **行号** + 一键复制、`:::tip/note/warn/danger` 提示块、标题锚点（**点 `#` 复制永久链接**） |
| 发现 | 标签索引 `/tags`、标签页、**分类总览 `/categories`** + 分类页、**专栏 `/series`** + 章节页（时间线）、归档时间线 `/archive`、**独立搜索页 `/search?q=`**（服务端渲染 + 命中高亮）、**命令面板 `⌘K`**（bigram 打分 + 片段高亮 + 全键盘操作 + 一键进整页结果） |
| 分享 | 文章底部：复制链接（`clipboard` + `execCommand` 降级）、系统分享（`navigator.share` 可用时才出现）、微博、X；并显示"本文属于哪个专栏 · 第几篇" |
| 独立页面 | `/p/about`、`/p/projects`（都是 md） |
| 机器可读 | `/rss.xml`、`/atom.xml`、`/sitemap.xml`、`/robots.txt`、`/search-index.json`、文章 JSON-LD |
| 主题 | 浅色 / 深色 / 跟随系统，内联脚本防闪烁 |
| **PWA** | 可装到桌面 / 手机主屏（manifest 复用站点名 + 三个快捷方式）；**断网可读已经打开过的文章**，没访问过的页面落到离线兜底页；`/api` 与 `/admin` 明确不进缓存 |
| 草稿隔离 | `status: draft` 的文章在站点上等于不存在（路由 404、不进索引与订阅） |
| **后台 `/admin`** | 用默认密码直接进；仪表盘统计；文章三栏编辑器（实时预览、13 个工具栏按钮、快捷键、本地暂存恢复）；媒体上传与媒体库；**评论审核台**（四状态页签 + 多选批量通过/拒绝/删除，删除级联带走回复，留言板同台审核）；**订阅者列表 + 一键导出 CSV**；站点文案设置与**改密码**；保存后前台立刻可见 |
| **后台入口** | 前台**页脚右下角**「管理后台 ↗」：本机访问直接显示，其它域名只有已登录才显示（客户端判定，不影响静态渲染） |

<details>
<summary>后台截图（登录 / 默认口令警告 / 仪表盘 / 文章列表 / 编辑器 / 媒体库 / 设置 / 审核台 / 订阅者）</summary>

![登录页（首次运行会提示默认密码）](docs/screenshots/10-login-default-password.png)

![还在用默认密码时的警告条](docs/screenshots/27-admin-default-warning.png)

![仪表盘](docs/screenshots/11-admin-dashboard.png)

![文章列表](docs/screenshots/12-admin-posts.png)

![编辑器](docs/screenshots/13-admin-editor.png)

![媒体库](docs/screenshots/14-admin-media.png)

![站点设置](docs/screenshots/15-admin-settings.png)

![评论审核台](docs/screenshots/23-admin-comments.png)

![订阅者](docs/screenshots/24-admin-subscribers.png)

</details>

<details>
<summary>更多截图（列表 / 归档 / 文章页 / 搜索 / 专栏 / 分类 / 分享 / 评论 / 留言板 / 订阅）</summary>

![文章列表](docs/screenshots/02-posts-light.png)

![归档](docs/screenshots/03-archive-light.png)

![文章页（深色）](docs/screenshots/04-post-dark.png)

![分享栏（深色）](docs/screenshots/09-post-share-dark.png)

![独立搜索页](docs/screenshots/05-search-light.png)

![搜索页（深色）](docs/screenshots/05-search-dark.png)

![专栏总览（深色）](docs/screenshots/06-series-dark.png)

![专栏章节页](docs/screenshots/07-series-detail-dark.png)

![分类总览](docs/screenshots/08-categories-dark.png)

![评论区（浅色）](docs/screenshots/18-comments-light.png)

![评论区（深色）](docs/screenshots/19-comments-dark.png)

![留言板（浅色）](docs/screenshots/20-guestbook-light.png)

![留言板（深色）](docs/screenshots/21-guestbook-dark.png)

![首页订阅区](docs/screenshots/22-subscribe-light.png)

</details>

---

## 这是什么

Lumen 是一个**单作者、自托管、零外部依赖**的博客系统，也当作一份可运行的 Next.js 教材。它同时解决三件事：

1. **写作不折腾**——写 `.md` 文件即可发布；后台也能写，带实时预览与自动保存。
2. **读着舒服**——纸感排版、衬线标题、暗色模式、目录跟随、代码一键复制、中文全文搜索。
3. **数据是自己的**——全部内容是可读文件，`git clone` + `npm ci` 就能在另一台机器原样跑起来，备份就是拷目录。

**模板化约定**：代码里不含任何真实个人信息（作者名、邮箱、GitHub 全部留空或占位），后台用默认口令即可体验，域名与托管不绑定任何服务商 —— 怎么接见 [docs/09](docs/09-模板使用与部署接入手册.md)。

## 文档索引

| 文档 | 内容 | 谁看 |
| --- | --- | --- |
| [`docs/01-软件需求规格说明书.md`](docs/01-软件需求规格说明书.md) | 范围、角色、70+ 条功能需求（含优先级与验收标准）、视觉设计规范、非功能需求、验收与度量 | 所有人 |
| [`docs/02-架构设计.md`](docs/02-架构设计.md) | C4 视图、技术选型、目录结构、内容管线、数据模型、安全、性能、测试、部署、风险 | 开发 |
| [`docs/03-架构决策记录.md`](docs/03-架构决策记录.md) | 关键决策的备选方案、取舍与回滚成本 | 开发 / 复盘 |
| [`docs/04-API接口规范.md`](docs/04-API接口规范.md) | 全部接口的请求/响应、错误码、鉴权、限流 | 开发 / 对接 |
| [`docs/05-开发路线图.md`](docs/05-开发路线图.md) | M0–M5 里程碑（含 M3.1 / M3.2 / M3.3 三步）、交付文件清单、每步验收 | 开发 |
| [`docs/06-VSCode本地开发与调试.md`](docs/06-VSCode本地开发与调试.md) | 装 Node、跑 dev、断点调试（含 Next 双进程的坑）、停服与端口占用、跑单测与 E2E 与 axe | 开发 |
| [`docs/07-后台使用说明.md`](docs/07-后台使用说明.md) | 登录（默认密码）、写文章全流程、快捷键、Markdown 支持范围、媒体库、**评论审核台（含留言板）**、**订阅者与 CSV 导出**、站点设置与改密码、数据在哪、安全边界、常见问题 | 站长（写文章的人） |
| [`docs/08-项目现状与待办.md`](docs/08-项目现状与待办.md) | **什么已交付、什么没做、技术债、下一步建议** | 想看进度 / 准备继续开发的人 |
| [`docs/09-模板使用与部署接入手册.md`](docs/09-模板使用与部署接入手册.md) | **把这个模板变成你的站**：默认密码与账号安全、要改的 5 处身份、域名与托管四种接入路线（含可粘贴配置）、上线验收清单、备份与升级 | 想部署的人 |

## 技术栈（一句话版）

Next.js App Router + React 19 + TypeScript(strict) + 原生 CSS（CSS 变量设计系统）+ unified/Shiki 构建期渲染 + JSON 文件存储 + 自研 scrypt 会话鉴权 + 自研 bigram 中文搜索。**无数据库、无原生二进制依赖、无第三方 CDN、无外部统计。**

<details>
<summary>PWA 离线兜底页（浅色 / 深色）</summary>

断网且目标页没有缓存时落到这里。页面不依赖任何客户端 JS（断网时外链 chunk 也拉不到），只保留"能做什么、不能做什么"和两个出口。

![离线页（浅色）](docs/screenshots/25-offline-light.png)

![离线页（深色）](docs/screenshots/26-offline-dark.png)

</details>

## 快速开始

```powershell
# 前提：本机已装 Node.js（node -v 能出版本号；没装就 winget install --id OpenJS.NodeJS.LTS -e，装完重开 VSCode）
# 若 PowerShell 报「禁止运行脚本」→ 用 npm.cmd 代替 npm，或 Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
# 依赖安装已固定镜像源（.npmrc）
npm ci
Copy-Item .env.example .env.local   # 可选：里面解释了三组环境变量
npm run dev        # http://localhost:3000

npm run build; npm start     # 生产
npm run lint                 # ESLint（next/core-web-vitals + typescript）
npm run typecheck            # tsc --noEmit
npm run test                 # Vitest 单元测试（193 例，约 1.8s）
npm run test:e2e             # Playwright 端到端（58 条；需先 build，自动用 3055 端口）
npm run check                # lint + typecheck + 内链检查 + test + build 五连
npm run check:links          # 只查内链（死链退出 1；--strict 时"指向草稿"也算错）
npm run backup               # content/ + data/ 打包成 backups/lumen-*.zip（零依赖，排除 .secret）
npm run new -- "文章标题"     # 新建一篇草稿 md
npm run icons                # 从 app/icon.svg 重出 PWA / iOS 四张图标（改 favicon 后跑一次）
curl -s localhost:3000/api/health   # 健康检查：版本 / 运行时长 / dataWritable / 计数 / 最近备份
docker compose up -d --build       # 或者用 Docker 跑（见 docs/09 §6）
```

> `npm run build` 会顺带跑 `scripts/gen-csp.mjs`，给 `script-src` 算内联脚本指纹（写入 `.next/csp-hashes.json`）。**别跳过这一步**，否则生产模式下 CSP 只剩降级形态。

**第一次打开**：`http://localhost:3000/admin`（或点前台**页脚右下角**的「管理后台 ↗」），输入默认密码 `lumen-2026` → 「站点设置」改密码与站名 → 「文章」写第一篇。详见 [docs/07-后台使用说明.md](docs/07-后台使用说明.md)。

**想把这套代码变成自己的仓库**：

```powershell
# 在 GitHub 建一个空仓库（不要勾 README / .gitignore），然后
git remote remove origin            # 去掉模板原本的 remote
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git add -A; git commit -m "init: 从 Lumen 模板开始"; git push -u origin main
```

推上去后 `.github/workflows/ci.yml` 会自动跑两个 job：`quality`（lint → typecheck → test → build）和 `e2e`（装 Chromium → build → 58 条 E2E）。`e2e` 里那 4 条 CSRF 用例需要仓库 secret `LUMEN_TEST_PASSWORD`（值 = 你改过的后台密码，或默认的 `lumen-2026`），不配就自动 skip。注意 **`data/` 不进仓库**，所以 CI 上跑不出"登录后审核"这类正例 —— 那是本机才有实例状态。

写一篇新文章的完整流程：`npm run new -- "标题"` → 编辑 `content/posts/*.md` → frontmatter 里把 `status: draft` 改成 `published` → 刷新页面。开发模式下改文件即时生效。

在 VSCode 里怎么跑、怎么打断点、怎么停（含 `.vscode/` 配置与 Next 双进程调试的坑）：见 [docs/06-VSCode本地开发与调试.md](docs/06-VSCode本地开发与调试.md)。

## 目录一览

```
app/          路由与页面（读者侧 RSC/ISR，后台 admin/ 与 api/ 全动态；uploads/ 接管上传物；og/ 出分享图）
components/   site/ 读者侧组件（含 ImageLightbox / Toc 抽屉），admin/ 后台组件
features/     领域服务：posts（repository / schema / service）
lib/          能力层：markdown search text date seo og site settings fs-store auth api stats visitor rate-limit comments subscribers admin/
content/      文章与独立页面（Markdown，文件即真相）
data/         运行期数据（管理口令、会话密钥、上传图、回收站、设置、重定向表、浏览量、反应、评论与留言、订阅名单；已 gitignore）
public/       sw.js（Service Worker）、icons/（PWA 与 iOS 图标）
assets/fonts/ OG 图的中文字形（Noto Sans SC Bold 的 GB2312 子集 + OFL 许可证；删掉则自动退回拉丁占位）
scripts/      新建文章、全站备份、PWA 图标、内链检查、CSP 指纹
tests/        unit/（Vitest 12 文件 193 例）、e2e/（Playwright smoke 10 + api 34 + pwa 5 + a11y 4 + quality 5）
reports/      Lighthouse 实测报告（home / post 的 json + html）
docs/         需求 / 架构 / ADR / API / 路线图 / 开发调试 / 后台说明 / 现状与待办 / **模板与部署接入** / 截图
Dockerfile    docker-compose.yml  ｜  middleware.ts（CSP + 安全头）
.vscode/      调试配置（launch/tasks/settings，F5 即用）
```

## 路线图状态

- [x] 需求规格（SRS v1.0 + 实现状态总览）
- [x] 架构设计与 ADR（21 条）
- [x] API 规范
- [x] M0 骨架与设计系统
- [x] M1 内容与阅读
- [x] M2 检索与导航（独立搜索页 / 命令面板 / 标签 / 分类 / 专栏 / 归档 / 相关文章 / 上下篇 / 分享栏）
- [x] M3 互动 **3/3** —— 反应（三种，toggle）+ 浏览量（PV/UV 按天）+ 仪表盘访问统计 + 「最热」真实排序；**评论**（一级回复 / 待审 / 反垃圾）+ **审核台**（批量通过·拒绝·删除，级联）；**留言板**（复用评论管线，同一审核台）；**邮件订阅**（邮箱收集 + 后台列表 + CSV 导出，不发验证信）
- [x] M4 后台 CMS（初始化与登录 / 文章 CRUD / 三栏编辑器 / 媒体库 / 站点设置 / 仪表盘 / 保存即生效）
- [x] M4.1 页脚后台入口（客户端 hostname / 登录态判定，不破坏静态渲染）
- [x] M4.2 质量补丁（ESLint + `npm run check`、代码块行号、标题锚点复制、骨架屏、备份含 `data/`）
- [x] M4.3 测试基建（Vitest 58 例 + Playwright 5 条 E2E 全绿，顺手修掉 `/posts/不存在` 返回 200 的 soft-404）
- [x] M3.1 互动第一步（单测扩到 95 例，两个 API + 两个客户端组件 + 仪表盘访问统计）
- [x] M3.2 评论闭环（评论 API + 反垃圾 + 审核台 + 评论区，单测 142 例 / E2E 6 条）
- [x] M3.3 留言板与订阅（`/guestbook`、`/api/subscribe`、`/admin/subscribers`、4 条 axe 无障碍扫描；单测 167 例 / E2E 14 条（当日随后扩到 48 条））
- [x] M5 打磨与交付（`new-post` / `backup` / `gen-icons` / `check-links` / `gen-csp` 脚本、五道质量闸、193 单测 + 58 条 E2E、**axe 无障碍清零**、**接口集成 34 条**、**PWA**、**CI 双 job 远端实跑通过**、**模板化**、**动态 OG 图（含中文字体）**、**Docker**、**Lighthouse 实测**、**CSP + 安全头**、**`/api/health`**）
- [ ] M5 尾巴：门牌号补齐（FR-406 友链、FR-611 导入导出、FR-612 数据来源声明）、Docker 镜像实机验收、后台编辑器端到端测试

## 已知边界

- 仅支持**单进程单实例**（JSON 文件存储，不支持多副本并发写；后台写操作用进程内锁串行化）。
- 不支持 Serverless 平台部署（文件系统只读且无状态；上传物在 `data/uploads/`，需要持久磁盘）。
- 后台是**单管理员**：没有注册、多角色、操作审计；改密码不会让已签发的会话立即失效。
- 搜索为 bigram 匹配（**线性打分，不是倒排**），无同义词、纠错与拼音。
- **评论与留言只支持一级回复**（顶层 + 回复），更深的会被压成顶层；渲染只支持粗体/斜体/行内代码/链接/换行，引用块、列表、图片、表格一律当纯文本（安全设计，见 ADR-019）。**留言板与评论区共用一张表、一个接口、一个审核台**，靠保留 slug `__guestbook__` 区分（ADR-020）。**友链页、阅读历史、Mermaid 未做**（**图片灯箱已做**：`components/site/ImageLightbox.tsx`）。
- **订阅只收集、不发信**：`/api/subscribe` 只把邮箱落进 `data/subscribers.json`（小写归一、全表唯一、上限 5000），没有 double opt-in，也不接 SMTP —— 导出 CSV 后**第一封邮件必须是"确认订阅"**，否则可能被判垃圾邮件（ADR-021）。同地址重复提交返回"已在名单里"，退订只改状态不删行。
- 浏览量的 **UV 依赖匿名 Cookie**：读者清 Cookie / 换设备即算新访客（UV 偏高）；禁用 Cookie 的浏览器每次点击都算新访客（靠限流与 5000 上限兜底）。**单篇 PV 不在前台显示**（文章页是 SSG，嵌计数会变动态渲染），只在后台仪表盘可见。
- **自动化测试**覆盖**单元（`lib/` 纯逻辑 193 例）+ 读者侧 10 条 smoke + 接口层 34 条集成（守卫 / CSRF / 限流 / 校验 / 不泄露）+ 4 条 axe 无障碍 + 5 条质量闸（health / OG 尺寸 / CSP 指令 / 移动端抽屉 / 灯箱）**，共 **58 条 E2E**（含 PWA 5 条）；**仍未自动化的是后台编辑器"写一篇并发布"**（审核链路已覆盖）。CI 双 job 已在 GitHub Actions 上实跑通过（`quality` 55s / `e2e` 82s），但 CI 上没有 `data/admin.json`，所以带口令的用例会被 skip —— 完整回归要在本机跑。axe 只扫了 4 个页面，**不等于 WCAG 2.1 AA 合规**。
- **性能已实测但只覆盖两个页面**：本机 Chrome headless 跑 `lighthouse@12`，首页 99/100/100/100（LCP 1.9s）、文章页 98/100/100/100（LCP 2.2s），CLS 均为 0；报告在 `reports/lighthouse/`。**没有接进 CI**（`lighthouserc.json` 未做），换机器/换数据要重新跑。首屏 JS 103 kB（构建日志口径）。
- **CSP 的 `script-src` 默认仍带 `'unsafe-inline'`**：运行时渲染的页面（`/search`、`/posts?page=N`、`/admin/*`、动态 404）没法预生成内联脚本指纹。其余 8 条指令已收紧，`LUMEN_CSP_STRICT=1` 可强开 hash 严格模式（那些页面会失效）。完整实验数据见 `docs/02 §11.3`。**注意**：严格模式的响应头约 11.2KB，Nginx 需 `large_client_header_buffers 4 32k`。
- **Docker 镜像未实机验证**：`Dockerfile` / `docker-compose.yml` 已写好并逐项核对（三阶段、非 root、healthcheck 打 `/api/health`、双卷挂载），但本机没装 Docker，没跑过 `docker compose up`。首次使用照 `docs/09 §6` 的验收清单走。
- **OG 图与构建绑定**：`/og` 与 `/og/<slug>` 在 build 期出 PNG，改标题/加文章必须重新 build。中文字形靠 `assets/fonts/` 里 2.1MB 的子集（GB2312 6763 字），生僻字会缺；删掉该目录会自动退回拉丁占位。
- `npm run backup` 打包 `content/` + `data/`，但**不含 `data/.secret`**（恢复后需重新登录一次）。
- **评论与订阅限流按 IP**：本地或反代不透传 `x-forwarded-for` 时，所有人共用一个窗口（评论 5 条 / 订阅 3 次，各 10 分钟）；NAT 后的读者也会共享额度。限流窗口存在**进程内存**里，重启即清零。
- **模板默认口令 `lumen-2026` 只适合本地体验**：部署到公网前必须改（后台会挂警告条直到你改）；也可以一开始就用 `LUMEN_ADMIN_PASSWORD` 指定。改密码不会让已签发的旧会话立即失效（会话是 30 天签名 Cookie）。
- **`site.url` 默认 `http://localhost:3000`**：canonical / RSS / sitemap / `og:url` / JSON-LD 都用它。接域名时改 `NEXT_PUBLIC_SITE_URL` 或后台「站点地址」，否则搜索引擎收录的是一堆 localhost。`footer.icp` 默认留空（境外托管不需要）。
- **PWA 只做"读"，不做"写"**：断网时评论 / 订阅 / 审核直接失败（不排队重发，避免"以为提交了其实没有"）；`/api` 与 `/admin` 明确不进缓存；页面缓存没有 TTL，只在再次访问且网络成功时刷新 —— 一篇文章被删后，读者离线仍可能看到缓存副本。改 `public/sw.js` 的缓存策略时**必须同步改 `VERSION`**，否则老读者会一直用旧策略。SW 只在 production 注册（`next dev` 下不生效）。
- `next dev` 左下角的红色 `1 Issue` 是 Next 15 dev overlay 的 inspector 噪音（生产模式 error 为 0 条），见 `docs/06` 第 4 节第 5 条。
