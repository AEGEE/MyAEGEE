#!/bin/sh
# Entrypoint of the frontend container when the stack runs without Traefik
# (MYAEGEE_GATEWAY=devserver). It serves the app with hot reload and proxies the
# API, media and CORS routes (see proxy.js).
set -eu

cd /usr/app/frontend

# node_modules live in named volumes, so the host's node_modules (or a different
# platform's binaries) never leak in. Reinstall only when the workspace lock
# file changed since the last install.
stamp=/usr/app/node_modules/.pnpm-lock.sha256
wanted="$(sha256sum /usr/app/pnpm-lock.yaml | cut -d ' ' -f 1)"
if [ ! -f "${stamp}" ] || [ "$(cat "${stamp}")" != "${wanted}" ] \
    || [ ! -x /usr/app/frontend/node_modules/.bin/vue-cli-service ]; then
    echo "[frontend] Installing dependencies (pnpm-lock.yaml changed)"
    # pnpm can't remove node_modules itself because they are mount points,
    # so empty them first.
    find /usr/app/node_modules -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    find /usr/app/frontend/node_modules -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    cd /usr/app
    pnpm install --frozen-lockfile --filter frontend
    echo "${wanted}" > "${stamp}"
    cd /usr/app/frontend
fi

exec pnpm exec vue-cli-service serve --host 0.0.0.0 --port 8080
