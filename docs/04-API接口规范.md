# API 接口规范

**版本**：v1.0 ｜ **Base URL**：`/api` ｜ **协议**：HTTPS + JSON（`Content-Type: application/json`）

---

## 0. 通用约定

### 0.1 响应包络

```json
// 成功
{ "ok": true, "data": { }, "meta": { "total": 128, "page": 1, "pageSize": 10 } }

// 失败
{ "ok": false, "error": { "code": "BAD_REQUEST", "message": "标题不能为空", "fields": { "title": "必填" }, "requestId": "r_8f3a" } }
```

### 0.2 错误码表

| code | HTTP | 说明 | 前端处理 |
| --- | --- | --- | --- |
| `BAD_REQUEST` | 400 | 参数/格式错误 | 逐字段高亮 + 提示 |
| `UNAUTHORIZED` | 401 | 未登录或会话过期 | 跳转登录并带 `next` |
| `FORBIDDEN` | 403 | CSRF 校验失败 / 无权访问 | 刷新页面重取 token |
| `NOT_FOUND` | 404 | 资源不存在 | 展示空态 |
| `CONFLICT` | 409 | slug 重复、邮箱已订阅 | 就地提示，不跳页 |
| `PAYLOAD_TOO_LARGE` | 413 | 超出体积限制 | 提示限制值 |
| `RATE_LIMITED` | 429 | 触发限流 | 展示冷却倒计时 |
| `INTERNAL` | 500 | 未预期错误 | 通用错误 + 重试按钮 |

### 0.3 鉴权与安全

| 项 | 规则 |
| --- | --- |
| 会话 | Cookie `lumen_sid`（HttpOnly, SameSite=Lax）；内容是无状态 HMAC 签名串，**12 小时，勾"记住我"30 天，没有滑动续期** |
| CSRF | 写请求头 `x-csrf-token`，值取自 Cookie `lumen_csrf`；缺失或不匹配 → 403 |
| 管理接口 | 页面由后台 `(dash)/layout.tsx` 守卫、接口由每个 Handler 里的 `guardApi()` 守卫（**没有 middleware**，ADR-013） |
| 限流 | 登录：10 分钟内 5 次失败锁 5 分钟；公开写接口（`/api/views` 30/分钟、`/api/reactions` 写 20 / 读 120、`/api/comments` 写 5 条/10 分钟、读 120/分钟、`/api/subscribe` 3 次/10 分钟）；其余管理写接口靠"会话 + CSRF"兜底，没有速率限制 |
| 体积 | 上传 ≤ 8MB（唯一硬限制）；普通 JSON 无显式上限（Next 默认 body 限制生效） |

### 0.4 分页与排序

`?page=1&pageSize=10&sort=publishedAt:desc`（`pageSize` 上限 50）。响应 `meta` 含 `total/page/pageSize`。

---

## 1. 认证

### `POST /api/auth/login`

```json
// 请求
{ "password": "••••••••", "remember": true }
// 200
{ "ok": true, "data": { "username": "admin", "expiresAt": "2026-12-30T12:00:00.000Z" } }
// 401
{ "ok": false, "error": { "code": "UNAUTHORIZED", "message": "密码不正确" } }
```

### `POST /api/auth/logout`
销毁会话 → `{ "ok": true, "data": { "loggedOut": true } }`

### `GET /api/auth/session`
`{ "ok": true, "data": { "authenticated": true, "username": "admin", "csrfToken": "..." } }`

### `POST /api/auth/password`（管理）
```json
{ "currentPassword": "...", "newPassword": "..." }   // 新密码 ≥ 10 位，需含字母与数字
```

---

## 2. 文章（读：公开；写：管理）

### `GET /api/posts`
参数：`page`、`pageSize`、`tag`、`category`、`series`、`status`（仅管理可用）、`q`、`sort`（`publishedAt:desc` | `views:desc`）

```json
{
  "ok": true,
  "data": [
    {
      "slug": "closure-in-js", "title": "从执行上下文理解闭包", "summary": "闭包不是魔法……",
      "cover": "/uploads/2026/12/a1b2.webp", "tags": ["JavaScript"], "categories": ["技术"],
      "series": "js-deep-dive", "seriesOrder": 2, "status": "published",
      "publishedAt": "2026-12-01T09:00:00.000Z", "updatedAt": "2026-12-02T10:20:00.000Z",
      "readingMinutes": 8, "wordCount": 2870, "views": 431, "reactions": { "like": 12, "fire": 3, "insight": 5 },
      "commentCount": 6
    }
  ],
  "meta": { "total": 128, "page": 1, "pageSize": 10 }
}
```

> 列表**不返回 `content`/`html`**（避免响应膨胀）。`status != published` 的条目仅在会话有效时返回。

### `GET /api/posts/{slug}`
返回含 `html`、`toc`、`prev`、`next`、`related` 的完整对象；草稿仅管理可见（否则 404）。

### `POST /api/posts`（管理）
```json
{
  "title": "标题", "slug": "optional-auto", "summary": "", "content": "# Markdown 正文",
  "cover": "/uploads/...", "categories": ["技术"], "tags": ["JavaScript"],
  "series": null, "seriesOrder": null,
  "status": "draft", "publishedAt": null, "featured": false, "pinned": false,
  "seo": { "title": "", "description": "" }
}
```
- `slug` 省略则按标题生成（中文→拼音不可用，改为 `post-{yyMMdd}-{4位随机}` 并允许手动改）。
- 返回 201 + 创建后的完整对象；slug 冲突 → 409。

### `PATCH /api/posts/{slug}`
局部更新；允许字段同 POST。变更 `slug` 时自动写入 `data/redirects.json`（旧路径 301 → 新路径）。

### `DELETE /api/posts/{slug}`
软删除进 `data/trash/`（保留 30 天），响应 `{ "ok": true, "data": { "trashed": true, "restorableUntil": "..." } }`

### `POST /api/posts/{slug}/publish` ｜ `POST /api/posts/{slug}/unpublish`
显式状态流转，校验必填项（title/summary/tags 至少 1 个/categories 至少 1 个）。

---

## 3. 搜索

### `GET /api/search?q=闭包&limit=10&type=post`
```json
{
  "ok": true,
  "data": {
    "query": "闭包",
    "took": 7,
    "hits": [
      {
        "type": "post", "slug": "closure-in-js", "title": "从执行上下文理解闭包",
        "snippet": "……函数记住它所在的词法环境，这就是**闭包**的本质……",
        "highlights": ["闭包"],
        "publishedAt": "2026-12-01T09:00:00.000Z",
        "score": 42
      }
    ]
  }
}
```
- `q` 长度 1–50；空 `q` 返回 `data: { hits: [], suggest: { tags: [...], recent: [...] } }`。
- `type`：`post` | `page` | `all`（默认 `all`）。

---

## 4. 互动

> **状态：`/api/reactions` 与 `/api/views` 已实现（2026-12-25，M3 第一步）；`DELETE /api/reactions` 与 `/api/stats/overview` 未实现**。实际实现与下方初稿的差异逐条写在每节末尾的「实现说明」里。

### `POST /api/reactions`
```json
{ "slug": "closure-in-js", "type": "like" }   // type: like | fire | insight
// 200
{ "ok": true, "data": { "counts": { "like": 13, "fire": 3, "insight": 5 }, "mine": ["like"], "active": true } }
```
同一访客对同一文章同一类型**切换**：没点过就 +1，点过就 -1（与点赞按钮直觉一致；连点 5 次净效果为 +1）。

- 访客身份是匿名 Cookie `lumen_vid`（UUID v4，一年），**不落 IP、不落 UA**。
- 限流：每 IP 每分钟 20 次写、120 次读，超了 429 并带 `Retry-After`。
- 错误：缺 `slug` → 400；`type` 不在三种之内 → 400；文章不存在或未发布 → 404。

**实现说明**：初稿写的是"IP+UA 哈希 + 幂等不取消"，实际改成 Cookie 身份 + toggle 语义。原因见 `lib/visitor.ts` 文件头（IP 会被 NAT 合并、且属个人信息）。

### `GET /api/reactions?slug=closure-in-js`
```json
{ "ok": true, "data": { "slug": "closure-in-js", "counts": { "like": 13, "fire": 3, "insight": 5 }, "mine": ["like"] } }
```
文章页是静态预渲染，计数不进 HTML，改由客户端挂载后拉这个接口。

### `DELETE /api/reactions?slug=...&type=like`
**未实现**。取消走 `POST` 的 toggle，不需要单独的方法。

### `POST /api/views`
```json
{ "slug": "closure-in-js" }
// 200
{ "ok": true, "data": { "slug": "closure-in-js", "totalPv": 1284, "todayPv": 42, "todayUv": 11 } }
```
- 站点按天记 PV，`seen` 数组存当天出现过的访客 id（长度即 UV）；文章记累计 PV + 按天 PV，写 `data/stats.json`。
- 只统计**已发布**文章：草稿、不存在的 slug 返回 404 且不计数。
- 限流：每 IP 每分钟 30 次。

**实现说明**：初稿是 `{path, slug, referrer}` + 204；实际只收 `slug`、返回计数（前端要用来显示），referrer 不做（无来源分析需求）。UV 用 Cookie 而非 `sha256(ip+盐)`。

### `GET /api/stats/overview?range=7d`（管理）
**未实现**。后台仪表盘直接服务端读 `data/stats.json`（`app/admin/(dash)/page.tsx` 里调 `lib/stats.ts`），不需要这个接口。真要给第三方看数据时再加。

---

## 5. 评论与留言

> ✅ **已实现（2026-12-25，M3.2）**。三件事与初稿不同，先看这里：
> ① 初稿的 `PATCH /api/comments/{id}` 与 `DELETE /api/comments/{id}` **合并成一个批量接口** `POST /api/comments/review`（审核台的典型动作是勾一堆一起通过，逐条发请求又慢又容易半途失败）；
> ② 路径参数从 `postSlug` 改成 `slug`；
> ③ **不收邮箱、不返回邮箱/Gravatar**，头像是由昵称哈希出的色相（前台用首字母 + `hsl()` 画）。
> ④ 留言板（FR-405）**没有独立接口**，复用本节的 `GET/POST`，`slug` 固定为保留值 `__guestbook__`（ADR-020）。

### `GET /api/comments?slug=closure-from-execution-context`
返回已通过评论的**二级树**（顶层 + `replies` 一层）：

```json
{
  "ok": true,
  "data": {
    "slug": "closure-from-execution-context",
    "total": 1,
    "tree": [
      {
        "comment": {
          "id": "c_my2nx8jqcolg", "parentId": null, "nickname": "测试读者",
          "html": "这里有 <code>code</code>、<strong>粗体</strong> 与 <a href=\"https://example.com/x\" rel=\"nofollow ugc noopener noreferrer\" target=\"_blank\">链接</a>",
          "createdAt": "2026-12-25T07:22:03.782Z", "hue": 340
        },
        "replies": []
      }
    ]
  }
}
```

- `html` 是服务端渲染好的安全 HTML（`renderCommentHtml`），**`content` 原文与 `visitorId` 不对外返回**。
- `total` = 顶层 + 回复的条数（不是树的长度）。
- 不存在的 slug（含草稿）→ 404 `NOT_FOUND`；缺 `slug` → 400。
- 读接口限流：120 次 / 分钟 / IP。

### `POST /api/comments`

```json
{
  "slug": "closure-from-execution-context",
  "nickname": "小林",
  "content": "写得很清楚，**谢谢**！",
  "parentId": "c_my2nx8jqcolg",
  "website": "",
  "renderedAt": 1766647200000
}
// 200
{ "ok": true, "data": { "status": "pending", "id": "c_my2nxg0kqk7x" } }
```

| 情况 | 返回 |
| --- | --- |
| 蜜罐 `website` 非空 / `now - renderedAt < 3000` / 缺 `renderedAt` / 客户端时钟超前 5 分钟 | **200 `{status:"pending", id:null, silent:true}`，不落库**（给机器人 4xx 等于告诉它换字段再来） |
| 关键词黑名单命中 | 400「正文里有被拦截的词，换个说法试试」 |
| 正文 `http(s)://` 超过 2 条 | 400「正文里链接太多了（最多 2 个），删掉几个再发」 |
| 昵称空 / > 20 字 / 含控制字符；正文 < 2 或 > 1000 字 | 400 + `fields` 逐字段提示 |
| 同访客 5 分钟内提交完全相同内容 | 400「这条评论你刚刚发过了，等作者审核就行」 |
| 同 IP 10 分钟 > 5 条 | 429 `RATE_LIMITED` + `retryAfterSec` |
| `parentId` 不指向同文章的已通过顶层评论 | **不报错，降级为顶层评论** |

- 写接口**不校验 CSRF**（没有会话就没有可保护的凭据），靠限流 + 反垃圾；首次提交会签发 `lumen_vid` Cookie（`httpOnly`）。
- 提交后不进入前台列表，前端提示「评论已提交，通过审核后就会出现在这里。」

### `POST /api/comments/review`（管理）

```json
{ "ids": ["c_my2nx8jqcolg", "c_my2nxg0kqk7x"], "action": "approve" }
// 200
{ "ok": true, "data": { "action": "approve", "changed": 2, "pending": 0 } }
```

- `action` ∈ `approve` / `reject` / `delete`；`ids` 去重后非空、≤ 100。
- 会话 + `x-csrf-token`（`guardApi`）；未登录 401，CSRF 不匹配 403。
- `delete` 会**级联**带走其下的回复（`reviewWithCascade`）；`reject` 不级联。
- `changed === 0` → 404（没有 id 命中）。
- 一个请求一次落盘，不做逐条提交。

### `GET /api/guestbook` ｜ `POST /api/guestbook`（**不实现，已并入 `/api/comments`**）

留言板（FR-405）**没有独立接口**：它复用 `GET/POST /api/comments`，把 `slug` 固定为保留值 `__guestbook__`（`lib/comments.ts` 的 `GUESTBOOK_SLUG`）。服务端准入判断是 `isOpenBoard(slug)` = 留言板保留 slug 或真有一篇已发布文章；防垃圾、限流 5 条/10 分钟、三态审核、级联删除与评论区完全一致。决策理由见 ADR-020，用法见 `docs/07` §11。

---

## 6. 订阅（**已实现**，2026-12-25 M3.3）

### `POST /api/subscribe`

```json
{ "email": "Me@Example.com", "source": "home", "website": "" }
// 200（三种 outcome）
{ "ok": true, "data": { "subscribed": true, "outcome": "created", "email": "me@example.com" } }
```

| 情况 | 返回 |
| --- | --- |
| 首次订阅 | 200 `outcome: "created"`（邮箱已 trim + 小写） |
| 同邮箱再次提交且 `active` | 200 `outcome: "exists"`（**不报 409**：同一人填两次不该看到红字，前端回执「已经在名单里了」） |
| 同邮箱曾退订 | 200 `outcome: "reactivated"`（把 `status` 改回 `active`，保留原 `createdAt`） |
| 邮箱格式非法 / 超 120 字 | 400 `BAD_REQUEST` + `fields.email`「邮箱格式看着不太对，检查一下？」 |
| 蜜罐 `website` 非空 | **200 假装 `created`，但不落库**，服务端 `console.warn` 记一次 |
| 同 IP 10 分钟 > 3 次 | 429 `RATE_LIMITED`「试得有点频繁，过几分钟再来」+ `retryAfterSec` |
| 名单满 5000 且全部 `active` | 200 `outcome: "exists"`（宁可丢新人，也不挤掉已表达意向的人） |

- `source` ∈ `home / footer / post / manual`，缺省 `unknown`，截断到 24 字；由服务端渲染时传入，不让前端猜 URL。
- 写接口不校验 CSRF，靠限流 + 蜜罐；**本期不发信**，所以没有 `token`、没有确认链接（ADR-021）。

### `GET /api/subscribe/confirm` ｜ `GET /api/subscribe/unsubscribe`（**未实现，本期不发信**）
double opt-in 的确认/退订链路。要做时新增 `confirmToken / confirmedAt` 字段与确认页，见 ADR-021 的"若将来接发信"。

### `GET /api/admin/subscribers?format=json|csv`（管理，**已实现**）

```json
// ?format=json（默认）
{ "ok": true, "data": { "summary": { "total": 3, "active": 2, "unsubscribed": 1, "bySource": { "home": 2 } },
  "items": [ { "email": "me@example.com", "source": "home", "status": "active", "createdAt": "…", "updatedAt": "…" } ] } }
```

- `items` 按 `createdAt` 倒序；`summary.bySource` **只统计 `active`**。
- `?format=csv` → `text/csv; charset=utf-8` + `Content-Disposition: attachment; filename="subscribers-YYYY-MM-DD.csv"`；列为 `email,source,status,createdAt,updatedAt`，带 UTF-8 BOM + CRLF + 全字段引号转义（Excel 直接打开不乱码）。
- 未登录 401（`guardApi`）；`/admin/subscribers` 页面未登录 307 跳登录。
- **导出后的第一封必须是确认信**：名单没有 double opt-in，不能当"已同意收信"的证据。

---

## 7. 媒体

### `POST /api/upload`（管理，`multipart/form-data`）
字段 `file`（客户端已压缩为 WebP/JPEG/PNG，≤ 8MB）
```json
{ "ok": true, "data": { "url": "/uploads/2026/12/a1b2c3d4.webp", "width": 1600, "height": 900, "bytes": 184320 } }
```
- 服务端读魔数校验；非法 → 400 `BAD_REQUEST`。
- 返回的 `url` 可直接写入 frontmatter `cover` 或正文。

### `GET /api/admin/media?page=1`（管理）
列出 `public/uploads` 下的文件（按时间倒序，含被引用次数）。

### `DELETE /api/admin/media?url=/uploads/...`（管理）
被文章引用时返回 409 并列出引用者。

---

## 8. 分类 / 标签 / 系列 / 友链 / 页面

| 接口 | 说明 |
| --- | --- |
| `GET /api/taxonomy` | `{ categories: [{name,count}], tags: [{name,count}] }` |
| `PATCH /api/admin/taxonomy` | `{ kind:"tag", from:"js", to:"JavaScript" }` 重命名/合并（批量改写文章 frontmatter） |
| `GET /api/series` | `[{ id, title, description, postCount, posts:[{slug,title,order}] }]` |
| `POST/PATCH/DELETE /api/admin/series` | 管理专栏元信息 |
| `GET /api/friends` | 按 `group` 分组 |
| `POST /api/admin/friends` ｜ `PATCH` ｜ `DELETE` | 管理友链（`name,url,avatar,description,group`） |
| `GET /api/pages/{slug}` ｜ `PATCH /api/pages/{slug}` | 独立页面读（公开）/ 写（管理） |

---

## 9. 设置与运维

### `GET /api/settings`（公开子集）
```json
{
  "ok": true, "data": {
    "title": "Lumen", "subtitle": "把想清楚的事写下来", "author": "…",
    "description": "…", "social": { "github": "…", "email": "…" },
    "themeColor": "#4F46E5", "footer": { "icp": "", "copyright": "CC BY-NC-SA 4.0" },
    "modules": { "featured": true, "tagCloud": true, "subscribe": true }
  }
}
```

### `PATCH /api/settings`（管理）
只接受白名单字段，写入 `data/settings.json` 并刷新缓存；`themeColor` 需为合法 hex。

> **状态（2026-12-25）**：本节是需求期设想。实际落地为 `GET` / `PUT` / `DELETE /api/settings`，**三个方法都要登录**（`PUT` 另需 CSRF），没有"公开子集"这一层 —— 站点名、标语等公开文案在服务端渲染时直接读 `lib/settings.ts`，不经过 HTTP。`DELETE` 是"删掉 `data/settings.json` 回出厂值"。以 §11.1 为准。

### `GET /api/health`
```json
{ "ok": true, "data": { "version": "1.0.0", "uptime": 3600, "dataWritable": true, "posts": 27, "lastBackupAt": "2026-12-23T03:00:00.000Z" } }
```

### `POST /api/admin/backup`（管理）
立即生成备份 → `{ "ok": true, "data": { "path": "backups/2026-12-23-1530", "bytes": 1843200 } }`

### `GET /api/admin/export?format=json`（管理）
全站导出（含 `schemaVersion`、posts、pages、comments、settings…）。

### `POST /api/admin/import`（管理）
接收导出 JSON；校验 `schemaVersion` → 备份当前数据 → 执行迁移与覆盖 → 返回差异摘要。

---

## 10. 中间件行为

（下面是设计初稿的设想；**实际实现没有 middleware**，守卫在页面 layout 与 Route Handler 里，见第 11 节与 ADR-013。）

| 场景 | 行为 |
| --- | --- |
| 任意请求 | 注入安全头、`x-request-id`，记录耗时 |
| `/admin/**` 未登录 | 302 → `/admin/login?next=...`（API 路径返回 401 JSON） |
| `/admin/login` 已登录 | 302 → `/admin` |
| `data/redirects.json` 命中 | 301 到新路径 |
| 静态资源 | 直接放行，附 `Cache-Control: public, max-age=31536000, immutable`（`/_next/static`、`/uploads/*` 按 hash 命名） |
| 未知路径 | 渲染 `not-found.tsx`，状态 404 |

---

## 11. 实现状态对照（2026-12-25，M4 + M3 口径）

本文档第 1–9 节是需求阶段的完整设想，**以能跑通的那部分为准**。下表是实际的落地情况，写代码或对接时照这张表来。

### 11.1 已实现并可用的接口

| 接口 | 方法 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| `/api/auth/setup` | POST / GET | 公开（POST 仅未初始化时） | POST 自定义第一个管理密码，写 `data/admin.json` 与 `data/.secret`。**模板默认走"登录即自动播种"**，所以这个接口通常用不到；想保留"首次访问自己设密码"的流程，设 `LUMEN_DISABLE_DEFAULT_PASSWORD=1`。GET 返回 `{ initialized, authenticated, username, csrfToken }`，与 `/api/auth/session` 等价 |
| `/api/auth/login` | POST | 公开 | 字段 `password`、`remember`；失败 5 次锁 5 分钟；**`data/admin.json` 不存在时先用 `LUMEN_ADMIN_PASSWORD` 或默认口令 `lumen-2026` 播种**（`lib/auth.ts` 的 `ensureAdminSeeded`），播种的默认口令会在 `admin.json` 里留 `isDefaultPassword: true`，后台据此挂改密警告 |
| `/api/auth/logout` | POST | 需 CSRF | 清 Cookie |
| `/api/auth/session` | GET | 公开 | `{ initialized, authenticated, username }` |
| `/api/auth/password` | POST | 已登录 + CSRF | 字段 `currentPassword`、`newPassword` |
| `/api/posts` | GET | 公开 | 分页列表；`?status=all` 需登录才能看到草稿 |
| `/api/posts` | POST | 已登录 + CSRF | 新建，body 见 11.2 |
| `/api/posts/{slug}` | GET / PATCH / DELETE | GET 登录可看草稿 | PATCH 允许改 slug（旧地址进重定向表）；DELETE 是软删除进 `data/trash/` |
| `/api/posts/preview` | POST | 已登录 + CSRF | 服务端跑完整渲染管线，返回 `{ html, toc, words, minutes, renderMs }` |
| `/api/upload` | GET | 已登录 | 媒体库列表 `{ items: [{ name, url, size, uploadedAt }] }` |
| `/api/upload` | POST | 已登录 + CSRF | `multipart/form-data`，字段 `file`；8MB 上限 + 魔数校验 |
| `/api/media` | DELETE | 已登录 + CSRF | `?path=/uploads/202612/xxx.png`，物理删除 |
| `/api/reactions` | GET / POST | 公开（无 CSRF） | `?slug=` 读三类计数与"我点过哪些"；POST `{ slug, type }` 切换（点过就取消），幂等靠访客 Cookie；按 IP 限流 |
| `/api/views` | POST | 公开（无 CSRF） | `{ slug }` 记一次浏览，`lumen_vid` Cookie 去重 UV；每 IP 每分钟 30 次 |
| `/api/comments` | GET | 公开 | `?slug=`，返回已通过的两级树；读限流 120 次/分钟 |
| `/api/comments` | POST | 公开（无 CSRF） | 提交评论，写限流 5 条/10 分钟 + 4 类反垃圾；见第 5 节 |
| `/api/comments/review` | POST | 已登录 + CSRF | 批量 `approve` / `reject` / `delete`（删除级联）；留言板也在这一台审 |
| `/api/subscribe` | POST | 公开（无 CSRF） | 邮箱订阅：限流 3 次/10 分钟 + 蜜罐 + 归一化去重；`outcome` = `created` / `reactivated` / `exists` |
| `/api/admin/subscribers` | GET | 已登录 | `?format=json`（summary + 按时间倒序的 items）/ `?format=csv`（带 BOM 的附件） |
| `/api/settings` | GET / PUT / DELETE | 全部需登录（PUT 另需 CSRF） | GET 返回「当前生效值 + 后台存过的值 + 是否被改过」；PUT 覆盖保存，空字段即回出厂值；DELETE 删掉 `data/settings.json` 回出厂值 |
| `/uploads/{月份}/{文件名}` | GET | 公开 | 读盘返回上传物，`immutable` 长缓存（见 ADR-015） |
| `/api/health` | GET | 公开（无 CSRF） | 健康检查。返回 `{ ok, data: { status: 'ok'\|'degraded', version, uptimeSec, startedAt, dataWritable, dataDir: 'external'\|'default', counts: { posts, pendingComments, subscribers }, lastBackupAt } }`。`dataWritable` 是**真写一个探针文件**判定的（`fs.access` 在只读挂载上对 root 会骗人）；不回显绝对路径。`force-dynamic`，不缓存 |
| `/og` | GET | 公开 | 站点社交卡片，1200×630 PNG（构建期静态化）。`Cache-Control: public, max-age=0, s-maxage=31536000, immutable` |
| `/og/{slug}` | GET | 公开 | 每篇文章的卡片，`generateStaticParams` 在构建期为每篇已发布文章出一张；草稿没有卡（与"草稿在公开路由上等于不存在"同一条规则）。中文字形来自 `assets/fonts/NotoSansSC-Bold-subset.ttf`，删掉则自动退回拉丁占位 |

### 11.2 文章写入 body（POST / PATCH 共用）

```json
{
  "title": "标题（必填，≤120 字）",
  "slug": "url-friendly-slug（可选，留空按标题生成；改它=旧地址重定向）",
  "summary": "摘要（可空，空则截取正文前 120 字）",
  "content": "Markdown 正文",
  "categories": ["技术"],
  "tags": ["CSS", "工程"],
  "series": "深入 JavaScript 或 null",
  "seriesOrder": 1,
  "cover": "/uploads/202612/xxx.png 或 null",
  "coverAlt": "封面替代文字",
  "status": "draft | published | scheduled | archived",
  "publishedAt": "ISO 时间字符串或 null",
  "featured": false,
  "pinned": false,
  "lang": "zh | en"
}
```

PATCH 是**局部更新**：没提交的字段沿用原值，避免"只改个标题把标签清空"。slug 冲突返回 409 且 `fields.slug` 带提示。

### 11.3 与初稿的偏差

| 初稿 | 实际 | 原因 |
| --- | --- | --- |
| `POST /api/posts/{slug}/publish`、`/unpublish` | 没有独立接口，用 `PATCH {"status":"published"}` | 少两个路由，语义一样 |
| `PATCH /api/settings` | `PUT /api/settings`（整体覆盖 + 空值回退默认） | 字段少且都可清空，整存更直观 |
| `GET /api/admin/media`、`DELETE /api/admin/media` | `GET /api/upload`、`DELETE /api/media` | 收敛到两个路由 |
| `GET /api/search` | 未做。搜索是构建期索引 `/search-index.json` + 服务端渲染 `/search?q=` | 无原生依赖、无运行时索引重建 |
| `/api/reactions`、`/api/views` | **已实现**（2026-12-25）：`POST /api/reactions`、`GET /api/reactions`、`POST /api/views` | — |
| `/api/stats/overview` | 未做。仪表盘直接读 `data/stats.json` | 对外开放数据时再说 |
| `/api/comments` 系列 | **已实现**（2026-12-25）：`GET/POST /api/comments`、`POST /api/comments/review`；审核合并为批量接口 | 逐条 `PATCH` 又慢又容易半途失败；`/api/guestbook` 决定**不单独做**，留言板复用 `/api/comments` + 保留 slug `__guestbook__`（ADR-020） |
| `/api/subscribe` 系列 | **已实现**（2026-12-25）：`POST /api/subscribe`、`GET /api/admin/subscribers`；确认/退订链接**没做**（本期不发信） | 收邮箱与导出是本机动作，不需要发信通道；double opt-in 留给接发信时再补（ADR-021） |
| `/api/taxonomy`、`/api/series`、`/api/friends`、`/api/pages` | 未做。分类/标签/专栏是构建期从 content 聚合，没有写接口 | 它们由文章 frontmatter 推导，不单独存 |
| `/api/health`、`/api/admin/{backup,export,import}` | 未做。备份走 `scripts/backup.mjs` | 运维动作留在命令行更安全 |
| 中间件统一守卫 | 页面 layout + Route Handler 各自守卫（ADR-013） | Next 15→16 的 `middleware`→`proxy` 变更不想现在吃 |
| `data/redirects.json` 命中 → 301 | 在 `/posts/[slug]` 页面里 `permanentRedirect`（308） | 只影响文章页，不需要中间件 |

### 11.4 尚未实现的接口（本文第 1–9 节里出现过的，现在都不存在）

| 接口 | 现在怎么替代 | 什么时候需要 |
| --- | --- | --- |
| `PATCH /api/comments/{id}`、`DELETE /api/comments/{id}` | 合并为 `POST /api/comments/review { ids, action }`，一次落盘 | 批量勾选是审核台的主要用法 |
| `POST /api/guestbook` | **不做**：留言板复用 `POST /api/comments`，`slug` 固定 `__guestbook__` | 已以更省代码的方式完成（FR-405，ADR-020） |
| `DELETE /api/reactions`、`GET /api/stats/overview` | 取消反应走 `POST` 的 toggle；仪表盘直接读 `data/stats.json`，不需要查询接口 | 不打算做 |
| `GET /api/subscribe/confirm`、`GET /api/subscribe/unsubscribe` | 没有确认/退订链接：本期不发信，退订靠作者手工改 `status` | 接发信通道时（ADR-021） |
| `/api/friends`（增删改查） | 没有友链。导航里也没有 `/links` | 未排期（FR-406） |
| `PATCH /api/taxonomy`（标签/分类重命名、合并） | 只能手改 `content/posts/*.md` 的 frontmatter | M5（FR-608） |
| `POST /api/admin/backup`、`GET /api/admin/export`、`POST /api/admin/import` | 命令行 `npm run backup`（打 `content/` + `data/`，排除会话密钥 `.secret`；导入靠解压回原位） | M5（FR-611） |
| `GET /api/health` | 请求 `/` 看是否 200 | M5（部署前） |
| `GET /api/search` | 不存在，也不需要：`/search-index.json`（构建期）+ `/search?q=`（服务端渲染） | 不做 |
| `/api/pages`（独立页 CRUD） | `content/pages/{about,projects}.md` 构建期读取 | 不做 |
| `/api/auth/[...]` 里的 `GET /api/auth/me` 之类 | 统一用 `GET /api/auth/session` | — |

> 判据很简单：**`app/api` 下现在有 18 个 `route.ts`**（第十一轮新增 `health`，M3.3 的 `subscribe` 与 `admin/subscribers` 早已计入），上面这些一个都不在里面。`app/` 其它位置另有 6 个 `route.ts`（`rss.xml`、`atom.xml`、`search-index.json`、`uploads/[...path]`、`og`、`og/[slug]`），不算 API 层。对接时以 §11.1 为准，别看第 1–9 节的示例去猜。

