# 06 · 在 VSCode 里运行、调试、跑测试与停止

> 适用对象：本机（Windows 11）自己动手跑这个博客的人。
> 本文所有命令都在 **PowerShell** 里执行，工作目录为 `D:\Class\Blog\LumenBlog`。
> 项目里的 `.vscode/` 已经配好，打开文件夹就能用，不必自己写 json。

## 准备：这台机器得先有 Node.js

先在新终端里敲：

```powershell
node -v
npm -v
```

两条都打出**版本号**（例如 `v26.15.1` / `11.21.3`）就跳过本节。
如果报 `无法将"npm"项识别为 cmdlet…`（`CommandNotFoundException`），说明本机没装 Node，项目源码没问题。

装法（本机已用这条装好 v26.15.1 LTS）：

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

装完要做一件关键的事：**把所有 VSCode 窗口全部关掉，再重新打开**。
因为 VSCode 的终端继承的是 VSCode 启动那一刻的环境变量，`PATH` 是安装时才写进系统的，不重开就读不到，还会继续报同样的错。

重开后仍然找不到，就在那个终端里临时补一次（只对当前窗口有效）：

```powershell
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
npm -v
```

> 顺带说明：项目里的 `node_modules/` 是在别的 Node 版本下装的，但 `.bin` 里的启动脚本用的是 `PATH` 中的 `node`，不绑定绝对路径，所以换 Node 版本后**不需要重新 `npm ci`**，直接 `npm run dev` 即可。若真遇到某个依赖报 ABI 不兼容，再删掉 `node_modules` 重装。

## 准备二：npm 报「因为在此系统上禁止运行脚本」

症状（Node 明明装了也会出现）：

```
npm : 无法加载文件 C:\Program Files\nodejs\npm.ps1，因为在此系统上禁止运行脚本。
    + FullyQualifiedErrorId : UnauthorizedAccess
```

原因：在 PowerShell 里敲 `npm`，实际被解析成 `npm.ps1` 这个**脚本**；而 Windows 客户端的默认执行策略是 `Restricted`（禁止运行任何脚本），所以脚本还没开始跑就被安全策略拦下了。跟 Node 安装、跟项目都无关。

三条路，挑一条：

### A. 放开当前用户的执行策略（推荐，一次到位）

在**你自己的**终端里执行（不需要管理员）：

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

问「是否要更改执行策略?」时输入 `Y` 回车。`RemoteSigned` 是微软给客户端推荐的默认安全级别：本地写的脚本能跑，从网上下载的必须有签名 —— 不是把安全关掉。

⚠️ 设完必须**开一个新终端窗口**（当前那个进程在启动时就已经定下策略了，改完不会热生效）。之后 `npm run dev`、`npm ci`、`npx` 都正常。

### B. 不改任何设置，改用 npm.cmd

```powershell
npm.cmd run dev
npm.cmd run build
```

`npm.cmd` 是批处理文件，不经过 PowerShell 的脚本策略。缺点：每次多敲 `.cmd`，`npx` 同理要写 `npx.cmd`。

### C. 把 VSCode 的默认终端换成 Command Prompt

`Ctrl+Shift+P` → `Terminal: Select Default Profile` → 选 `Command Prompt` → 关掉终端重开。cmd 里 `npm run dev` 正常，也不用动执行策略。

### 本项目已经绕开了这个问题

`.vscode/` 里的 F5 配置和 `Ctrl+Shift+B` 任务**全部改成 `node <入口脚本>` 直调**，不再经过 npm：

| 操作 | 实际执行 |
| --- | --- |
| `Ctrl+Shift+B`（dev） | `node node_modules/next/dist/bin/next dev` |
| 任务 build / start | `node node_modules/next/dist/bin/next build` / `start` |
| 任务 typecheck | `node node_modules/typescript/bin/tsc --noEmit` |
| F5 配置 ① ② | 同上，`node` 直接拉起 next |

`node.exe` 是可执行文件，不受执行策略限制，所以**即使你一条策略都不改，按 F5 或 `Ctrl+Shift+B` 也能跑起来**。只有在终端里手敲 `npm run dev` 才需要 A 或 B。

## 0. 三条命令，先记住这个

| 我要干什么 | 命令 | 地址 | 改了代码会生效吗 |
| --- | --- | --- | --- |
| 边写边看（开发模式） | `npm run dev` | http://localhost:3000 | 会，存盘即热更新 |
| 看"上线后的样子" | `npm run build` → `npm run start` | http://localhost:3000 | 不会，只有构建时的那一刻 |
| 只查类型错误 | `npm run typecheck` | — | — |
| 跑单元测试 | `npm run test` | — | 不需要起服务，1.5 秒 |
| 跑浏览器端到端 | `npm run test:e2e` | 自动用 3055 | 需要先 `npm run build` |
| 交活前一次跑完 lint + 类型 + 单测 + 构建 | `npm run check` | — | — |

**最常用的是第一行。** 第二行的 `build` 产物是"冻结"的：你之后改任何 `.tsx` / `.md`，页面都不会变，必须重新 `build`。所以：

- 写字、调样式、改逻辑 → `npm run dev`
- 验收、截图、给别人看 → `npm run build` + `npm run start`

## 1. 在 VSCode 里跑起来

### 方式 A：终端（最直接）

1. VSCode 里 `文件 → 打开文件夹`，选 `D:\Class\Blog\LumenBlog`（**必须是这个文件夹本身，不要选上一层**，否则 Next 找不到项目）。
2. `` Ctrl+` `` 打开终端，确认提示符是 `PS D:\Class\Blog\LumenBlog>`。
3. 输入 `npm run dev`，等到出现：

```
   ▲ Next.js 15.5.31
   - Local:        http://localhost:3000
 ✓ Ready in 2.1s
```

4. `Ctrl + 单击` 那个网址，或自己开浏览器访问 http://localhost:3000 。

第一次跑会多等几秒（编译），之后就是秒级。

### 方式 B：任务（一键，不用敲命令）

已经写好 `.vscode/tasks.json`：

- `Ctrl + Shift + B`：直接启动 `npm run dev`（默认构建任务就是它）。
- `Ctrl + Shift + P` → 输入 `Run Task` → 可以挑 `build` / `start` / `typecheck` / `new-post` / `backup`。

### 方式 C：F5（跑起来的同时挂上调试器）

见下一节。

## 2. 调试（断点）

### 2.1 先理解一个坑：Next 15 的 dev 是"两个进程"

`npm run dev` 看起来是一条命令，实际进程是这样：

```
node next dev          ← 父进程：CLI、编译、watch 文件
  └─ start-server.js   ← 子进程：真正接收请求、跑 Server Component 渲染
```

**你的页面代码跑在子进程里。** 如果只给父进程加 `--inspect=9229`，子进程会去抢同一个端口然后失败，终端里会出现这样一行：

```
Starting inspector on 127.0.0.1:9229 failed: address already in use
the --inspect option was detected, the Next.js router server should be inspected at 9230.
```

结果就是：**断点变成空心灰圈，永远不停**。这是本项目实测踩到的，不是配置写错。

正确做法是让 VSCode 自动接管子进程 —— 也就是下面配置里的 `"autoAttachChildProcesses": true`。

### 2.2 已经配好的四条（`.vscode/launch.json`）

按 `F5` 或打开左侧「运行和调试」，左上角下拉框里选：

| 配置 | 用途 | 断点能停在哪 |
| --- | --- | --- |
| ① Next dev（服务端调试，含子进程） | **日常首选**，一条命令带起服务 + 调试 | `app/**`、`lib/**`、`features/**` 里的服务端代码 |
| ② Next dev（服务端调试 + 自动开页面） | 同上，额外自动帮你打开浏览器 | 同上 |
| ③ 浏览器端（Chrome / Edge） | 调客户端交互 | `"use client"` 组件、事件处理、`useEffect` |
| ④ 附加到已运行的服务端（9229） | 服务已在终端里跑着，想临时贴上去 | 同上，但要求启动时带了 `--inspect=9229` |

用 ① 或 ② 起来后，**怎么看调上了没**：

- 「运行和调试」侧栏的「已附加」列表里应该出现 **两条** 进程记录（父 + 子）；
- 终端会打印 `Debugger attached.`；
- 在 `app/(site)/page.tsx` 的组件函数体里点一下行号左侧打红点，然后刷新页面 —— 应该停住。

### 2.3 断点该打在哪、不该打在哪

能停：

- `app/**/page.tsx`、`layout.tsx` 里的异步组件函数（服务端）
- `app/**/route.ts` 的 `GET/POST`（如 `/search-index.json`、`/rss.xml`）
- `features/posts/service.ts`、`repository.ts`（文章读取、相关文章、归档聚合）
- `lib/markdown.ts`（Markdown → HTML 管线的每一步）

停不住，别在这浪费时间：

- 标了 `"use client"` 的组件（`Header`、`ThemeToggle`、`SearchDialog`、`Toc`…）→ 它们在浏览器里执行，用配置 ③ 或直接 F12
- CSS 文件、`.md` 内容文件 → 没有可执行代码
- `node_modules` 内部 → 配置里已 `skipFiles` 跳过，想进去得手动改配置

### 2.4 只想看控制台输出？

服务端的 `console.log` 打印在**跑 dev 的那个终端**里；浏览器的 `console.log` 打在 F12 控制台里。两处不是同一个地方，别找错。

## 3. 停止

### 3.1 正常停

在跑 dev 的那个终端里按 **`Ctrl + C`**。如果它问 `终止批处理操作吗(Y/N)?`，输入 `Y` 回车。按一次没反应就再按一次。

### 3.2 终端关了 / Ctrl+C 没停掉（端口被占）

这是最常见的"卡住"：终端窗口关了，进程还在后台占着 3000，再跑 dev 就报 `Port 3000 is in use`。

先看谁占着：

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalPort, OwningProcess
```

确认是自己那个 node 后，按端口杀掉（不用记 PID）：

```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

`stop` / `Ctrl+C` 之后端口一般会释放；如果端口换成 `3055`、`3001` 就改数字。

### 3.3 一把清掉所有 node（谨慎）

```powershell
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
```

⚠️ 这会杀掉**本机所有** node 进程，包括别的项目、别的工具（比如某些编辑器插件）。只有在 3.2 那条解决不了时才用。

## 4. 五个容易踩的坑

1. **`next dev` 卡在 `✓ Starting...`，永远刷不出 `Ready in`。**（本机真实踩过，2026-12-24）

   症状很有欺骗性：进程活着、3000 端口在监听、日志里一个错都没有，但浏览器一直转圈到超时。看起来像"服务起来了但页面打不开"，其实是**根本没启动完成**。

   原因：`.next/` 里是 `next build` 留下的生产产物，或者后台还有个 `next start` 在跑，两者抢同一个目录 —— dev 要清理/重建 `.next` 时被卡住，就永远停在 Starting。实测：卡住时 90 秒都不 Ready；把 `.next` 删掉后 **12.2 秒 Ready**，日志一切正常。

   修复，三步顺序别换：

   ```powershell
   # 1. 停掉占着 3000 / 3055 的服务
   Get-NetTCPConnection -LocalPort 3000,3055 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }

   # 2. 删掉被污染的构建目录（删了不影响源码，dev/build 会自己重建）
   Remove-Item .next -Recurse -Force

   # 3. 重新跑 dev，10–15 秒内应该 Ready
   node node_modules/next/dist/bin/next dev
   ```

   **一句话记住：`dev` 和 `build`+`start` 不要同时开。** 切到生产形态前先停 dev，切回开发前先停 start。

2. **`dev` 和 `build`/`start` 共用 `.next/`，来回切会互相破坏。**
   跑过 `npm run dev` 之后直接 `npm run start`，可能起不来或页面样式全丢（`.next` 已是开发产物）；反过来，`build` 完之后直接 `dev`，就是上一条的 Starting 卡死。要换形态就先停进程，必要时删 `.next` 让它重建。

3. **端口被占。**
   Next 会自动换到 3001、3002…，注意看终端那一行 `- Local:` 到底是多少，别对着旧地址刷新。

4. **改了 `.md` 但页面没变。**
   先刷新一次浏览器（dev 下每次请求会重新读文件）；还不变就重启 dev。改 `.env*.local`、`next.config.ts`、`package.json` 则**必须**重启。
   另外注意：如果你改的是 `data/settings.json`、上传了图片这类**运行期数据**，那跟 dev/start 无关，刷新就好。

5. **dev 左下角那个红色 `1 Issue`：多半是 dev 工具的噪音，不是你的 bug。**（2026-12-24 实测确认）

   症状：页面功能完全正常，但左下角挂着红色徽标，点开 `Open issues overlay` 会看到

   > A tree hydrated but some attributes of the server rendered HTML didn't match the client properties.

   把 diff 往下翻，被标成「服务端有、客户端没有」的属性**清一色是 `data-inspector-id`**，组件栈还会指到 `<RootLayout>`、`<SiteLayout>`、`<Header>` 这一路。

   原因：Next 15 的 dev overlay 会给服务端输出的 HTML 打上 `data-inspector-id`（用于在浏览器里点元素跳到源码），客户端首帧并不知道这些额外属性，于是 React 报"属性不一致"。

   判断它是不是真 bug，看两件事：

   | 检查 | 结论 |
   | --- | --- |
   | diff 里除了 `data-inspector-id` 还有别的差异（`aria-*`、`style`、文本内容） | **是真 bug**，去查那个组件 |
   | 只有 `data-inspector-id`（或只有 `hidden` 之类的空属性） | dev 噪音，忽略 |

   实证：同一份代码 `next build` + `next start` 之后打开首页，浏览器 console 的 `error` 条目是 **0 条**；把当时新加的页脚组件临时摘掉再刷新，徽标照样显示 `1 Issue` —— 说明与业务代码无关，生产构建里也不会出现。这个徽标只在 `next dev` 下存在，不想看就点它收起。

## 5. 一页速查

```powershell
# 进入项目
cd D:\Class\Blog\LumenBlog

# 开发（改代码立刻生效）
npm run dev                      # 执行策略禁脚本时用：npm.cmd run dev

# 类型检查
npm run typecheck

# 代码规范检查（ESLint，别和 typecheck 混为一谈：它查的是"能跑但不该这么写"）
npm run lint

# 三连：交活/上线前跑一次（lint → 类型 → 单测 → 构建）
npm run check

# 单元测试（193 例，不需要起服务）
npm run test
npm run test:watch               # 边改边跑

# 端到端（要先有生产构建：npm run build）
npm run test:e2e
npx playwright test -g "404"     # 只跑某一条
npx playwright test --ui         # 图形界面逐条回放

# 生产构建 + 本地预览
npm run build
npm run start

# 新写一篇草稿（生成 content/posts/xxx.md）
npm run new

# 全站备份 content/ + data/（输出到 backups/lumen-*.zip，不含 .secret）
npm run backup

# 停：终端里 Ctrl+C；不行就按端口杀
Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }

# dev 卡在 "Starting..." 不 Ready 时的救命三连
Get-NetTCPConnection -LocalPort 3000,3055 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
Remove-Item .next -Recurse -Force
npm run dev
```

VSCode 快捷键：`F5` 调试启动 / `Ctrl+Shift+B` 跑默认任务 / `Ctrl+Shift+P` 命令面板 / `` Ctrl+` `` 开关终端。

### F5 起来之后，确认这三件事

1. 终端最后一行是 **`✓ Ready in XXXXms`** —— 只有 `✓ Starting...` 就是卡住了，按上面的救命三连处理。
2. `- Local:` 后面的地址是 `http://localhost:3000`（被占用时会变成 3001，认准日志里那个）。
3. 浏览器打开那个地址，首页能出内容；打不开但端口在监听，多半还是 `.next` 的问题。

## 6. 跑测试（单元 + E2E）

项目里有三层自动化测试，命令和前置条件不一样，容易混。

| 层 | 命令 | 前置要求 | 耗时 | 数量 |
| --- | --- | --- | --- | --- |
| 单元（Vitest） | `npm run test` | 无，不需要起服务 | ~1.8s | 12 文件 / 193 例 |
| 端到端（Playwright） | `npm run test:e2e` | **必须先 `npm run build`** | ~15s | 48 条（smoke 10 + api 34 + axe 4） |
| 只想跑接口那层 | `npx playwright test tests/e2e/api.spec.ts` | 同上 | ~4s | 34 条（其中 4 条需口令，见下） |

**接口集成测试里有 4 条需要后台口令**（CSRF 组），口令不能写进仓库，用环境变量注入；不设就自动 skip，所以默认永远能跑绿：

```powershell
$env:LUMEN_TEST_PASSWORD='你的后台口令'
npm run test:e2e
```

`api.spec.ts` 会临时写 `data/comments.json` 与 `data/subscribers.json`，但它自己 `beforeAll` 备份、`afterAll` 还原 —— 跑测试不会弄丢你真实的评论和订阅名单。它还自带一个坑的解法：限流窗口在**服务进程内存**里，而 `reuseExistingServer` 会复用同一个进程，所以假 IP 必须每次随机取，写死了就会"单独跑全绿、紧接着跑整套变红"。

### 6.1 单元测试

```powershell
npm run test          # 跑一遍就退出
npm run test:watch    # 改了文件自动重跑，按 q 退出
```

覆盖的是纯逻辑与静态约定，共 12 个文件 193 例：`lib/markdown.ts`（12 例）、`lib/search.ts`（18 例）、`lib/fs-store.ts`（17 例）、`lib/stats.ts`（25 例）、`lib/comments.ts`（50 例，含留言板 3 例与回复层级 3 例）、`lib/subscribers.ts`（19 例）、`lib/rate-limit.ts`（5 例）、`lib/visitor.ts`（3 例）、`lib/date.ts`（15 例）、`lib/auth.ts`（12 例，默认口令播种 / 改密后清除标记 / scrypt 往返 / 强度规则）、`tests/unit/css-tokens.test.ts`（3 例）、`tests/unit/pwa.test.ts`（14 例，manifest 字段 / 图标真实尺寸 / SW 的 5 条不变量）。选的都是"改了看不出来、坏了很难查"的地方 —— 比如并发写 JSON 会不会丢更新、中文搜"闭包"能不能命中、代码块行数标记对不对、评论渲染会不会被 `<img onerror>` 穿过去、订阅满员时会不会把新人挤进来、默认口令改完之后标记有没有清掉。

最后那个 `css-tokens` 是纯静态检查：扫全部源码 CSS 里的 `var(--x)`，核对每个变量是不是真的有定义。**CSS 自定义属性拼错不会报错，只会静默变成 `0`** —— 这个项目就踩过一次（`--sp-5` 漏定义，评论表单的 `padding` 直接归零）。由 JS 在运行时写进 inline style 的变量（shiki 双主题、封面渐变、评论头像色相）在白名单里，不算缺失。

写新测试时注意两点：

- `tsconfig.json` 的 `include` 覆盖 `tests/**`，所以测试文件也会被 `npm run typecheck` 检查。**每个文件显式 `import { describe, expect, it } from 'vitest'`**，不要依赖 globals（配置里没开）。
- 断言 HTML 时要知道：`rehype-stringify` 输出的是数字实体 `&#x3C;`，不是 `&lt;`。想断言"HTML 被转义了"，用 `&#x3C;script` 而不是 `&lt;script`，否则会误判成失败。

### 6.2 端到端测试

E2E 跑的是**生产构建**，不是 dev：

```powershell
# 1. 先停掉 dev（dev 和 E2E 抢同一个 .next）
Get-NetTCPConnection -LocalPort 3000,3055 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }

# 2. 构建
npm run build

# 3. 跑 E2E（会自己在 3055 起 next start，跑完自动关）
npm run test:e2e
```

配置里已经处理好的几件事，不用你操心：

- **复用本机 Chrome**（`channel: 'chrome'`），不会去下载 Playwright 自带的 Chromium —— 网络不稳时这是最容易失败的一步，已经绕开了。
- **端口固定在 3055**，不跟 dev 的 3000 打架；若 3055 已有服务在跑会直接复用（`reuseExistingServer: true`）。
- **串行执行**（`workers: 1`），因为用例会改剪贴板、共用同一份 `data/`。

48 条用例分三个文件，各管一件事：

- **`smoke.spec.ts`（10 条）** 读者侧最怕坏的地方：首页能开、搜索"闭包"能命中并高亮、文章页目录/行号/点标题能复制永久链接、未登录进后台会被送到登录页、不存在的文章返回 404、留言板能提交前先禁用按钮、首页订阅填了邮箱才可点（蜜罐 `tabIndex=-1`）、列表页码填 0/999/abc 都不炸、切深色后刷新仍记得。
- **`api.spec.ts`（34 条）** 不该进来的进不来：8 个写接口未登录 401、6 个后台页面未登录跳登录、CSRF 三处一致（缺头/头错/头对）、评论第 6 条与订阅第 4 次 429、换 IP 立刻放行、缺字段带 `fields`、草稿与不存在 slug 都是 404、`too-fast` 静默不落库、同内容二次提交 400、订阅大小写归一/坏邮箱/蜜罐、公开接口不泄露草稿与 `visitorId`。
- **`a11y.spec.ts`（4 条）** axe 扫描：首页 / 文章页 / 留言板 / 搜索页，只拦 `critical` 与 `serious`。

axe 那 4 条第一次跑是**全红**的，抓到的都是真问题，值得记下来当例子：

| 规则 | 命中 | 真因 | 修法 |
| --- | --- | --- | --- |
| `color-contrast` | 15 个节点 | `--text-faint: #8a8f98` 对暖白底只有 **3.11:1**（要 4.5:1），首个命中是 11.2px 的站点中文名 | 浅色改 `#666b74`（三种底色下 4.79–5.36），深色 `#6b7078` → `#7e848e` |
| `label-content-name-mismatch` | 1 个节点 | 搜索按钮 `aria-label="搜索文章"` 与可见文字「搜索 ⌘K」不一致 | **删掉 `aria-label`**，让内容自己当可访问名（给 `<kbd>` 加 `aria-hidden` 没用，axe 仍把它算作可见文本） |
| `color-contrast` | 1 个节点（第二轮） | 搜索页 `.mark` 用 `color: inherit`，灰字压在半透明紫底上只有 4.3:1 | 改 `color: var(--text)` |

后台写路径（登录 → 发文 → 发布）**故意不测**：那需要 `data/admin.json` 里的口令，口令进测试文件或仓库都不合适。真要自动化，做法是加一个 `.env.test` 注入测试专用口令 —— 目前没做。

失败时怎么看：

```powershell
# 失败快照（含 DOM 快照与截图）：test-results/
# HTML 报告：playwright-report/index.html
npx playwright show-report
```

`test-results/`、`playwright-report/` 已进 `.gitignore`。

### 6.3 一个必须记住的坑：`loading.tsx` 会让 404 变成 200

这个坑是被 E2E 抓出来的，真实发生过：`/posts/不存在的 slug` 返回 **200**，页面显示的是"文章不存在"，但状态码是 200 —— 搜索引擎会当成正常页面收录（soft 404）。

原因：`app/(site)/posts/loading.tsx` 是**段级**文件，它给整个 `/posts` 段（包括 `/posts/[slug]`）套了一层 React Suspense 边界。页面 shell 先以 200 流式发出，之后 `notFound()` 再也没法改状态码了。

修法：把列表页放进路由组 `app/(site)/posts/(list)/`，`loading.tsx` 跟着进去，骨架屏只作用于 `/posts` 本身；`/posts/[slug]` 与它平级，不再继承。`/tags/[tag]` 同理，直接没加 `loading.tsx`。

**规则**：哪个路由会调用 `notFound()`，它和它的所有父段都不能有 `loading.tsx`。文章页是 SSG、导航本来就快，不需要骨架屏。

## 7. PWA 在本地怎么验（Service Worker）

SW **只在 production 生效**（`npm run dev` 下不注册），所以验 PWA 必须先 build：

```powershell
npm run build
npm start -- -p 3055           # 或 node node_modules/next/dist/bin/next start -p 3055
```

然后在 Chrome 打开 `http://localhost:3055`（`localhost` 视为安全上下文，SW 允许注册），按 F12：

| 想看什么 | 在哪看 |
| --- | --- |
| SW 有没有注册、状态是不是 `activated` | DevTools → Application → Service Workers |
| 三个缓存桶分别存了什么 | Application → Cache Storage → `lumen-static-v1` / `lumen-pages-v1` / `lumen-images-v1` |
| manifest 有没有被正确解析 | Application → Manifest（会显示图标、名字与安装按钮） |
| 断网效果 | Application → Service Workers 勾 **Offline**，再刷新页面 |
| 彻底清掉重来 | Application → Storage → **Clear site data**（或 Cache Storage 里手动删桶） |

**验的顺序**（漏一步会得出错误结论）：

1. 首次打开 → 等 SW 变 `activated`（首次安装**不会**接管当前页，这是故意的，见 ADR-022）。
2. 刷新一次 → `Service Workers` 面板里 "clients" 应出现这个页面。
3. 打开一篇**没看过**的文章 → 让页面缓存写入。
4. 勾 Offline → 重开那篇文章：应 **200 且正文完整**；打开没访问过的页面：应落到 `/offline`。
5. 勾 Offline 时访问 `/admin`：**不该**看到任何后台内容（`/api` 与 `/admin` 是排除项）。

**改缓存策略之后**：`public/sw.js` 顶部的 `VERSION` 必须跟着改（`v1` → `v2`），否则老缓存清不掉、读者会一直走旧策略。改完 `npm run build`，再在 Application 面板点 **Update**（或 Clear site data）重测。

**图标**：`app/icon.svg` 改了 favicon 后跑 `npm run icons`，会把 `public/icons/` 下四张 PNG 一起重出（192 / 512 / maskable-512 / apple-touch-180）。不跑的话浏览器标签换了、手机主屏还是旧图标。

## 8. git 与 CI

仓库已经是 git 仓库（`main` 分支，首次提交 `ea5826d`）。你 clone 到自己的机器后，首次提交号会和你看到的不一样 —— 这是正常的：2026-12-25 为清除早期提交里的真实身份信息重写过历史，旧 SHA 已全部作废（详见 `docs/08` 的「历史重写」一行）。VSCode 左侧的「源代码管理」面板可以直接用，也可以在终端敲：

```powershell
git status                      # 改了什么
git add -A
git commit -m "feat: xxx"
git log --oneline -5            # 看最近几次
```

**换成你自己的仓库**（模板自带 `origin` 指向模板作者，先摘掉）：

```powershell
git remote remove origin
# 在 GitHub 网页上建一个空仓库（不勾 README / .gitignore / LICENSE）
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

推上去之后打开仓库的 **Actions** 页，会看到两个 job：`quality`（lint → typecheck → test → build，约 1 分钟）与 `e2e`（装 Chromium → build → 53 条，约 2 分钟）。想真跑那 4 条 CSRF 用例，在仓库 Settings → Secrets 里加 `LUMEN_TEST_PASSWORD`（值为你的后台密码）。

| 现象 | 原因 |
| --- | --- |
| `e2e` job 里 4 条 CSRF 显示 skipped | 正常：`LUMEN_TEST_PASSWORD` 没配。要跑它们得在仓库 Settings → Secrets 里加，但还需要有 `data/admin.json`，而 `data/` 不进库 |
| `e2e` 全绿但本地跑不过 | 本地 `channel: 'chrome'` 用的是你机器上的 Chrome，CI 用的是自带 Chromium。版本不同偶尔有差异 |
| push 被拒（`rejected`） | 远端有 CI 不知道的提交，先 `git pull --rebase` 再推 |

**别把 `data/` 提交上去**：里面是管理员口令哈希、会话密钥、上传的图片和评论。`.gitignore` 已经拦住，但如果你用了 `git add -f` 强加进去，删掉也还在历史里 —— 那就要清历史，比重新建库更麻烦。

**这台机器上的代理/凭据**：`git push` 时如果弹窗要账号密码，GitHub 早已不接受密码，得用 **Personal Access Token**（Settings → Developer settings → Tokens，勾 `repo`）当密码；或者先装 `gh` 并 `gh auth login` 一次，之后就不用再输。
