# Monorepo train plan

- Status: **Phases 0–6 are implemented in stacked branches; phase 7 lands Oxlint and oxfmt for backend-owned trees. Later phases plan ADR-0002.**
- Date: 2026-12-10 (review updated 2026-12-21)
- Source decisions: ADR-0001 (pnpm, no Nx), ADR-0005 (Docker-only local dev), ADR-0006 (`apps` / `libs` / `infra`), ADR-0011 (platform phase, then pilot)
- Follow-on decisions: ADR-0002 (TypeScript / Express 5), ADR-0007 (Oxlint / oxfmt), ADR-0010 (Zod), ADR-0011 (migration order), and ADR-0019 (observability). Drizzle, PostgreSQL and release-please remain separate trains.

## Scope

Phases 0–6 establish the monorepo platform. Phases 7–12 add the incremental
lint and backend migration from ADR-0002 and ADR-0007. Each phase is a separate
reviewable PR or PR stack; the ORM migration remains a separate train.

In scope:

- Move from root npm workspaces to **pnpm workspaces**, pinned with `packageManager`
  (Node 26 no longer bundles Corepack).
- Move deployables under `apps/`, shared code under `libs/`, platform code under `infra/`.
- Build Node service images from one Dockerfile with `--build-arg APP=<name>`.
- Update CircleCI, Dependabot, Codecov, semantic-release, docs and local scripts for the new paths.
- Remove nested `package-lock.json` files and the root npm lockfile.
- Follow with the Oxlint/oxfmt platform and the discounts-first TypeScript,
  Express 5 and Zod migration; retain existing behavior until the contract step.
- Do not keep stale files. After a move or deletion, old folders, shims, dual
  paths, unused scripts, dead env vars, and leftover docs go away in the same
  change. Git history is enough for archaeology.

Out of scope (separate trains):

- Nx. Revisit only if CI/cache/boundaries hurt (ADR-0001).
- Sequelize -> Drizzle and Postgres 18 bumps (ADR-0008/0009/0012).
- Production and ITC Caddy cutover (ADR-0003); local Caddy is already present.
- Vue 2 -> React (ADR-0016).
- Prod/ITC infrastructure (ADR-0003).
- Replacing semantic-release with release-please (ADR-0014); keep existing release wiring working until that train.

## Current state (platform branch snapshot)

- Root workspace is pnpm (`pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packageManager: pnpm@12.28.0`); the nine nested `package-lock.json` files are deleted.
- Phase 3 moved the Node APIs, frontend, and mailer to `apps/<name>/`, moved
  `e2e/` to `tests/e2e/`, renamed `packages/` to `libs/`, and deleted `dispatcher/`.
  The Phase 1 notes above are the pre-move snapshot.
- `libs/api-types` is `@myaegee/api-types`. `libs/backend-test-utils` is
  `@myaegee/backend-test-utils`. Both are workspace packages.
- Six Node APIs use `infra/docker/node-service/Dockerfile`; frontend and mailer
  retain their own images. Phase 4 validates both CPU architectures in CI.
- Vagrant files are deleted in Phase 2. Root scripts (`Makefile`, `helper.sh`,
  `start.sh`) still wrap Compose until a later local-dev cleanup.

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
  api-types/            # generated OpenAPI types, becomes a workspace package
  backend-test-utils/   # shared Jest/OpenAPI helpers, becomes a workspace package
  db/                   # later: Drizzle/connection plumbing only
  http-client/          # later: HttpClient
  mailing/              # later: MailerClient
  core-client/          # later: CoreClient
  shared/               # later: cross-cutting primitives in purpose folders
tests/
  e2e/
infra/
  compose/
    base.yml
    stacks/
      compose.dev-tools.yml
      compose.pass-manager.yml
      compose.survey.yml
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

| Current                                        | Target                                          | Notes                                                                                     |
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
| `libs/api-types/`                              | `libs/api-types/`                               | Add `package.json`, `@myaegee/api-types`                                                  |
| `libs/backend-test-utils/`                     | `libs/backend-test-utils/`                      | Add `package.json`, `@myaegee/backend-test-utils`                                         |
| `docker/nginx-static/`                         | `infra/docker/nginx-static/`                    | Shared nginx image                                                                        |
| `gateways/`                                    | `infra/gateways/`                               | Includes the `portal/files` submodule path                                                |
| `monitor/`                                     | deleted                                         | ADR-0019: old monitoring stack, not moved                                                 |
| `monitor-agents/`                              | deleted                                         | ADR-0019: old host metrics and log shipping, not moved                                    |
| `dev-tools/docker/`                            | `infra/compose/stacks/compose.dev-tools.yml`    | Compose-only stack. Filename stays Dependabot-readable                                    |
| `pass-manager/docker/`                         | `infra/compose/stacks/compose.pass-manager.yml` | Compose-only stack. Runtime vault data stays in ignored `pass-manager/docker/bw-data/`    |
| `survey/docker/`                               | `infra/compose/stacks/compose.survey.yml`       | Compose-only stack                                                                        |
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
      Recheck the baseline again at merge time. The coordination freeze belongs
      immediately before Phase 2's path moves, not during Phase 1, which
      deliberately keeps the current paths.
- [x] Pin the pnpm version with `packageManager` and `engines.pnpm`
      (pnpm `12.28.0`).
- [x] Confirm `e2e` target (`tests/e2e`) and `libs` package names.
- [x] Inventory path-sensitive configuration; re-run the search before each move:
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
per-app Dockerfile. The install paths stay current until Phase 3; Phase 5's
install/Docker items below only need a path pass after the moves.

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
    `minimumReleaseAge: 0` disables the new release quarantine, and `allowBuilds`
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
      the remote on 2026-12-20 and had a successful combined status. Recheck it at
      merge time.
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
      until a later frontend / ORM train. Workspace `pnpm audit --prod --json`,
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
the later frontend and ORM trains. Phase 2 path moves stay untouched.

### Phase 2 - Move `infra` first (no app code)

Non-Node folders are safer to move and prove the path-update process.
This phase is local infra only. Cloud and ITC stay in the private infra repo.
Work lives on `feature/monorepo-phase-2`, branched from `feature/monorepo`.

- [x] Coordinate a brief freeze of path-sensitive work immediately before the
      first move. Phase 1 is not on `stable`, so this branch starts from
      `feature/monorepo` at `192d76650` rather than a new `origin/stable` refresh.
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
returned 200 through Caddy. Postgres volumes were preserved. Caddy and the
portal now use the `infra/gateways/docker/` paths directly, so old
`PATH_GATEWAYS=gateways/docker/` values in existing `.env` files do not break
startup. Existing checkouts with `.init` now sync and initialize the portal
submodule at `infra/gateways/docker/portal/files` before Compose build or start.
Bitwarden still mounts `pass-manager/docker/bw-data/`. On 2026-12-21,
all 42 published checks for Phase 2 commit `a1379482a` passed, including
Windows workspace, frontend tests, and multi-platform image checks. The final
PR head must also pass its checks before merging.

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
- [x] Leave future capability libs (`shared`, `http-client`, `db`, `mailing`,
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
  that file to `/usr/libs/backend-test-utils/`.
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
  were later verified by hosted CI on phase 3 head `7f6485dd9`. Phase 6 still
  owns the broader contributor rewrite.

Exit: deployables live under `apps/` or `tests/e2e/`, shared packages live under
`libs/`, and `dispatcher/` is gone. No app imports another app by relative path.
Each app still has its own Dockerfile.

### Phase 4 - One Node service Dockerfile

Goal: `infra/docker/node-service/Dockerfile`, repo root build context,
`--build-arg APP=<name>`. Work is based on `feature/monorepo-phase-3`.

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
      Recheck the final PR heads at merge time.

Exit: all API images build from one Dockerfile, source-only changes reuse the
install layer, existing volumes remain usable, and hosted checks pass.

### Phase 5 - CI and tooling on pnpm

The package-manager swap itself landed in Phase 1, before the moves. Items here
that mention new paths remain open for the layout PR.

- [x] Replace every `node/install-packages` npm block with a pnpm install step
      (Corepack or the pnpm orb/action) using `pnpm install --frozen-lockfile`.
- [x] Cache the pnpm store instead of per-app `node_modules`.
- [x] Evaluate scoped installs. The discounts lint job now installs `discounts...`
      from the root lockfile: a fresh Windows store installed 952 packages and the
      exact CI lint command passed; expanding to the full workspace added 677 more.
      Keep other jobs on the full install until each job is validated independently.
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
- [x] Pass the phase 5 hosted workflows, including filtered discounts lint,
      frontend coverage and Windows. Phase 4 and 5 hosted checks passed on 2026-12-21.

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
- [x] Keep Vue 2 ESLint and e2e custom/type-aware lint until replaced or proven
      equivalent. Adopt Ox for the later React app. Keep vertical whitespace as a
      review convention; verify Windows, Linux, editors and CI.

Retained ESLint owners and exit conditions:

- `apps/frontend`: Vue 2 template and a11y rules until the Vue app is removed or
  Ox covers those checks; exit when the React app (ADR-0016) replaces it.
- `tests/e2e`: custom `--rulesdir` rules and type-aware typescript-eslint until
  those checks move to Ox or an equivalent gate.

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
- [ ] Adopt Zod as the contract source and generate OpenAPI/types as ADR-0010
      requires. Review behavior-changing validation separately with explicit API
      compatibility, error-response and client tests.
- [ ] Preserve the 100% coverage and OpenAPI gates; verify browser flows, images,
      migration safety and documented API changes before release.

Exit: discounts runs Express 5 with a tested Zod-derived contract and no
unreviewed API changes. Its later Drizzle pilot follows ADR-0008/0012 separately.

### Phase 11 - Remaining backend migration waves (ADR-0002, ADR-0011)

- [ ] Apply the proven Vitest, ESM, TypeScript and Zod steps to core,
      events, network, statutory and summeruniversity one service and step per PR.
- [ ] Preserve each service's coverage, API and release gates; verify shared
      package consumers, Windows/Linux development and image compatibility each wave.
- [ ] Migrate shared libraries to typed ESM only when consumers are ready; do not
      force a big-bang conversion or introduce application-to-application imports.

Exit: the Node API services and their actively shared libraries meet ADR-0002;
remaining JS exceptions and follow-up ownership are documented.

### Phase 12 - Observability transition (ADR-0002, ADR-0019)

- [ ] Introduce the shared OpenTelemetry instrumentation incrementally with the
      configured backend, redaction and correlation requirements from ADR-0019.
- [ ] Demonstrate error alerting and operational ownership, then remove Bugsnag
      from all services in one PR as ADR-0019 specifies; verify every service.

Exit: the team can observe and receive actionable alerts for migrated services;
Bugsnag remains in place until equivalent alerting has been demonstrated.

## Verification per phase

Run at minimum on Node 26 with Postgres available. The Compose commands below
apply after the Phase 2 move; for Phase 1 use the current Compose files.

```bash
pnpm install --frozen-lockfile
pnpm run lint:ox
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
| Submodule breaks in `gateways` move               | Update `.gitmodules` and re-run `git submodule sync`; verify shallow clones in CI.                                         |
| Two trees during migration                        | Avoid long-lived dual paths. Move a whole folder and update all references in one PR. Delete the old tree in that same PR. |
| Stale files after a move                          | Do not keep deprecated code, unused scripts, old compose or docs paths, or leftover folders. Git history is enough.        |
| Nx pressure returns                               | Keep task names script-based; if needed, Nx can be added later without undoing pnpm.                                       |

## Decisions needed before Phase 1

Recommended defaults in bold:

| Decision                               | Recommendation                                                                            |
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
