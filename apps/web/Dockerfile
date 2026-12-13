# syntax=docker/dockerfile:1.7
# The Nocturne web app, served by unprivileged Nginx, which also proxies
# /api to the API. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t nocturne-web .

# ---- build the static bundle ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace apps/web --include-workspace-root=false --no-audit --no-fund
COPY apps/web apps/web
RUN npm run build --workspace apps/web

# ---- serve it ----
FROM nginxinc/nginx-unprivileged:1.27-alpine
# The official image fills ${API_UPSTREAM} into this template at start-up.
ENV API_UPSTREAM=api:4000
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
