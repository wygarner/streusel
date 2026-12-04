# API image. Build from the repo root:
#   docker build -f apps/api/Dockerfile --build-arg RELEASE=$(git rev-parse HEAD) -t streusel-api .
# The same image runs migrations as a one-off before traffic shifts: `node dist/migrate-cli.js`.
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @streusel/api... build \
 && pnpm --filter @streusel/api deploy --legacy --prod /out

FROM node:24-slim AS runtime
# uid 10001 matches the worker image, so both can write and delete files on the shared uploads volume.
RUN useradd --create-home --uid 10001 api \
 && mkdir -p /data/uploads \
 && mkdir -p /tracks \
 && chown -R api /data /tracks
ENV NODE_ENV=production \
    STORAGE_DIR=/data \
    TRACKS_DIR=/tracks \
    TRUST_PROXY=true \
    PORT=3000
WORKDIR /app
COPY --from=build /out .
USER api
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ARG RELEASE=dev
ENV RELEASE=$RELEASE
CMD ["node", "dist/index.js"]
