# syntax=docker/dockerfile:1
#
# Lumen · 流明 —— 单进程博客的镜像
#
# 设计取舍（为什么不是 standalone 模式）：
#   本项目的 route handler 会直接读磁盘 —— `assets/fonts/`（OG 图中文字形）、
#   `content/`（Markdown 正文）、`data/`（JSON 存储与上传）。`output: 'standalone'`
#   会把 `process.cwd()` 挪到 `.next/standalone`，这些相对路径全部失效，
#   需要额外 copy 一大堆目录才能凑回原样。所以这里用常规 `next start`，
#   换来"目录结构和本地一致"的可预期行为，代价是镜像里带一份生产依赖。
#
# 数据持久化：`data/` 必须挂卷（见 docker-compose.yml），否则容器一重建，
# 后台口令、评论、订阅、上传的图片全没了。

# ---------- 1. 装依赖（单独一层，package*.json 不变就命中缓存） ----------
FROM node:22-alpine AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

# ---------- 2. 构建（顺带把 node_modules 裁成生产依赖） ----------
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* 是构建期内联的：换域名必须重新 build，不能只改运行时环境变量
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3055
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN npm run build && npm prune --omit=dev

# ---------- 3. 运行 ----------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3055 \
    NEXT_TELEMETRY_DISABLED=1 \
    LUMEN_DATA_DIR=/app/data

COPY --from=builder /app/node_modules ./node_modules
# next.config.ts 的加载器在 Next 15 里绑定 typescript；换 .mjs 配置后这行可以删（约 22MB）
COPY --from=deps /app/node_modules/typescript ./node_modules/typescript
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/assets ./assets
COPY --from=builder /app/content ./content

# data/ 默认属于镜像里的 node 用户，宿主目录挂进来后要保证可写（见 docs/09 §6）
RUN mkdir -p /app/data/uploads /app/data/trash && chown -R node:node /app
USER node

EXPOSE 3055

# 用自己实现的 /api/health 做探针：它同时检查"数据目录可写"，比单纯的端口探测有意义
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3055)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "run", "start"]
