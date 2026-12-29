# One Dockerfile for the six Node APIs. Build it from the repository root with --build-arg APP=<service>.

# Dependencies are installed on the target architecture, because some have native modules.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
# Node 26 no longer includes Corepack, so pnpm is installed by hand. Keep the version equal to
# "packageManager" in package.json.
RUN npm install -g pnpm@12.28.0
# From here on the layers differ per service.
ARG APP
RUN case "$APP" in core|discounts|events|network|statutory|summeruniversity) ;; *) echo "Unsupported APP: $APP" >&2; exit 1 ;; esac
WORKDIR /workspace
# Copy only what the install needs first, so a change in the service's code doesn't install again.
# All of libs/ is part of that: without the package.json of a library that the service uses,
# "pnpm deploy" stops with "Broken lockfile: no entry for ...".
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY libs/ ./libs/
COPY apps/${APP}/package.json ./apps/${APP}/package.json
RUN pnpm install --frozen-lockfile --prod --filter-prod "$APP..."
# Build the libraries that the service uses in production, with their own development dependencies.
# "^..." is only the dependencies of the service, not the service itself; without any, this does nothing.
# With one, pnpm also installs the root's development tools. They stay in the builder.
RUN pnpm install --frozen-lockfile --filter-prod "$APP^..." \
 && pnpm --filter-prod "$APP^..." run --if-present build
COPY apps/${APP}/ ./apps/${APP}/
# The install above checked the age of every version in the lockfile (minimumReleaseAge).
# deploy would check them again, but --offline it can't look up the publish dates.
RUN pnpm --filter "$APP" deploy --prod --offline --config.trustLockfile=true /out

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ARG APP
RUN mkdir -p /usr/app/src/state /usr/app/media/headimages /usr/app/scripts \
 && chown -R node:node /usr/app
COPY --chown=node:node apps/${APP}/docker/${APP}/bootstrap.sh /usr/app/scripts/bootstrap.sh
COPY --from=builder --chown=node:node /out /usr/app/src
# The db:* scripts in package.json call it as ../../scripts/workspace-task.js.
COPY --chown=node:node scripts/workspace-task.js /usr/scripts/workspace-task.js
USER 1000
WORKDIR /usr/app/src
# The version from CI, if there is one. This has to come after the copy from the builder, which
# would otherwise overwrite package.json again.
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
