#!/bin/sh
# Entrypoint of the frontend container when the stack runs without Traefik
# (MYAEGEE_GATEWAY=devserver). It serves the app with hot reload and proxies the
# API, media and CORS routes (see proxy.js).
set -eu

cd /usr/app/apps/frontend

# node_modules live in named volumes, so the host's node_modules (or a different
# platform's binaries) never leak in. Reinstall when workspace dependency
# inputs change, including manifests that no longer match the lockfile.
stamp=/usr/app/node_modules/.pnpm-lock.sha256
wanted="$(sha256sum /usr/app/pnpm-lock.yaml /usr/app/pnpm-workspace.yaml \
    /usr/app/package.json /usr/app/apps/frontend/package.json | sha256sum | cut -d ' ' -f 1)"
if [ ! -f "${stamp}" ] || [ "$(cat "${stamp}")" != "${wanted}" ] \
    || [ ! -x /usr/app/apps/frontend/node_modules/.bin/vue-cli-service ]; then
    echo "[frontend] Installing dependencies (workspace inputs changed)"
    # The directories are mount points. Keep the cached pnpm store so a
    # dependency change does not download the entire workspace again.
    find /usr/app/node_modules -mindepth 1 -maxdepth 1 ! -name .pnpm-store -exec rm -rf {} +
    find /usr/app/apps/frontend/node_modules -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    cd /usr/app
    pnpm install --frozen-lockfile --filter frontend
    echo "${wanted}" > "${stamp}"
    cd /usr/app/apps/frontend
fi

exec pnpm exec vue-cli-service serve --host 0.0.0.0 --port 8080
