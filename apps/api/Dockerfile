# syntax=docker/dockerfile:1.7
# The Nocturne API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t nocturne-api .

# ---- compile TypeScript with the full toolchain ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --include-workspace-root=false --no-audit --no-fund
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/
COPY apps/api/src apps/api/src
RUN npm run build --workspace apps/api

# ---- production dependencies only ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/api --include-workspace-root=false --omit=dev --no-audit --no-fund

# ---- runtime: compiled JS, migrations, no compilers, not root ----
FROM node:22-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/package.json ./package.json
COPY --chown=node:node apps/api/package.json apps/api/package.json
COPY --chown=node:node apps/api/migrations apps/api/migrations
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
# The compose file runs migrations first (node dist/cli/migrate.js); the
# server refuses to start while any are pending.
CMD ["node", "dist/server.js"]
