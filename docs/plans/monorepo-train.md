# Monorepo train plan

- Status: **Phases 0–7 are done and on `stable` since 2026-12-28. Phase 8 (the discounts pilot) is next.**
- Date: 2026-12-10 (updated 2026-12-28)
- Source decisions: ADR-0001 (pnpm, no Nx), ADR-0005 (Docker-only local dev), ADR-0006 (`apps` / `libs` / `infra`), ADR-0011 (platform phase, then pilot)
- Follow-on decisions: ADR-0002 (TypeScript / Express 5), ADR-0007 (Oxlint / oxfmt), ADR-0008 and ADR-0012 (Drizzle), ADR-0010 (Zod), ADR-0011 (migration order), and ADR-0019 (observability). PostgreSQL 18 and release-please remain separate trains.

## Scope

Phases 0–6 establish the monorepo platform and phase 7 the lint and format tools
(ADR-0007). Phases 8–11 take discounts through every step of the backend
migration (ADR-0011), Drizzle included. Phase 12 repeats the steps for the other
services, and phase 13 is observability. Each phase is a separate reviewable PR
or PR stack.

In scope:

- Move from root npm workspaces to **pnpm workspaces**, pinned with `packageManager`
  (Node 26 no longer bundles Corepack).
- Move deployables under `apps/`, shared code under `libs/`, platform code under `infra/`.
- Build Node service images from one Dockerfile with `--build-arg APP=<name>`.
- Update CircleCI, Dependabot, Codecov, semantic-release, docs and local scripts for the new paths.
- Remove nested `package-lock.json` files and the root npm lockfile.
- Follow with the Oxlint/oxfmt platform and the discounts-first TypeScript,
  Express 5, Zod and Drizzle migration; retain existing behavior until the
  contract step.
- Do not keep stale files. After a move or deletion, old folders, shims, dual
  paths, unused scripts, dead env vars, and leftover docs go away in the same
  change. Git history is enough for archaeology.

Out of scope (separate trains):

- Nx. Revisit only if CI/cache/boundaries hurt (ADR-0001).
- The move of the databases to PostgreSQL 18 (ADR-0009).
- Production and ITC Caddy cutover (ADR-0003); local Caddy is already present.
- Vue 2 -> React (ADR-0016).
- Prod/ITC infrastructure (ADR-0003).
- Replacing semantic-release with release-please (ADR-0014); keep existing release wiring working until that train.
- The date rules (ADR-0013), the cookie session and the internal endpoints with a key
  per service (ADR-0015), and the mail library (ADR-0017). They are accepted, but not scheduled yet.

## Current state

Phases 0–7 were merged into `stable` on 2026-12-28 (pull requests #2500, #2506, #2508
to #2512 and #2521).

- One pnpm workspace (`pnpm-workspace.yaml`, `packageManager: pnpm@12.28.0`) with one
  root lockfile. There are no npm lockfiles.
- The six Node APIs, the frontend and the mailer live in `apps/<name>/`, the browser
  tests in `tests/e2e/`, and local infrastructure in `infra/`. The dispatcher and
  Vagrant are deleted.
- `libs/api-types` (`@myaegee/api-types`) and `libs/backend-test-utils`
  (`@myaegee/backend-test-utils`) are workspace packages. No service imports a shared
  library in production yet; the images only copy `workspace-task.js` for the database
  commands.
- The six Node APIs share `infra/docker/node-service/Dockerfile`; the frontend and
  the mailer have their own images. CI builds the images for both CPU architectures.
- Oxlint checks the backends, the shared helpers and the browser tests. The Vue app
  still uses ESLint. oxfmt formats everything but the code of the Vue app, and
  markdownlint checks the Markdown files.
- The six Node APIs run Express 5. They are still CommonJS JavaScript with Jest,
  Sequelize and a hand-written `openapi.yaml`: phases 8–12 change that.
- The root scripts (`Makefile`, `helper.sh`, `start.sh`) still wrap Compose until a
  later local-dev cleanup.

## Target layout

```text
apps/
  core/
  discounts/
  events/
  frontend/
  mailer/
  network/
  statutory/
  summeruniversity/
libs/
  api-types/            # generated OpenAPI types
  backend-test-utils/   # shared Jest/OpenAPI helpers
  db/                   # phase 11: Drizzle/connection plumbing only
  http-client/          # later: HttpClient
  mail/                 # later: outbox, sender and templates (ADR-0017)
  core-client/          # later: CoreClient
  shared/               # later: cross-cutting primitives in purpose folders
tests/
  e2e/
infra/
  compose/
    base.yml
    stacks/             # optional stacks, one Compose file each
  docker/
    node-service/Dockerfile
    nginx-static/Dockerfile
  gateways/
  scripts/
docs/
```

Root keeps only config files, `docs/`, `.env`, and the local `secrets/` folder.
`secrets/` is ignored runtime state, not a product folder.

## Move map

What phases 2 and 3 moved or deleted. Some of the moved files were changed or
removed later; Git has the history.

| Before                                         | Target                                          | Notes                                                                                     |
| ---------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `core/`                                        | `apps/core/`                                    | Node API, first Docker pilot                                                              |
| `discounts/`                                   | `apps/discounts/`                               | Node API                                                                                  |
| `events/`                                      | `apps/events/`                                  | Node API                                                                                  |
| `network/`                                     | `apps/network/`                                 | Node API                                                                                  |
| `statutory/`                                   | `apps/statutory/`                               | Node API                                                                                  |
| `summeruniversity/`                            | `apps/summeruniversity/`                        | Node API                                                                                  |
| `frontend/`                                    | `apps/frontend/`                                | Vue 2, own build image                                                                    |
| `e2e/`                                         | `tests/e2e/`                                    | ADR-0006 amendment: Playwright suites live under `tests/e2e/`, not `apps/`                |
| `mailer/`                                      | `apps/mailer/`                                  | Elixir image, thin Node package; deleted when the last service uses the outbox (ADR-0017) |
| `dispatcher/`                                  | deleted                                         | ADR-0017: nothing sends to it; delete instead of moving                                   |
| `packages/api-types/`                          | `libs/api-types/`                               | Add `package.json`, `@myaegee/api-types`                                                  |
| `packages/backend-test-utils/`                 | `libs/backend-test-utils/`                      | Add `package.json`, `@myaegee/backend-test-utils`                                         |
| `docker/nginx-static/`                         | `infra/docker/nginx-static/`                    | Shared nginx image                                                                        |
| `gateways/`                                    | `infra/gateways/`                               | Includes the portal, which was deleted after the move                                     |
| `monitor/`                                     | deleted                                         | ADR-0019: old monitoring stack, not moved                                                 |
| `monitor-agents/`                              | deleted                                         | ADR-0019: old host metrics and log shipping, not moved                                    |
| `dev-tools/docker/`                            | `infra/compose/stacks/compose.dev-tools.yml`    | Compose-only stack. Filename stays Dependabot-readable                                    |
| `pass-manager/docker/`                         | `infra/compose/stacks/compose.pass-manager.yml` | Compose-only stack, deleted after the move                                                |
| `survey/docker/`                               | `infra/compose/stacks/compose.survey.yml`       | Compose-only stack, deleted after the move                                                |
| `url-shortener/docker/`                        | removed                                         | ADR-0009 amendment: YOURLS stack removed, not moved                                       |
| `scripts-server/`                              | `infra/scripts/`                                | Ops scripts, including Python notifier                                                    |
| `scripts-vagrant_provision/`                   | delete                                          | ADR-0005 amendment: Vagrant files/scripts deleted                                         |
| `tests/LocalLoopbackTest/`                     | delete                                          | ADR-0006 amendment: remove old loopback test                                              |
| `base-docker-compose.yml`                      | `infra/compose/base.yml`                        | Root compose entrypoint can include it                                                    |
| `docker/*/Dockerfile`                          | `infra/docker/`                                 | Node images become one Dockerfile                                                         |
| `Vagrantfile*`, `run_as_win_administrator.bat` | delete                                          | ADR-0005: Vagrant is deleted in Phase 2                                                   |
| `Makefile`, `helper.sh`, `start.sh`            | Path updates only                               | Full Make/helper/start cleanup stays later                                                |

## Phase plan

Each phase is a PR (or a small stack of PRs) that leaves `stable` green. Do not
combine a path move with an ORM, DB, or lint migration. Stop test processes and
remove temporary test containers after verification; preserve existing volumes
and any services not started for the test.

Do not keep stale files. Deprecated code, unused scripts, old compose or docs
paths, move-only shims, and leftover folders are deleted in the same PR as the
replacement. Do not leave dual trees or commented-out leftovers for later cleanup.

### Phase 0 - Baseline and decisions

- [x] Record the baseline before the package-manager change. The `origin/stable`
      baseline commit `84568b5de` matched the remote and had a successful combined
      status when rechecked on 2026-12-20. Its Friday scheduled audit jobs from
      2026-12-18 failed; those inherited findings are recorded under Phase 1.
- [x] Pin the pnpm version with `packageManager` and `engines.pnpm`
      (pnpm `12.28.0`).
- [x] Confirm `e2e` target (`tests/e2e`) and `libs` package names.
- [x] Inventory path-sensitive configuration:
  - `.circleci/config.yml` (`working_directory`, `app-dir`, Docker `-f` paths)
  - `.github/dependabot.yml` (`directories` for npm, docker, docker-compose)
  - `codecov.yml`, `redocly.yaml`, root scripts, `.gitmodules`, README/docs
  - semantic-release working directories and `package-version.sh`
  - compose includes, `PATH_*` in `.env.example`, `helper.sh`, `start.sh`, Makefile and Vagrant
  - `e2e/` setup, fixtures and configs; backend Jest helpers and generated API types
  - service Dockerfiles, bootstrap scripts, bind mounts, image builds and release jobs
  - use `git grep -n -E` for each old path, including hidden CI and submodule config; validate replacements with Compose config, tests and a release dry run
- [x] Decide whether Phase 1 (pnpm) and Phase 2 (layout) land as separate releases.
      Recommendation: **yes, separate**, so a lockfile problem is not mixed with moves.

Exit: one short ADR addendum or this plan updated with the pinned versions and the
`e2e`/libs naming decisions.

### Phase 1 - pnpm workspaces, no file moves

Goal: same tree, different package manager.

**Scope decision (2026-12-10):** the full switch lands now, including CI and every
per-app Dockerfile. The install paths stayed as they were until Phase 3.

- [x] Add `pnpm-workspace.yaml` with the current nine workspaces. Add `packages/*`
      only when those folders get real manifests (Phase 3).
- [x] Add `packageManager` to root `package.json` and set `engines.pnpm`.
- [x] Keep `engines.node >= 26.13`.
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
    pnpm's 24-hour wait for new releases is on (its default), and `allowBuilds`
    records the approved install scripts (`@parcel/watcher`, `bcrypt`).
- [x] Update root scripts from npm to pnpm where they touch workspaces.
- [x] Keep per-app `npm run ...` scripts working through pnpm.
- [x] Support Windows PowerShell with Docker Desktop, without Bash, Make or a
      WSL shell: `scripts/windows-dev.ps1` builds, starts, inspects, logs, stops and
      removes the Compose containers while preserving volumes and existing secrets.
      Each Compose project gets its own network. Verified the full stack, the mail
      relay and all frontend-proxied healthchecks from Windows PowerShell. Literal
      dollar signs in `.env` credentials are preserved. On 2026-12-20 the same
      launcher smoke passed on Docker Desktop 4.96.2 with both the WSL 2 backend
      and Docker VMM. VMM needs the repository listed under file sharing; the first
      start failed with `user declined directory sharing` until that path was
      added. Hyper-V was not used: this Windows 11 Home machine reports that
      Hyper-V cannot run. After the VMM smoke, Desktop was switched back to WSL 2
      and the original WSL 2 Postgres volumes were still present.
- [x] Make service test and database setup, seed, clear and recreate commands
      run on Windows and Linux; keep the shared runner in deployed service images.
      All six full backend suites passed on Windows Node 26 (10,706 tests) with
      their coverage gates; core and events database recreation passed on the host,
      and the core container recreated and seeded a DB.
- [x] Make host-side service development available on Windows: install the pinned
      nodemon in the workspace and remove shell-specific quoting. Core served its
      healthcheck from a native Windows process connected to PostgreSQL.
- [x] Keep shell, Python and linted source line endings portable in Windows
      checkouts; compare coverage-gate paths using Git's forward-slash format.
      Windows Node 26 workspace lint, OpenAPI and coverage-gate checks passed.
- [x] Make the unsharded core test command fit within the default Node heap by
      recycling its Jest worker. Windows Node 26 passed 141 suites, 3,045 tests and
      the core coverage thresholds. Backend suites can be run sequentially with
      `pnpm test` or `pnpm run test:backend`.
- [x] Verify the local Node 26 install, workspace lint, OpenAPI checks and
      frontend build on Windows. The six full backend suites passed 10,706 tests
      and their coverage thresholds; all 121 real-stack browser tests passed.
      A Windows coverage report correctly attributed files to their areas.
- [x] Run CI-sized mocked-browser shards on Windows: shards 1 and 2 of 8 each
      passed all 572 tests with coverage enabled, alongside 87 focused desktop/mobile
      tests. Shard 2 passed without retries with two workers on 2026-12-17; the earlier
      failure did not recur. Keep CI's flaky-test rejection enabled.
- [x] Install from a fresh Windows clone with `pnpm install --frozen-lockfile
  --offline`, reusing only the package store, and run OpenAPI validation, generated
      type comparison and all 127 shared-helper tests. The fresh checkout stayed clean.
- [x] Run all eight mocked-browser shards and the combined frontend coverage
      gate in CI. On PR [#2500](https://github.com/AEGEE/MyAEGEE/pull/2500) head
      `7459a7112`, `frontend-tests` and the Codecov checks succeeded. `pnpm test` /
      `pnpm run test:backend` runs backend services sequentially to avoid their shared
      test port; browser suites have separate setup.
- [x] Confirm the reviewed `origin/stable` baseline (`84568b5de`) still matched
      the remote on 2026-12-20 and had a successful combined status.
- [x] Run this branch's CircleCI workflow, including sharded coverage, plus the
      Windows workspace job. On `7459a7112`, all 42 published checks succeeded,
      including `frontend-tests`, `node-image-platforms`, both Windows `workspace`
      runs and Codecov. Release jobs only run on `stable`, so the dry-run gate used
      `pnpm --filter <service> exec semantic-release --dry-run` on Node 26.13.1 for
      `core`, `discounts`, `events`, `frontend`, `mailer`, `network`, `statutory`
      and `summeruniversity`. Each dry-run started and reported that it will not
      publish from a non-`stable` branch.
- [x] Document the inherited production dependency audits and defer Vue 2 /
      Sequelize upgrades. Do not silence `pnpm audit` or force incompatible major
      versions. On 2026-12-20, workspace `pnpm audit --prod` still reported each
      Node API with five moderate advisories: Sequelize `uuid`
      ([GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq))
      and the Sequelize CLI / Bunyan `minimatch` and `glob` toolchain. The frontend
      still reported 32 advisories: two critical, eleven high, seventeen moderate
      and two low, including [minimist](https://github.com/advisories/GHSA-xvch-5gv4-984h)
      and websocket-driver in the Vue CLI dev server. The [Vue 2 template compiler
      advisory](https://github.com/advisories/GHSA-g3ch-rx76-35fx) has no patched
      version in the audit. The frontend runtime image is nginx plus static assets
      only. Vue CLI, webpack-dev-server and those frontend advisories live in the
      development image and host toolchain. The stable baseline's npm lockfiles
      contain the same Vue 2, template compiler, node-ipc, minimist and
      websocket-driver versions. The scheduled CircleCI audit workflows stay red
      until the React app (ADR-0016) and Drizzle (phases 11 and 12) replace those packages. Workspace `pnpm audit --prod --json`,
      grouped by dependency path, produced the per-app counts above. On pinned
      pnpm `12.28.0`, `pnpm audit --filter` exits with `Unknown option: 'recursive'`,
      so the scheduled jobs run `node scripts/audit-app.cjs <app>` against the
      workspace audit report. Leave the pnpm pin unchanged in this train.
- [x] Record the Vue CLI dependency `@achrinza/node-ipc` and defer replacement.
      Latest `@achrinza/node-ipc@9.2.10` still declares Node
      `8 || 9 || ... || 25`, so Node 26 remains an engine mismatch. `pnpm audit
  engines --prod` reports that one incompatible package through
      `@vue/cli-service`. Install, build and browser checks passed on Node 26, but
      replacing Vue CLI is out of scope for this train.
- [x] Add a Windows Node/PowerShell CI job. `.github/workflows/windows.yml` uses
      Node 26.13.1 and pnpm 12.28.0 without an install cache, runs workspace lint,
      OpenAPI checks, frontend builds and browser smoke tests, and parses the launcher
      with Windows PowerShell 5.1. Both hosted `workspace` runs on `7459a7112`
      succeeded.
- [x] Verify Docker Desktop with a non-WSL backend. On 2026-12-20, Docker
      Desktop 4.96.2 started Docker VMM on this Windows 11 Home machine, the
      Windows launcher built and started the stack after the repository was added
      to file sharing, `http://localhost:8083` and the core, events, statutory,
      summeruniversity, discounts, network and mailer healthchecks all returned
      200, then the stack was stopped without deleting volumes. Desktop was
      switched back to WSL 2. Hyper-V was not used.
- [x] Build and smoke-test the six amd64 API images, the frontend runtime and
      devserver on Windows, including API migrations, the mail relay, frontend proxy
      healthchecks, core version injection and database preservation across a rebuild.
- [x] Build the six API images and frontend for arm64 under emulation and load
      core native modules. The final core image was rebuilt and retested for arm64.
- [x] Rebuild the final ARM64 revisions of discounts, events, network, statutory
      and summeruniversity. Each container loaded pg and Sequelize, reported arm64,
      and included the shared database runner. Smoke containers used `--rm`.
- [x] Build the frontend devserver target for ARM64 and verify its Node process
      reports arm64. Its mounted development server has only been HTTP-tested on amd64.
- [x] Build and smoke-test all six API images and frontend (including devserver)
      for amd64 and arm64. Verify native modules load on the target architecture,
      migrations, version injection and existing Compose volumes. On 2026-12-17 all
      six amd64 API images built and migrated fresh PostgreSQL 18 databases; core
      bootstrapped and served HTTP, and version injection and native modules passed.
      Frontend runtime and Windows-mounted devserver both served HTTP 200. Core arm64
      built under emulation and loaded bcrypt and sharp. All six API images and the
      frontend also built for arm64 under emulation; the remaining APIs loaded pg and
      Sequelize, and the frontend image contained its built assets. A Windows Compose
      rebuild retained the existing core database and migrations. On `7459a7112`,
      CircleCI `node-image-platforms` succeeded.
- [x] Repeat core and frontend image smoke tests, including the frontend
      `devserver` target, after the review fixes. The devserver tracks both lockfile
      and workspace manifest changes when deciding whether to reinstall, and reuses
      its named-volume pnpm store on reinstall.
- [x] Verify Husky/commitlint still run. Hooks are present; commitlint rejects invalid messages and accepts scoped conventional messages.
- [x] Switch CI to pnpm: `node/install-pnpm` pinned to `12.28.0`,
      `node/install-packages` with `pkg-manager: pnpm`, `node scripts/audit-app.cjs`,
      and `pnpm run`/`pnpm exec` for every script. The scheduled audit jobs keep
      that command. On pnpm `12.28.0` the filter flag currently fails before the
      advisory report; see the deferred audit note above.
- [x] Switch the Node Dockerfiles (`core`, `discounts`, `events`, `network`,
      `statutory`, `summeruniversity`, `frontend`) to the root build context and root
      lockfile. They install with `pnpm install --frozen-lockfile --filter <app> --prod`
      and ship with `pnpm --filter <app> deploy --prod`.
- [x] Point every dev compose `build.context` at the repository root and the
      `dockerfile` at the app-relative path. The frontend dev server mounts the
      workspace root and the pnpm store stays in named volumes.
- [x] Add a root `.dockerignore`; delete `frontend/.dockerignore`, which no longer
      applies to a root context. Enforce LF for shell scripts via `.gitattributes` so
      scripts bind-mounted from Windows run in Linux containers. Existing checkouts
      need their unmodified shell scripts refreshed after the attribute is applied.
- [x] Declare the dependencies that npm used to hoist and pnpm's strict layout
      exposed in `frontend`: `bulma`, `core-js`, and `flatpickr`. `pnpm --filter
  frontend run build` passes with them declared.
- [x] Update the command examples in the service READMEs and the testing docs to
      pnpm, including the e2e helper scripts (`pnpm exec sequelize`, `pnpm exec
  vue-cli-service`). Docker bootstrap scripts keep `npm run`: the runtime image
      has npm but not pnpm.

Exit: a clean `pnpm install --frozen-lockfile` from a fresh clone, all Node apps
build/test locally, no `package-lock.json` remains, target-platform images and
Compose are smoke-tested, and the full branch workflow passes from a clean cache.
Keep existing Postgres images and volumes unchanged; database upgrades require a
separate migration with backup, upgrade and rollback procedures.

Phase 1 close-out on 2026-12-20: those implementation and verification gates
passed on PR [#2500](https://github.com/AEGEE/MyAEGEE/pull/2500). The remaining
audit and `node-ipc` items are inherited findings, recorded above and left for
the React app and the Drizzle phases.

### Phase 2 - Move `infra` first (no app code)

Non-Node folders are safer to move and prove the path-update process.
This phase is local infra only. Cloud and ITC stay in the private infra repo.

- [x] Coordinate a brief freeze of path-sensitive work immediately before the
      first move.
- [x] `git mv` gateways, docker, scripts-server, and compose-only stacks
      into `infra/` using the move map. Delete monitor, monitor-agents, YOURLS,
      Vagrant, and LocalLoopbackTest instead of moving them.
- [x] Collapse `base-docker-compose.yml` and per-stack compose into
      `infra/compose/base.yml` + `infra/compose/stacks/compose.*.yml`.
- [x] Update `.gitmodules` for `infra/gateways/docker/portal/files`.
- [x] Update compose includes, `.env.example` paths, root helper/start scripts,
      CI Docker paths, and Dependabot docker/docker-compose directories.
- [x] Keep image tags and service names unchanged in this phase. No Postgres bump.
- [x] Move `docker/nginx-static` to `infra/docker/nginx-static` and update its
      Dependabot ignore entry.
- [x] Delete stale copies, unused scripts, dead env vars, and docs that still
      point at the old paths in the same change.

Local close-out on 2026-12-20: Compose config, nginx-static build, portal
submodule build, and a default WSL 2 stack start succeeded. Frontend and
core/events/statutory/summeruniversity/discounts/network/mailer healthchecks
returned 200 through Caddy. Postgres volumes were preserved. Caddy uses
the `infra/gateways/docker/` paths directly, so old `PATH_GATEWAYS=gateways/docker/`
values in existing `.env` files do not break startup. On 2026-12-21,
all 42 published checks for Phase 2 commit `a1379482a` passed, including
Windows workspace, frontend tests, and multi-platform image checks.

Exit: local Compose still starts the remaining default services, with paths
under `infra/`, the deleted stacks gone, and no stale copies of the moved or
deleted files left in the tree.

### Phase 3 - Move `apps` and `libs`

Recommendation: pilot one Node app, then move the rest in two batches.

- [x] Pilot `discounts` -> `apps/discounts`:
  - update its CI jobs, compose paths, Dockerfile context, Dependabot entries,
    semantic-release working directory, and docs links.
  - prove test, lint, docker build, and release dry-run.
- [x] Move the remaining Node APIs and frontend/e2e in one "layout" PR:
  - `core`, `events`, `frontend`, `network`, `statutory`, `summeruniversity`,
    `e2e`.
  - Update app-relative paths (for example `../packages/...`, `../frontend/...`,
    `../helper.sh`). Prefer workspace package references where possible.
- [x] Move `mailer` last and update its CI and Docker paths. Remove `dispatcher`
      after ADR-0017. Nothing outside the dispatcher published to RabbitMQ. The
      Elixir mailer stays, because services still send mail to it. Mailpit left with
      the dispatcher stack. The mailer's own smoke test still starts a temporary
      Mailpit.
- [x] Rename `packages/` -> `libs/` and add package manifests:
  - `@myaegee/api-types` with generated `*.ts` files and a `types`/`exports` entry.
  - `@myaegee/backend-test-utils` with explicit `exports` per helper.
  - Add both to `pnpm-workspace.yaml` via `libs/*`.
  - Replace path references (`libs/backend-test-utils/...`) with package
    imports or `pnpm --filter` commands.
- [x] Leave future capability libs (`shared`, `http-client`, `db`, `mail`,
      `core-client`) as placeholders only when they have an owner and first consumer.
      Do not create empty packages just to match the ADR tree.
- [x] Add `dist/` ignores for new libs. Neither new lib emits `dist/`, so no
      extra ignore was needed.

Local close-out on 2026-12-20, on Node 26.13.1 with existing Postgres volumes kept:

- `pnpm install --frozen-lockfile`, `pnpm lint`, and OpenAPI lint plus helper
  tests passed. Regenerating types did not change the committed `*.ts` files.
  On 2026-12-21, frozen offline install, workspace lint, and the complete
  OpenAPI check passed again after the move was committed.
- Backend suites: discounts 357, core 3045, events 1097, network 544,
  statutory 4029, summeruniversity 1634. Mail contract: 40. Mailer: 328.
- `docker compose config` succeeded. Discounts and the other Node images,
  frontend, mailer, and mail-transfer-agent built. The default stack started.
  Caddy `/` and the service healthchecks returned 200. Core and events seed
  through `../../libs/backend-test-utils/workspace-task.js`, so the images copy
  that file to `/usr/libs/backend-test-utils/`. (#2544 later moved it to
  `scripts/`.)
- Discounts semantic-release dry-run loaded the release plugins and declined to
  publish from `feature/monorepo-phase-3`.
- Old root folders `discounts/`, `core/`, `events/`, `network/`, `statutory/`,
  `summeruniversity/`, `frontend/`, `mailer/`, `e2e/`, `packages/`, and
  `dispatcher/` are gone. Compose hardcodes `apps/<name>/` paths, so stale
  `PATH_*` values in an existing `.env` do not break startup.
- On 2026-12-21, all 121 real-stack Playwright tests passed on Windows with one
  worker and a disposable Postgres container; 16 focused mocked desktop and
  mobile tests passed. Windows Compose config and the discounts amd64 image
  smoke check passed. The review fixed coverage-gate CI invocations and enabled
  Windows CI on phase branches. The full mocked suite and combined frontend coverage
  were later verified by hosted CI on phase 3 head `7f6485dd9`.

Exit: deployables live under `apps/` or `tests/e2e/`, shared packages live under
`libs/`, and `dispatcher/` is gone. No app imports another app by relative path,
except that the services' tests load the mail contract hook of the mailer.

### Phase 4 - One Node service Dockerfile

Goal: `infra/docker/node-service/Dockerfile`, repo root build context,
`--build-arg APP=<name>`.

- [x] Add a shared Dockerfile for the six Node APIs with a frozen filtered pnpm
      install, production deploy, non-root runtime, per-service bootstrap and version
      injection. It retains core state and summeruniversity media directories.
- [x] Pilot core, then switch the other APIs, Compose, CI release builds, the
      multi-platform check, Dependabot and build documentation to the shared file.
      Remove the six obsolete API Dockerfiles; retain frontend, mailer and nginx-static.
- [x] Build and smoke-test all six amd64 images, including pg, Sequelize, the
      database helper, version injection and non-root user. Core started against a
      disposable Postgres, applied 41 migrations and served HTTP 200. Core arm64
      loaded bcrypt and sharp. An invalid APP failed; a source-only edit reused the
      dependency-install layer. Windows Compose config, hadolint and shellcheck passed.
- [x] Run the shared images on an isolated Windows development stack. The frontend
      and all six API healthchecks passed; a core database marker survived a Compose
      rebuild. Test containers and the temporary network were removed; volumes remain.
- [x] Pass phase 4 hosted CI, including the complete amd64/arm64 image matrix and
      Windows workflow. On 2026-12-21 all published checks passed for phase 3 head
      `7f6485dd9` and phase 4 head `16ed66adf`; the mail-transfer-agent smoke passed.

Exit: all API images build from one Dockerfile, source-only changes reuse the
install layer, existing volumes remain usable, and hosted checks pass.

### Phase 5 - CI and tooling on pnpm

The package-manager swap itself landed in Phase 1, before the moves.

- [x] Replace every `node/install-packages` npm block with a pnpm install step
      (Corepack or the pnpm orb/action) using `pnpm install --frozen-lockfile`.
- [x] Cache the pnpm store instead of per-app `node_modules`.
- [x] Evaluate scoped installs. Every job keeps the full workspace install: with the
      pnpm cache it takes 2 to 3 seconds, so a filtered install per job gains nothing.
- [x] Update all `working_directory`, `app-dir`, coverage output, and Docker `-f`
      paths for the current tree.
- [x] Update OpenAPI jobs to use `pnpm --filter @myaegee/backend-test-utils`.
      Type generation still runs from the root `openapi-typescript` script and
      writes `libs/api-types`.
- [x] Update semantic-release jobs to run in `apps/<name>` with pnpm. The
      GitHub App token script is resolved from the repository root.
- [x] Update Codecov flags/paths and Dependabot directories for `apps/` and
      `libs/`.
- [x] Evaluate CI path filters. Keep full workflows for now: shared code and
      lockfile changes affect multiple apps, and filtering needs a design that keeps
      required checks and Codecov coverage aggregation reliable. Nx remains deferred.
- [x] Validate a fresh full install, OpenAPI and helper checks, Codecov upload
      count, and all seven backend coverage ratchets. The discounts semantic-release
      dry run loaded its plugins and declined release on the phase branch.
- [x] Pass the phase 5 hosted workflows, including frontend coverage and Windows. Phase 4 and 5 hosted checks passed on 2026-12-21.

Exit: CI uses one package manager, one lockfile, and no job installs the same
workspace from a subdirectory.

### Phase 6 - Docs and cleanup

- [x] Update README and CONTRIBUTING: pinned pnpm install, new paths, root
      commands, no `vagrant up` as the default.
- [x] Update `docs/testing/*` path references.
- [x] Update `docs/adr/README.md` and ADR-0006 related-source paths.
- [x] Check for tracked nested npm lockfiles (none remain) and remove stale
      contributor and test documentation paths found in this review.
- [x] Complete the stale generated-file and move-only-shim audit before closing
      phase 6. No tracked root app folders, nested npm lockfiles, or move-only shims
      remain. Broken relative docs links, leftover app and test paths, and the events
      Docker build instructions were fixed.
- [x] Add a short "where do I put code?" section to CONTRIBUTING.
- [x] Pass the phase 6 hosted checks and verify the onboarding flow from a fresh
      Windows checkout with a non-WSL Docker backend when available. On 2026-12-21
      all published checks passed for phase 6 head `0bb2004fc`. The Windows launcher
      `config` action succeeded on this machine. Docker Desktop here is the Linux
      engine, so a non-WSL backend was not available for a fresh checkout start.

Exit: a new contributor can clone, install pnpm 12.28.0 (`npm install -g pnpm@12.28.0`),
`pnpm install`, and run the documented Compose path without reading old Vagrant
instructions.

### Phase 7 - Oxlint and oxfmt foundation (ADR-0007)

- [x] Pin compatible Oxlint and oxfmt versions, add root scripts and shared
      configuration, and enable the stable Oxlint groups as errors for backend JS.
- [x] Inventory existing ESLint rules, custom rules and suppressions. Pilot on
      discounts; preserve behavioral and security checks until equivalent coverage
      exists, document intentional differences, and keep CI green during migration.
- [x] Move the six Node APIs and `libs/backend-test-utils` to Oxlint and oxfmt in
      one PR, drop their ESLint configs, and enable the stable rule groups together
      rather than one group at a time. Leave the `nursery` group off except named
      rules such as `no-undef`.
- [x] Move the end-to-end tests to Oxlint: their own rules as a JS plugin, the rules
      that need types with tsrs. Keep Vue 2 ESLint until the app is replaced. Adopt Ox
      for the later React app. Keep vertical whitespace as a review convention; verify
      Windows, Linux, editors and CI.

Retained ESLint owners and exit conditions:

- `apps/frontend`: Vue 2 template and a11y rules until the Vue app is removed or
  Ox covers those checks; exit when the React app (ADR-0016) replaces it.

Exit: the root Ox commands and backend correctness gate run in local and CI
workflows; retained ESLint exceptions have explicit owners and exit conditions.

### Phase 8 - Discounts test and module pilot (ADR-0011)

- [ ] Migrate discounts Jest to Vitest with V8 coverage, keeping the 100% gate,
      OpenAPI response coverage, test isolation and CI reporting. Add justified tests
      for coverage differences; do not lower ratchets.
- [ ] In a separate PR, convert discounts CommonJS to ESM without behavior change.
      Verify startup, migrations, mocks, release jobs and the shared Docker image.

Exit: the existing discounts API, database behavior and browser flows remain
compatible, with both test and module transitions independently green.

### Phase 9 - Discounts TypeScript pilot (ADR-0002, ADR-0011)

- [ ] Run TypeScript directly with Node's native type stripping; add `tsc --noEmit`
      and Ox checks in CI. Use ESM, explicit `.ts` relative imports, erasable syntax
      and `verbatimModuleSyntax`; enable strictness by directory and ban explicit any.
- [ ] Convert discounts incrementally with types and required type guards only;
      use generated request/response types, retain JavaScript interoperability, and
      introduce typed shared libraries only for a proven first consumer.
- [ ] Verify development and production images, tests, coverage, OpenAPI and
      source-only build caching on Windows/Linux and both image architectures.

Exit: discounts runs as TypeScript with no build-time transpilation or intended
behavior change, with type checks and the existing coverage gates green.

### Phase 10 - Discounts Express 5 and Zod contract (ADR-0002, ADR-0010)

- [x] Upgrade discounts to Express 5. All six services already run it.
- [ ] Compare `zod-openapi`, oRPC and ts-rest on discounts and choose one. ADR-0010
      (point 9) lists what the tool must keep; `zod-openapi` is the starting point.
      Record the choice in ADR-0010.
- [ ] Put the validation middleware and the helper for the 422 response in the shared
      library (ADR-0010, point 7). It is the first library that a service imports in
      production, so check that the shared Dockerfile brings it into the image (ADR-0006).
- [ ] Make Zod the contract source and generate the committed `openapi.yaml` and the
      types from it. The conversion PR proves that the contract stayed the same, or
      lists and explains every difference (ADR-0010, point 4).
- [ ] Keep the request schemas in a contract module without server-side imports, and
      publish it as a workspace library, so that forms can use the same rules and messages
      (ADR-0010, point 8).
- [ ] Turn on runtime validation in the same PR, in place of the hand-written shape
      checks. That PR lists which requests are now accepted or rejected differently
      (ADR-0010, point 5).
- [ ] Preserve the 100% coverage and OpenAPI gates; verify browser flows, images
      and documented API changes before release.

Exit: discounts runs Express 5 with a tested Zod-derived contract, and every
changed answer to a request is listed and reviewed.

### Phase 11 - Discounts Drizzle pilot (ADR-0008, ADR-0012)

- [ ] Add `@myaegee/db` in `libs/db` with only the shared plumbing: the connection
      helper, the Drizzle configuration, the `migrate` command and `timestamps()`.
      The tables and migrations of discounts stay in `apps/discounts`.
- [ ] Make the baseline as in ADR-0012 (point 2): compare the schema that the Sequelize
      migrations build with production, fix any drift first, and turn the result into
      migration `0000`. Mark it as applied on existing databases and delete the
      Sequelize migrations.
- [ ] Replace the Sequelize models and queries with Drizzle, pinned to an exact version
      (ADR-0012, point 1). The model validators go away: rules about the request alone
      are in Zod by now, rules that need the database stay in the handlers.
- [ ] Run migrations as a separate step before the app starts, under their own database
      user. The app's user can no longer change the schema. `compose.yaml` runs the
      same step locally; the production step belongs in the private infra repo.
- [ ] Test the migration on a copy of an existing database and on an empty one, and check
      that the previous release still works after it (ADR-0012, point 4).

Exit: discounts has no Sequelize left, its migrations run as a separate step, and
rolling back is deploying the previous version. Discounts has now done every step
of ADR-0011, so the plan for the other services can be adjusted to what it showed.

### Phase 12 - Remaining backend migration waves (ADR-0002, ADR-0011)

Starts after phase 11: the other services wait until discounts has done every step.

- [ ] Apply the proven Vitest, ESM, TypeScript, Zod and Drizzle steps, in that order, to
      core, events, network, statutory and summeruniversity, one service and step per PR.
- [ ] Preserve each service's coverage, API and release gates; verify shared
      package consumers, Windows/Linux development and image compatibility each wave.
- [ ] Migrate shared libraries to typed ESM only when consumers are ready; do not
      force a big-bang conversion or introduce application-to-application imports.

Exit: the Node API services and their actively shared libraries meet ADR-0002 and
ADR-0008, and no service uses Sequelize; remaining JS exceptions and follow-up
ownership are documented.

### Phase 13 - Observability transition (ADR-0002, ADR-0019)

- [ ] Write the ADR that ADR-0019 leaves open: which backend and tools receive the
      telemetry and alert on errors. It also decides which personal data must stay out
      of the telemetry, which no ADR covers yet.
- [ ] Add the shared OpenTelemetry library to the services one by one: traces, metrics and
      logs over OTLP to a configured endpoint, and nothing sent without one. Write
      structured JSON logs to stdout, with a request id that travels between services.
- [ ] Demonstrate error alerting and operational ownership, then remove Bugsnag
      from all services in one PR as ADR-0019 specifies; verify every service.

Exit: the team can observe and receive actionable alerts for migrated services;
Bugsnag remains in place until equivalent alerting has been demonstrated.

## Verification per phase

Run at minimum on Node 26 with Postgres available.

```bash
pnpm install --frozen-lockfile
pnpm run format:check
pnpm lint
# Run backend suites in CI-style shards, then merge and check coverage.
# Run the mocked and real-stack Playwright suites using docs/testing/running.md.
pnpm run openapi:check
```

For moves, also validate Compose, build the affected image and start one real stack:

```bash
docker compose -f infra/compose/base.yml config
docker build -f infra/docker/node-service/Dockerfile --build-arg APP=core .
docker compose -f infra/compose/base.yml -f apps/core/docker/docker-compose.yml config
```

Do not mark a phase done on local install alone. CI must pass from a clean cache at
least once.

## Risks and mitigations

| Risk                                              | Mitigation                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Lockfile conversion changes dependency resolution | Phase 1 is a standalone PR; no moves or refactors in it. Run all app tests before deleting npm lockfiles.                  |
| pnpm strictness exposes hidden dependencies       | Add missing deps to the owning app instead of enabling global hoisting. Track exceptions with a comment and remove them.   |
| Windows path/symlink friction                     | pnpm uses junctions on Windows; keep scripts in Node/pnpm, not shell-only. Test on Windows before the layout PR.           |
| Docker build context gets huge                    | Root context with `.dockerignore`; copy only the app and its filtered workspace deps. Pilot on one app.                    |
| CI path edits break release jobs                  | Update release and Docker jobs in the same PR as the move; use `git grep` for the old path.                                |
| Two trees during migration                        | Avoid long-lived dual paths. Move a whole folder and update all references in one PR. Delete the old tree in that same PR. |
| Stale files after a move                          | Do not keep deprecated code, unused scripts, old compose or docs paths, or leftover folders. Git history is enough.        |
| Nx pressure returns                               | Keep task names script-based; if needed, Nx can be added later without undoing pnpm.                                       |

## Decisions made before Phase 1

| Topic                                  | Decision                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| pnpm version                           | **Pin the current stable pnpm at migration time via `packageManager` and `engines.pnpm`** |
| `e2e` location                         | **`tests/e2e`** (ADR-0006 amendment)                                                      |
| `libs/api-types` package name          | **`@myaegee/api-types`**                                                                  |
| `libs/backend-test-utils` package name | **`@myaegee/backend-test-utils`**                                                         |
| Compose entrypoint                     | **Root `compose.yaml` includes `infra/compose/base.yml`**                                 |
| `secrets/` location                    | **Stay at repo root as ignored local state**                                              |
| Vagrant files                          | **Delete in Phase 2** (ADR-0005). Do not keep them as archaeology                         |
| One Dockerfile rollout                 | **Pilot `core`, then batch the other APIs**                                               |

## Open questions

- Is the root `compose.yaml` the only supported entrypoint, or do we keep
  stack-specific compose files as documented shortcuts?
