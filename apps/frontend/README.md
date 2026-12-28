# Frontend

The frontend of MyAEGEE (<https://my.aegee.eu>), written in Vue.

## Technologies used

- [Vue 2](https://v2.vuejs.org/) with Vue CLI (webpack)
- [Bulma](https://bulma.io/) and [Buefy](https://buefy.org/)
- Node.js and pnpm to build it, in the versions of the root [`package.json`](../../package.json)

## Development

Run the frontend as part of the development stack: `./start.sh --no-traefik` on Linux and macOS, or `scripts/windows-dev.ps1` on Windows. The [README of the repository](../../README.md#installation) has the details.

The frontend is then at <http://localhost:8083>. Its container runs the Vue CLI dev server on your checkout, so a change in `src/` shows up in the browser without a rebuild. The dev server also passes the API requests on to the other containers ([docker/devserver/proxy.js](docker/devserver/proxy.js)). `pnpm run serve` outside Docker shows the pages too, but it can't reach the API.

`./start.sh` without that option builds the frontend into an nginx image, so you have to rebuild it to see a change (`make rebuild_frontend`). The root `compose.yaml` runs the published image, without your changes.

These commands run on your own machine, in this folder, after `pnpm install` in the root of the repository:

- `pnpm run lint`: ESLint, the same as in CI
- `pnpm run build`: the production build, in `dist/`

The tests are browser tests in `tests/e2e/`, see [docs/testing](../../docs/testing/README.md).

## Maintainers

This project is a fork and rewrite of the [vue-admin project](https://github.com/vue-bulma/vue-admin). It's licensed under MIT license (see LICENSE file)

## Contributors

This project is maintained and developed by Sergey Peshkov (<https://github.com/serge1peshcoff>).

Also this project wouldn't be done without the vue-admin authors, which are [Fangdun Cai](https://twitter.com/_fundon) and [other contributors](https://github.com/vue-bulma/vue-admin/graphs/contributors)
