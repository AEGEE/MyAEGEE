# Multi-platform support (linux/amd64, linux/arm64)
FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS builder

# pnpm is pinned by packageManager in the root package.json. Node 26 does not
# ship Corepack, so install it explicitly in the build stage.
RUN npm install -g pnpm@12.28.0

WORKDIR /workspace

# Resolve from the single root lockfile. Only the manifests are copied first so
# a source-only change reuses this layer.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY libs/api-types/package.json ./libs/api-types/package.json
COPY libs/backend-test-utils/package.json ./libs/backend-test-utils/package.json
COPY apps/summeruniversity/package.json ./apps/summeruniversity/package.json
RUN pnpm install --frozen-lockfile --filter summeruniversity --prod

# Copy the app and turn it into a self-contained directory with production
# dependencies only. The pnpm store stays in this builder stage.
COPY apps/summeruniversity/ ./apps/summeruniversity/
RUN pnpm --filter summeruniversity deploy --prod --offline /out

FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f

RUN mkdir -p /usr/app/src /usr/app/media/headimages /usr/app/scripts \
 && chown -R node:node /usr/app

# Copy bootstrap script first (rarely changes)
COPY --chown=node:node apps/summeruniversity/docker/summeruniversity/bootstrap.sh /usr/app/scripts/bootstrap.sh

COPY --from=builder --chown=node:node /out /usr/app/src
COPY --chown=node:node libs/backend-test-utils/workspace-task.js /usr/libs/backend-test-utils/workspace-task.js

USER 1000

WORKDIR /usr/app/src

# Inject version from CI if provided (defaults to whatever is in package.json).
# This has to come after the deploy output is copied, which would otherwise
# overwrite package.json again.
ARG PACKAGE_VERSION
RUN if [ -n "$PACKAGE_VERSION" ]; then npm pkg set version="$PACKAGE_VERSION"; fi

ENV NPM_CONFIG_PREFIX=/home/node/.npm-global
ENV PATH="/home/node/.npm-global/bin:${PATH}"

# FIXME remove nodemon for production
RUN npm install -g nodemon@3.1.4 \
 && npm install -g bunyan@1.8.15 \
 && npm cache clean --force

CMD ["sh", "-c", "sh /usr/app/scripts/bootstrap.sh && npm run nodemon-start"]

EXPOSE 8084
