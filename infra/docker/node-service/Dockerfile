# Build dependencies for the selected target architecture, including native modules.
FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS builder
ARG APP
RUN case "$APP" in core|discounts|events|network|statutory|summeruniversity) ;; *) echo "Unsupported APP: $APP" >&2; exit 1 ;; esac
RUN npm install -g pnpm@12.28.0
WORKDIR /workspace
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY libs/api-types/package.json ./libs/api-types/package.json
COPY libs/backend-test-utils/package.json ./libs/backend-test-utils/package.json
COPY apps/${APP}/package.json ./apps/${APP}/package.json
RUN pnpm install --frozen-lockfile --filter "$APP" --prod
COPY apps/${APP}/ ./apps/${APP}/
# The install above checked the age of every version in the lockfile (minimumReleaseAge).
# deploy would check them again, but --offline it can't look up the publish dates.
RUN pnpm --filter "$APP" deploy --prod --offline --config.trustLockfile=true /out

FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f
ARG APP
RUN mkdir -p /usr/app/src/state /usr/app/media/headimages /usr/app/scripts \
 && chown -R node:node /usr/app
COPY --chown=node:node apps/${APP}/docker/${APP}/bootstrap.sh /usr/app/scripts/bootstrap.sh
COPY --from=builder --chown=node:node /out /usr/app/src
COPY --chown=node:node libs/backend-test-utils/workspace-task.js /usr/libs/backend-test-utils/workspace-task.js
USER 1000
WORKDIR /usr/app/src
ARG PACKAGE_VERSION
RUN if [ -n "$PACKAGE_VERSION" ]; then npm pkg set version="$PACKAGE_VERSION"; fi
ENV NPM_CONFIG_PREFIX=/home/node/.npm-global
ENV PATH="/home/node/.npm-global/bin:${PATH}"
RUN npm install -g nodemon@3.1.4 \
 && npm install -g bunyan@1.8.15 \
 && npm cache clean --force
CMD ["sh", "-c", "sh /usr/app/scripts/bootstrap.sh && npm run nodemon-start"]
EXPOSE 8084
