# Monorepo train plan

- Status: **Phase 1 implemented (pnpm + CI/Docker); verification in progress**
- Date: 2026-12-10 (updated 2026-12-15 after merging `origin/stable`)
- Source decisions: ADR-0001 (pnpm, no Nx), ADR-0005 (Docker-only local dev), ADR-0006 (`apps` / `libs` / `infra`), ADR-0011 (platform phase, then pilot)
- Adjacent decisions intentionally kept for later: ADR-0007 (Oxlint/oxfmt), ADR-0008 (Drizzle, pilot discounts), ADR-0009 (Postgres 18), ADR-0014 (release-please)

## Scope

This train changes **where code lives and how workspace tasks run**. It does not
rewrite application code or the ORM.

In scope:

- Move from root npm workspaces to **pnpm workspaces**, pinned with `packageManager`
  (Node 26 no longer bundles Corepack).
- Move deployables under `apps/`, shared code under `libs/`, platform code under `infra/`.
- Build Node service images from one Dockerfile with `--build-arg APP=<name>`.
- Update CircleCI, Dependabot, Codecov, semantic-release, docs and local scripts for the new paths.
- Remove nested `package-lock.json` files and the root npm lockfile.

Out of scope (separate trains):

- Nx. Revisit only if CI/cache/boundaries hurt (ADR-0001).
- Oxlint/oxfmt migration and dropping per-app ESLint (ADR-0007).
- Sequelize -> Drizzle and Postgres 18 bumps (ADR-0008/0009/0012).
- Traefik -> Caddy cutover (ADR-0003).
- Vue 2 -> React (ADR-0016).
- Prod/ITC infrastructure (ADR-0003).
- Replacing semantic-release with release-please (ADR-0014); keep existing release wiring working until that train.
- Deleting Vagrant files (ADR-0005) beyond what the local-dev cleanup already covers.

## Current state (post-merge snapshot)

- Root workspace is pnpm (`pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packageManager: pnpm@12.28.0`); the nine nested `package-lock.json` files are deleted.
- `dispatcher` (Python), `mailer` (Elixir inside a thin Node package), `frontend`,
  and the Node APIs are still peers at the repo root (Phase 3 moves them).
- `packages/` is not a workspace. `api-types` has no `package.json`; it is a folder
  of generated files. `backend-test-utils` is a folder of helpers consumed by path.
  ADR-0006 renames this to `libs/` and makes them real packages in Phase 3.
- Every Node app still has its own Dockerfile, but all seven now build from the root
  context with the root pnpm lockfile (Phase 1). ADR-0006/0011 target one shared
  Node-service Dockerfile in Phase 4.
- Root config still centers Vagrant and root scripts (`Makefile`, `helper.sh`,
  `start.sh`), while ADR-0005 expects Compose with optional host apps and deletes Vagrant files.

## Target layout

```text
apps/
  core/
  discounts/
  dispatcher/
  e2e/
  events/
  frontend/
  mailer/
  network/
  statutory/
  summeruniversity/
libs/
  api-types/            # generated OpenAPI types, becomes a workspace package
  backend-test-utils/   # shared Jest/OpenAPI helpers, becomes a workspace package
  db/                   # later: Drizzle/connection plumbing only
  http-client/          # later: HttpClient
  mailing/              # later: MailerClient
  core-client/          # later: CoreClient
  shared/               # later: cross-cutting primitives in purpose folders
infra/
  compose/
    base.yml
    stacks/
      dev-tools.yml
      monitor-agents.yml
      pass-manager.yml
      survey.yml
      url-shortener.yml
  docker/
    node-service/Dockerfile
    nginx-static/Dockerfile
  gateways/
  monitor/
  scripts/
  iac/                  # placeholder until real IaC exists
docs/
```

Root keeps only config files, `docs/`, `.env`, and the local `secrets/` folder.
`secrets/` is ignored runtime state, not a product folder.

## Move map

| Current | Target | Notes |
| --- | --- | --- |
| `core/` | `apps/core/` | Node API, first Docker pilot |
| `discounts/` | `apps/discounts/` | Node API |
| `events/` | `apps/events/` | Node API |
| `network/` | `apps/network/` | Node API |
| `statutory/` | `apps/statutory/` | Node API |
| `summeruniversity/` | `apps/summeruniversity/` | Node API |
| `frontend/` | `apps/frontend/` | Vue 2, own build image |
| `e2e/` | `tests/e2e/` | ADR-0006 amendment: Playwright suites live under `tests/e2e/`, not `apps/` |
| `mailer/` | `apps/mailer/` | Elixir image, thin Node package; deleted when the last service uses the outbox (ADR-0017) |
| `dispatcher/` | deleted | ADR-0017: nothing sends to it; delete instead of moving |
| `packages/api-types/` | `libs/api-types/` | Add `package.json`, `@myaegee/api-types` |
| `packages/backend-test-utils/` | `libs/backend-test-utils/` | Add `package.json`, `@myaegee/backend-test-utils` |
| `docker/nginx-static/` | `infra/docker/nginx-static/` | Shared nginx image |
| `gateways/` | `infra/gateways/` | Includes the `portal/files` submodule path |
| `monitor/` | `infra/monitor/` | Compose + Logstash config |
| `monitor-agents/docker/` | `infra/compose/stacks/monitor-agents.yml` | Compose-only stack |
| `dev-tools/docker/` | `infra/compose/stacks/dev-tools.yml` | Compose-only stack |
| `pass-manager/docker/` | `infra/compose/stacks/pass-manager.yml` | Compose-only stack |
| `survey/docker/` | `infra/compose/stacks/survey.yml` | Compose-only stack |
| `url-shortener/docker/` | removed | ADR-0009 amendment: YOURLS stack removed, not moved |
| `scripts-server/` | `infra/scripts/` | Ops scripts, including Python notifier |
| `scripts-vagrant_provision/` | delete | ADR-0005 amendment: Vagrant files/scripts deleted |
| `tests/LocalLoopbackTest/` | delete / `infra/scripts/tests/` | Remove old loopback test (ADR-0006 amendment) |
| `base-docker-compose.yml` | `infra/compose/base.yml` | Root compose entrypoint can include it |
| `docker/*/Dockerfile` | `infra/docker/` | Node images become one Dockerfile |
| `Vagrantfile*`, `Makefile`, `helper.sh`, `start.sh` | Separate local-dev cleanup | ADR-0005 deletes Vagrant; Make/helper/start.sh cleanup is separate |

## Phase plan

Each phase is a PR (or a small stack of PRs) that leaves `stable` green. Do not
combine a path move with an ORM, DB, or lint migration.

### Phase 0 - Baseline and decisions

- [ ] Freeze path-sensitive work briefly and confirm `stable` is green.
- [x] Pin the pnpm version with `packageManager` and `engines.pnpm`
  (pnpm `12.28.0`).
- [x] Confirm `e2e` target (`apps/e2e` recommended) and `libs` package names.
- [ ] Make an inventory of path references before moving anything:
  - `.circleci/config.yml` (`working_directory`, `app-dir`, Docker `-f` paths)
  - `.github/dependabot.yml` (`directories` for npm, docker, docker-compose)
  - `codecov.yml`, `redocly.yaml`, root scripts, `.gitmodules`, README/docs
  - semantic-release working directories and `package-version.sh`
- [x] Decide whether Phase 1 (pnpm) and Phase 2 (layout) land as separate releases.
  Recommendation: **yes, separate**, so a lockfile problem is not mixed with moves.

Exit: one short ADR addendum or this plan updated with the pinned versions and the
`e2e`/libs naming decisions.

### Phase 1 - pnpm workspaces, no file moves

Goal: same tree, different package manager.

**Scope decision (2026-12-10):** the full switch lands now, including CI and every
per-app Dockerfile. The install paths stay current until Phase 3; Phase 5's
install/Docker items below only need a path pass after the moves.

- [x] Add `pnpm-workspace.yaml` with the current nine workspaces. Add `packages/*`
  only when those folders get real manifests (Phase 3).
- [x] Add `packageManager` to root `package.json` and set `engines.pnpm`.
- [x] Keep `engines.node >= 26`.
- [x] Run `pnpm import` (or `pnpm install`) once to generate `pnpm-lock.yaml`.
- [x] Delete the root `package-lock.json` and every nested lockfile:
  `core`, `discounts`, `events`, `frontend`, `mailer`, `network`,
  `statutory`, `summeruniversity`.
- [x] Remove `workspaces` from root `package.json` after `pnpm-workspace.yaml` works;
  two sources of truth invite drift.
- [x] Add `.npmrc` settings deliberately, not by accident:
  - `strict-peer-dependencies=false` initially, to match the current
    `--legacy-peer-deps` reality; tighten later per app.
  - `auto-install-peers=false` or default, documented.
  - No global hoisting unless a specific tool needs it.
  - In pnpm 12 these live in `pnpm-workspace.yaml`; the root `.npmrc` was deleted.
    `minimumReleaseAge: 0` disables the new release quarantine, and `allowBuilds`
    records the approved install scripts (`@parcel/watcher`, `bcrypt`).
- [x] Update root scripts from npm to pnpm where they touch workspaces.
- [x] Keep per-app `npm run ...` scripts working through pnpm.
- [ ] Run the full local loop: install, `pnpm -r lint`, `pnpm -r test`, OpenAPI checks.
  Install and frozen install pass. `pnpm run openapi:check` passes Redocly, spec-lint
  and the generated-types comparison; it stops only on Windows, where the script's
  final `test -z "$(git status ...)"` is a POSIX builtin and cmd.exe treats the
  single-quoted pathspecs literally. `pnpm -r lint` stops on Windows CRLF
  `linebreak-style` failures (passes with `--rule "linebreak-style: off"`), and the
  helpers' tests assert on POSIX `/` paths, which fails on Windows. The full suite
  needs Postgres and is being run in a Linux Node 26 container instead.
- [x] Build the migrated images locally: `aegee/core` and `aegee/frontend` from the
  root context, plus the frontend `devserver` target. The core image starts, runs
  `db:create` + migrations through its retained `npm run` scripts, and serves; the
  frontend image serves the built app.
- [x] Verify Husky/commitlint still run. Hooks are present; commitlint rejects invalid messages and accepts scoped conventional messages.
- [x] Switch CI to pnpm: `node/install-pnpm` pinned to `12.28.0`,
  `node/install-packages` with `pkg-manager: pnpm`, `pnpm audit --prod --filter`,
  and `pnpm run`/`pnpm exec` for every script.
- [x] Switch the Node Dockerfiles (`core`, `discounts`, `events`, `network`,
  `statutory`, `summeruniversity`, `frontend`) to the root build context and root
  lockfile. They install with `pnpm install --frozen-lockfile --filter <app> --prod`
  and ship with `pnpm --filter <app> deploy --prod`.
- [x] Point every dev compose `build.context` at the repository root and the
  `dockerfile` at the app-relative path. The frontend dev server mounts the
  workspace root and the pnpm store stays in named volumes.
- [x] Add a root `.dockerignore`; delete `frontend/.dockerignore`, which no longer
  applies to a root context.
- [x] Declare the dependencies that npm used to hoist and pnpm's strict layout
  exposed in `frontend`: `bulma`, `core-js`, and `flatpickr`. `pnpm --filter
  frontend run build` passes with them declared.
- [x] Update the command examples in the service READMEs and the testing docs to
  pnpm, including the e2e helper scripts (`pnpm exec sequelize`, `pnpm exec
  vue-cli-service`). Docker bootstrap scripts keep `npm run`: the runtime image
  has npm but not pnpm.

Exit: a clean `pnpm install --frozen-lockfile` from a fresh clone, all Node apps
build/test locally, and no `package-lock.json` remains.

### Phase 2 - Move `infra` first (no app code)

Non-Node folders are safer to move and prove the path-update process.

- [ ] `git mv` gateways, monitor, docker, scripts-server, and compose-only stacks
  into `infra/` using the move map.
- [ ] Collapse `base-docker-compose.yml` and per-stack compose into
  `infra/compose/base.yml` + `infra/compose/stacks/*.yml`.
- [ ] Update `.gitmodules` for `infra/gateways/docker/portal/files`.
- [ ] Update compose includes, `.env.example` paths, root helper/start scripts,
  CI Docker paths, and Dependabot docker/docker-compose directories.
- [ ] Keep image tags and service names unchanged in this phase. No Postgres bump.
- [ ] Move `docker/nginx-static` to `infra/docker/nginx-static` and update its
  Dependabot ignore entry.

Exit: local Compose still starts the same services; only paths changed.

### Phase 3 - Move `apps` and `libs`

Recommendation: pilot one Node app, then move the rest in two batches.

- [ ] Pilot `discounts` -> `apps/discounts`:
  - update its CI jobs, compose paths, Dockerfile context, Dependabot entries,
    semantic-release working directory, and docs links.
  - prove test, lint, docker build, and release dry-run.
- [ ] Move the remaining Node APIs and frontend/e2e in one "layout" PR:
  - `core`, `events`, `frontend`, `network`, `statutory`, `summeruniversity`,
    `e2e`.
  - Update app-relative paths (for example `../packages/...`, `../frontend/...`,
    `../helper.sh`). Prefer workspace package references where possible.
- [ ] Move `mailer` and `dispatcher` last. They are non-Node and use separate
  Dockerfiles; their CI jobs should only need path updates.
- [ ] Rename `packages/` -> `libs/` and add package manifests:
  - `@myaegee/api-types` with generated `*.ts` files and a `types`/`exports` entry.
  - `@myaegee/backend-test-utils` with explicit `exports` per helper.
  - Add both to `pnpm-workspace.yaml` via `libs/*`.
  - Replace path references (`packages/backend-test-utils/...`) with package
    imports or `pnpm --filter` commands.
- [ ] Leave future capability libs (`shared`, `http-client`, `db`, `mailing`,
  `core-client`) as placeholders only when they have an owner and first consumer.
  Do not create empty packages just to match the ADR tree.
- [ ] Add `dist/` ignores for new libs.

Exit: repo root contains only `apps/`, `libs/`, `infra/`, `docs/`, config, and
local state. No app imports another app by relative path.

### Phase 4 - One Node service Dockerfile

Goal: `infra/docker/node-service/Dockerfile`, repo root build context,
`--build-arg APP=<name>`.

- [ ] Write the Dockerfile against pnpm:
  - copy root `pnpm-lock.yaml`, `pnpm-workspace.yaml`, root manifest, and the
    selected app + its workspace deps;
  - install with `pnpm install --frozen-lockfile --prod=false`;
  - build the app if it has a build step;
  - `pnpm --filter <APP> deploy --prod /prod/app` (validate the exact pnpm
    deploy mode for the pinned pnpm version in a spike first);
  - run as the non-root `node` user, keep `PACKAGE_VERSION` injection.
- [ ] Keep separate Dockerfiles for `frontend` (build + nginx), `mailer` (Elixir),
  and `dispatcher` (Python). "One Dockerfile" applies to Node services.
- [ ] Pilot on `core`; compare image contents and healthcheck behavior.
- [ ] Move the other Node APIs one at a time; delete their old Dockerfiles only
  after the CI image build and local compose both use the shared one.
- [ ] Keep `infra/docker/nginx-static` for media/static serving.
- [ ] Update Dependabot Docker directories to `infra/docker/*` and app-specific
  Dockerfiles only.

Exit: all Node API images build from one Dockerfile, and a source-only change
does not reinstall the whole workspace.

### Phase 5 - CI and tooling on pnpm

The package-manager swap itself landed in Phase 1, before the moves. Items here
that mention new paths remain open for the layout PR.

- [x] Replace every `node/install-packages` npm block with a pnpm install step
  (Corepack or the pnpm orb/action) using `pnpm install --frozen-lockfile`.
- [x] Cache the pnpm store instead of per-app `node_modules`.
- [x] Scope installs with filters where CI only needs part of the workspace
  (`pnpm install --filter core... --filter e2e...`).
- [x] Update all `working_directory`, `app-dir`, coverage output, and Docker `-f`
  paths for the current tree.
- [ ] Update OpenAPI jobs to use `pnpm --filter @myaegee/api-types` and the
  `@myaegee/backend-test-utils` package.
- [ ] Update semantic-release jobs to run in `apps/<name>` with pnpm.
- [ ] Update Codecov flags/paths and Dependabot npm directories.
- [ ] Consider CI path filters now; Nx `affected` is explicitly deferred.

Exit: CI uses one package manager, one lockfile, and no job installs the same
workspace from a subdirectory.

### Phase 6 - Docs and cleanup

- [ ] Update README and CONTRIBUTING: pnpm/Corepack install, new paths, root
  commands, no `vagrant up` as the default.
- [ ] Update `docs/testing/*` path references.
- [ ] Update `docs/adr/README.md` and ADR-0006 related-source paths.
- [ ] Delete stale generated files, nested lockfiles, and move-only shims.
- [ ] Add a short "where do I put code?" section to CONTRIBUTING.

Exit: a new contributor can clone, install pnpm 12.28.0 (`npm install -g pnpm@12.28.0`),
`pnpm install`, and run the documented Compose path without reading old Vagrant
instructions.

## Verification per phase

Run at minimum:

```bash
pnpm install --frozen-lockfile
pnpm -r lint
pnpm -r test
pnpm run openapi:check
docker compose -f infra/compose/base.yml config
```

For moves, also build the affected image and start one real stack:

```bash
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=core .
docker compose -f infra/compose/base.yml -f apps/core/docker/docker-compose.yml config
```

Do not mark a phase done on local install alone. CI must pass from a clean cache at
least once.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Lockfile conversion changes dependency resolution | Phase 1 is a standalone PR; no moves or refactors in it. Run all app tests before deleting npm lockfiles. |
| pnpm strictness exposes hidden dependencies | Add missing deps to the owning app instead of enabling global hoisting. Track exceptions with a comment and remove them. |
| Windows path/symlink friction | pnpm uses junctions on Windows; keep scripts in Node/pnpm, not shell-only. Test on Windows before the layout PR. |
| Docker build context gets huge | Root context with `.dockerignore`; copy only the app and its filtered workspace deps. Pilot on one app. |
| CI path edits break release jobs | Update release and Docker jobs in the same PR as the move; use `git grep` for the old path. |
| Submodule breaks in `gateways` move | Update `.gitmodules` and re-run `git submodule sync`; verify shallow clones in CI. |
| Two trees during migration | Avoid long-lived dual paths. Move a whole folder and update all references in one PR. |
| Nx pressure returns | Keep task names script-based; if needed, Nx can be added later without undoing pnpm. |

## Decisions needed before Phase 1

Recommended defaults in bold:

| Decision | Recommendation |
| --- | --- |
| pnpm version | **Pin the current stable pnpm at migration time via `packageManager` and `engines.pnpm`** |
| `e2e` location | **`apps/e2e`** |
| `packages/api-types` package name | **`@myaegee/api-types`** |
| `packages/backend-test-utils` package name | **`@myaegee/backend-test-utils`** |
| Compose entrypoint | **Root `compose.yaml` includes `infra/compose/base.yml`** |
| `secrets/` location | **Stay at repo root as ignored local state** |
| Vagrant files | **Keep during this train; remove in the local-dev cleanup** |
| One Dockerfile rollout | **Pilot `core`, then batch the other APIs** |

## Open questions

- Should `e2e` live under `apps/` or a top-level `tests/`? The ADR leaves this open.
- Do we move `scripts-vagrant_provision` under `infra/scripts/` now, or delete it
  with the Vagrant cleanup?
- Do we want `libs/api-types` to be a real package consumed via `workspace:*` now,
  or keep it as generated files until the first TypeScript lib lands?
- Is the root `compose.yaml` the only supported entrypoint, or do we keep
  stack-specific compose files as documented shortcuts?
