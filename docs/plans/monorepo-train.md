# Monorepo train plan

- Status: **Phase 0 and Phase 1 complete. Inherited production audit findings and the Vue CLI `node-ipc` Node 26 mismatch are documented and deferred.**
- Date: 2026-12-10 (review updated 2026-12-20)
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

## Current state (Phase 1 branch snapshot)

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
combine a path move with an ORM, DB, or lint migration. Stop test processes and
remove temporary test containers after verification; preserve existing volumes
and any services not started for the test.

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

- [ ] Coordinate a brief freeze of path-sensitive work immediately before the
  first move; refresh the green `origin/stable` baseline at that time.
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
- [ ] Move `mailer` last and update its CI and Docker paths. Remove `dispatcher`
  only after confirming ADR-0017 still applies and no producers or deployment depend on it.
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
  and any still-supported non-Node services. "One Dockerfile" applies to Node services.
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
- [ ] Consider scoping installs with filters where CI only needs part of the workspace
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

Run at minimum on Node 26 with Postgres available. The Compose commands below
apply after the Phase 2 move; for Phase 1 use the current Compose files.

```bash
pnpm install --frozen-lockfile
pnpm -r lint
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
| `e2e` location | **`tests/e2e`** (ADR-0006 amendment) |
| `packages/api-types` package name | **`@myaegee/api-types`** |
| `packages/backend-test-utils` package name | **`@myaegee/backend-test-utils`** |
| Compose entrypoint | **Root `compose.yaml` includes `infra/compose/base.yml`** |
| `secrets/` location | **Stay at repo root as ignored local state** |
| Vagrant files | **Keep during this train; remove in the local-dev cleanup** |
| One Dockerfile rollout | **Pilot `core`, then batch the other APIs** |

## Open questions

- Is the root `compose.yaml` the only supported entrypoint, or do we keep
  stack-specific compose files as documented shortcuts?
