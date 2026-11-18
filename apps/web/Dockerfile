# Web image: Caddy serves the static build and proxies /api/* to the API, so the stack has one origin.
# Build from the repo root:
#   docker build -f apps/web/Dockerfile --build-arg RELEASE=$(git rev-parse HEAD) -t streusel-web .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
# Public, bundled into the client (AGPL source link). Forks override it.
ARG VITE_SOURCE_URL=https://github.com/wygarner/streusel
ENV VITE_SOURCE_URL=$VITE_SOURCE_URL
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @streusel/web... build

FROM caddy:2.10.2-alpine AS runtime
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-qO-", "http://127.0.0.1/health"]
ARG RELEASE=dev
ENV RELEASE=$RELEASE
