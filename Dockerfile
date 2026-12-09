# AI 企业级电商交易系统 · 单体镜像（文档 26.2：镜像 tag 与 commit SHA 对应）
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# 运行阶段：只保留产物与运行时依赖
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/ai-agent/dist ./apps/ai-agent/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist
COPY --from=builder /app/node_modules ./node_modules

# 数据库文件目录（sqljs 降级模式需要）
RUN mkdir -p /app/data

EXPOSE 3000 3100

# 默认启动 API；Agent 与 Web 可由编排平台按进程分别启动
CMD ["node", "apps/api/dist/main.js"]
