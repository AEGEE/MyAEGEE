# Multi-platform support (linux/amd64, linux/arm64)
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS builder

# pnpm is pinned by packageManager in the root package.json. Node 26 does not
# ship Corepack, so install it explicitly in the build stage.
RUN npm install -g pnpm@12.28.0

WORKDIR /workspace

# Resolve from the single root lockfile. Only the manifests are copied first so
# a source-only change reuses this layer.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY libs/api-types/package.json ./libs/api-types/package.json
COPY libs/backend-test-utils/package.json ./libs/backend-test-utils/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json
RUN pnpm install --frozen-lockfile --filter frontend --prod

# Now copy the rest of the source and build
COPY apps/frontend/ ./apps/frontend/
WORKDIR /workspace/apps/frontend

# Inject version from CI if provided (defaults to whatever is in package.json).
# This has to come after the source copy, which would otherwise overwrite
# package.json again.
ARG PACKAGE_VERSION
RUN if [ -n "$PACKAGE_VERSION" ]; then npm pkg set version="$PACKAGE_VERSION"; fi \
 && pnpm run build

# ------- dev server stage -------
# Only used without Traefik (MYAEGEE_GATEWAY=devserver, see docker-compose.devserver.yml):
# the whole workspace and the source are bind-mounted and node_modules live in
# named volumes, so this stage has no build steps of its own. Not part of the
# default (runtime) target.
FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS devserver

RUN npm install -g pnpm@12.28.0

WORKDIR /usr/app
# New named volumes copy this directory's owner, so pnpm can install as `node`.
RUN mkdir -p node_modules apps/frontend/node_modules && chown -R node:node /usr/app
# The `node` user
USER 1000

WORKDIR /usr/app/apps/frontend

EXPOSE 8080
CMD ["sh", "docker/devserver/start.sh"]

# ------- runtime stage -------
# Multi-platform nginx for ARM64 and AMD64
FROM nginx:1.31.11-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8

# Remove default config that displays the nginx welcome page
RUN rm -rf /etc/nginx/conf.d \
 && adduser -D -H -u 1000 -s /bin/sh www-data -G www-data

# Copy only the built static assets - not node_modules or source code
COPY --from=builder /workspace/apps/frontend/dist /usr/app/src/dist

COPY apps/frontend/docker/frontend-nginx/nginx.conf /etc/nginx/nginx.conf
COPY apps/frontend/docker/frontend-nginx/sites/default.conf /etc/nginx/sites-available/default.conf

RUN chown -R www-data:www-data /usr/app/

WORKDIR /usr/app/src/dist

EXPOSE 80
CMD ["nginx"]
