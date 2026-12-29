# Contributing to MyAEGEE

## Commit Message Guidelines

We use [Conventional Commits](https://www.conventionalcommits.org/) with MANDATORY scopes.

### Format

```text
<type>(<scope>): <subject>
<BLANK LINE>
<body>
<BLANK LINE>
<footer>
```

### Scopes

**Module scopes** (use when changing a specific module):

- `core`, `events`, `frontend`, `discounts`
- `network`, `statutory`, `summeruniversity`, `mailer`
- `e2e` - the browser tests in `tests/e2e/`

**Infrastructure scopes** (use for CI/Docker/root-level changes):

- `ci` - CircleCI configuration
- `docker` - Docker compose or Dockerfiles
- `infra` - Local infrastructure and operational scripts in `infra/`
- `deps` - Dependencies
- `deps-dev` - Development dependencies
- `monorepo` - Monorepo-wide changes
- `docs` - Documentation
- `readme` - README files

### Examples

```bash
# Adding a feature to core module
git commit -m "feat(core): add OAuth2 authentication support"

# Fixing a bug in frontend
git commit -m "fix(frontend): resolve infinite scroll pagination"

# Updating CI configuration (no release)
git commit -m "chore(ci): upgrade CircleCI Node image to 22.20"

# Documentation change
git commit -m "docs(readme): add API documentation link"

# Breaking change
git commit -m "feat(core)!: migrate to PostgreSQL 17

BREAKING CHANGE: PostgreSQL 15 is no longer supported"
```

### Pre-commit hooks

Root Husky runs `lint-staged` on commit:

- Everything oxfmt supports (JS, TS, JSON, YAML, Markdown): oxfmt. The code of the Vue app is left alone
- Backend and helper JS, and the end-to-end tests with their own rules: Oxlint. It only reports: some of its fixes change what the code does, so run `pnpm exec oxlint --fix <file>` yourself and read the result
- Frontend JS/Vue: the frontend ESLint config
- Markdown: markdownlint, with the rules in `.markdownlint-cli2.yaml`. It only reports too

Commit messages are validated by `commitlint` in the same hook set.

### Commit Validation

Commits are validated by `commitlint` via a git hook. If your commit fails validation:

```bash
# Error example
⧗   input: fix: something
✖   subject may not be empty [scope-empty]

# Fix by adding scope
git commit -m "fix(core): something"
```

## Release Process

### Automated Releases

This monorepo uses **independent versioning** with `semantic-release-monorepo` - each module releases independently when it has changes.

**How it works:**

- The `semantic-release-monorepo` plugin only looks at commits that change files inside a module's folder (for example `apps/core/`). The commit's scope doesn't matter for this: a `fix(core):` commit that only changes files in `apps/events/` releases `events`, not `core`.
- Of those commits, the type decides whether there is a release (see [Version Bumping](#version-bumping)).
- Pull requests are squash-merged into one commit, titled with the PR title (or, for a PR with a single commit, that commit's title). That title's type decides the release for every module whose files the PR changes.

**Workflow:**

1. Create feature branch from `stable`
2. Make changes with properly scoped commits
3. Push and create Pull Request
4. After approval, click **Merge when ready** to add the PR to the [merge queue](#merge-queue)
5. After the merge, CI automatically:
   - Determines affected modules based on the files each commit changes
   - Runs semantic-release for each affected module
   - Creates version tags (e.g., `core@1.40.2`)
   - Builds and pushes Docker images
   - Creates GitHub releases, with the release notes

**Where the version lives:** in the release tags. Releases don't commit to `stable` (the per-module release jobs run at the same time and would race each other pushing), so each module's `package.json` keeps the placeholder version `0.0.0-development`. The Docker build writes the real version into the image's `package.json`, which the healthcheck and Bugsnag report: the release, such as `1.40.2`, or for a build without a release the last release and the commit, such as `1.40.2-g61b6c72` (`.circleci/package-version.sh`). The release notes are on [GitHub releases](https://github.com/AEGEE/MyAEGEE/releases); there are no CHANGELOG files.

### Merge queue

`stable` has a merge queue, so you don't have to update your branch when `stable` has moved on. Only resolve conflicts.

1. Click **Merge when ready** on the PR, or run `gh pr merge <number>`. You can do that before the approval and the checks are there: the PR then joins the queue when it has both.
2. GitHub makes a temporary branch, `gh-readonly-queue/stable/...`, with the newest `stable`, the PRs that are ahead in the queue and your PR. CircleCI runs the required checks on it.
3. When they pass, the queue squash-merges your PR.

If a check fails there, the PR leaves the queue and its timeline says why. If the failure has nothing to do with your PR, add it to the queue again.

### Release bot credentials

Releases are made by the **AEGEE Release Bot** GitHub App, not a personal account. Where its key is kept (a CircleCI context), how to regenerate or revoke it, and what its error messages mean: [docs/release-bot.md](docs/release-bot.md).

### Version Bumping

- `feat(module):` → Minor version bump (1.2.0 → 1.3.0)
- `fix(module):`, `perf(module):`, `refactor(module):` and reverts → Patch version bump (1.2.0 → 1.2.1)
- `feat(module)!:` or `BREAKING CHANGE:` → Major version bump (1.2.0 → 2.0.0)
- Other types (`chore`, `ci`, `docs`, `test`, `build`, `style`) → No release, whatever the scope

### Cross-Module Changes

When working on multiple modules simultaneously:

```bash
# Option 1: Separate commits (preferred)
git commit -m "feat(frontend): add user dashboard"
git commit -m "feat(core): add dashboard API endpoint"

# Both modules will release independently
```

### Infrastructure Changes

Changes outside the module folders (`.circleci/`, root `package.json`, `infra/`, `compose.yaml`) don't release any module, whatever their type or scope. The scopes `ci`, `docker`, `deps`, `deps-dev`, `monorepo` and `infra` only describe the change.

The same goes for files that several modules share: `libs/`, `pnpm-lock.yaml` (so also a security update of an indirect dependency) and `infra/docker/node-service/Dockerfile`. The images on `stable` are rebuilt with such a change, but they keep the old version number with the commit behind it, and there are no release notes.

To ship such a change as a release, the module needs one: merge it together with, or followed by, a `fix`/`feat` change to that module's files.

## Development Workflow

### Setup

Install Node.js 26.13 or newer, Git, and Docker Desktop (or Docker Engine with
Compose 2.24.4 or newer). Install the workspace's pinned pnpm version and its
dependencies from the repository root:

```sh
npm install -g pnpm@12.28.0
pnpm install --frozen-lockfile
```

Follow the [README installation instructions](README.md#installation) for the
Windows PowerShell or Linux/macOS Docker workflow. The PowerShell launcher needs
no Bash, Make or WSL shell. Docker Desktop can use a non-WSL backend where the
host supports it.

### Updating an older checkout

On 2026-12-28 the services moved to `apps/`, `packages/` to `libs/` and `e2e/` to
`tests/e2e/`, and npm was replaced by pnpm. After you pull that change into a checkout
from before it:

1. Run `pnpm install --frozen-lockfile` in the root of the repository.
2. Look at what stays behind in the old folders, also in the root of the repository. The
   ignore rules for these files moved along, so Git now shows them as untracked and
   `git add -A` would commit them. This lists them, without `node_modules`:

   ```sh
   git ls-files --others --exclude=node_modules/ -- core discounts events frontend mailer network statutory summeruniversity dispatcher e2e packages gateways
   ```

3. Save the files you want to keep. For example, `frontend/.env.local` belongs in
   `apps/frontend/` now.
4. Delete the rest. **This removes everything in the list for good**, and the old
   `node_modules` too. The double `f` is for the old portal, which is a Git repository
   of its own:

   ```sh
   git clean -ffdx core discounts events frontend mailer network statutory summeruniversity dispatcher e2e packages gateways
   ```

The local Docker stack changed as well: the network has a new name, and the portal, the
password manager and the survey tool are gone. The
[Caddy notes](docs/caddy-rollout.md#updating-an-older-checkout) say what to do.

### Where code goes

- `apps/<service>/`: deployable APIs, frontend and mailer; keep a feature with its owning app.
- `libs/`: shared packages used across apps; add an explicit workspace dependency.
- `tests/e2e/`: browser and cross-service tests; app-specific tests stay with their app.
- `infra/`: local Compose, gateway, shared images and operational scripts.
- `docs/`: decisions, plans and testing guidance.

Run checks from the root, selecting a service when appropriate:

```sh
pnpm run lint:ox
pnpm run lint:md
pnpm run format:check
pnpm lint
pnpm run openapi:check
pnpm --filter frontend run build
pnpm run test:backend        # all backend services
pnpm run test:backend core   # one service, or several: core events
```

`pnpm lint` runs Oxlint on everything but the end-to-end tests, then markdownlint, then
ESLint on the frontend, then the checks of the end-to-end tests (Oxlint with their own
rules and types, and more). Formatting is `pnpm run format` / `pnpm run format:check`.

Backend tests recreate test databases; use a dedicated local PostgreSQL server.
[Testing MyAEGEE](docs/testing/README.md) says which kind of test a change needs.
See [testing instructions](docs/testing/running.md) for setup, Windows commands,
and the real-stack and mocked browser suites in `tests/e2e/`.

### Creating a Pull Request

1. Create feature branch:

   ```bash
   git checkout -b feat/your-feature-name
   ```

2. Make changes with proper scoped commits

3. Push branch:

   ```bash
   git push origin feat/your-feature-name
   ```

4. Create PR targeting `stable` branch

5. Wait for CI checks to pass

6. Request review from maintainers

## Module versions

Release tags and [GitHub releases](https://github.com/AEGEE/MyAEGEE/releases)
are the source of truth for service versions.

## Questions?

If you have questions about contributing, please:

1. Check existing documentation
2. Open an issue for discussion
3. Ask in the AEGEE technical Slack channel
