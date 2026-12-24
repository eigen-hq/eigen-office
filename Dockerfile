# syntax=docker/dockerfile:1
#
# Slider as one container: the Bun API also serves the built web app (apps/web/dist).
#   docker build -t slider:local .
# An eigen-platform cell runs it from cell.yaml and gives it the environment: OFFICE_URL, the
# platform's login (OIDC_MANAGED, OIDC_*), the database, mail and models. Without the login it does
# not start. The secret is generated into /data, the database is PGlite in /data (or DATABASE_URL).
# CI builds and smoke-tests it (scripts/smoke-image.sh); release.yml publishes it to
# ghcr.io/eigen-hq/eigen-office.
#
# Debian slim, not Alpine: @napi-rs/canvas (PDF pages as pictures) ships glibc binaries.

ARG BUN_VERSION=1.3.13
ARG NODE_VERSION=22

# Node and the web build run on the build machine's platform: their output is platform-neutral.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-bookworm-slim AS node

# ── Workspace manifests only, so the dependency layers stay cached between code changes ──────
FROM oven/bun:${BUN_VERSION}-slim AS manifests
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/odp/package.json packages/odp/
COPY packages/odt/package.json packages/odt/
COPY packages/mail-labels/package.json packages/mail-labels/
COPY packages/mail-parts/package.json packages/mail-parts/

# ── Build the web app (tsc + Vite run on Node, like in CI) ───────────────────────────────────
FROM --platform=$BUILDPLATFORM oven/bun:${BUN_VERSION}-slim AS web
WORKDIR /app
COPY --from=manifests /app ./
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN bun install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/odp packages/odp
COPY packages/odt packages/odt
COPY packages/mail-parts packages/mail-parts
COPY apps/web apps/web
RUN cd apps/web && bun run build

# ── Production dependencies of the API (target platform: @napi-rs/canvas is native) ──────────
FROM manifests AS api-deps
RUN bun install --frozen-lockfile --production --filter @slider/api

# ── Runtime ──────────────────────────────────────────────────────────────────────────────────
FROM oven/bun:${BUN_VERSION}-slim AS runtime
LABEL org.opencontainers.image.title="Eigen Office" \
      org.opencontainers.image.description="Files, pages, mail, chats and calls."
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data

# Fonts metric-compatible with the Office ones (Carlito ≙ Calibri, Caladea ≙ Cambria, Liberation ≙
# Arial/Times/Courier) for PDF pages drawn without their own fonts, fontconfig to find them, tini as
# PID 1. The base image's own Debian packages are brought up to date first: a Bun tag is not built
# again when Debian fixes a hole in one.
RUN apt-get update \
 && apt-get full-upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends \
      fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu \
      fontconfig tini \
 && rm -rf /var/lib/apt/lists/*

# The most used Google Fonts, drawn as themselves (scripts/google-fonts.py). 100 families, about
# 44 MB.
COPY fonts/google /usr/share/fonts/truetype/google
RUN fc-cache -f

# package.json files and node_modules (workspace symlinks included).
COPY --from=api-deps /app ./
COPY tsconfig.base.json ./
COPY packages/shared/src packages/shared/src
COPY packages/shared/tsconfig.json packages/shared/
COPY packages/odp/src packages/odp/src
COPY packages/odp/tsconfig.json packages/odp/
COPY packages/odt/src packages/odt/src
COPY packages/odt/tsconfig.json packages/odt/
COPY packages/mail-labels/src packages/mail-labels/src
COPY packages/mail-labels/tsconfig.json packages/mail-labels/
COPY packages/mail-parts/src packages/mail-parts/src
COPY packages/mail-parts/tsconfig.json packages/mail-parts/
COPY apps/api/tsconfig.json apps/api/
COPY apps/api/drizzle apps/api/drizzle
COPY apps/api/src apps/api/src
COPY --from=web /app/apps/web/dist apps/web/dist

# Blobs, recordings, the generated secret and – without DATABASE_URL – the PGlite database.
RUN mkdir -p /data && chown bun:bun /data
VOLUME ["/data"]
USER bun

# The release this image is (Einstellungen → Version): release.yml passes it from the tag, so every
# place the image runs – an eigen-platform cell included – names it. Empty from a local build, which
# the settings call „Entwicklungsversion“. Last, so a new tag keeps every layer above cached.
ARG OFFICE_VERSION=""
ENV OFFICE_VERSION=${OFFICE_VERSION}

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# tini is PID 1: it reaps child processes and passes signals on to the supervisor.
# The supervisor runs server.ts and restarts it when it asks to (exit 75); it
# passes SIGTERM on (server.ts stops running conversions, closes the server and the database).
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["bun", "apps/api/src/supervisor.ts"]
