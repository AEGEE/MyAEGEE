# ADR-0011: Backend migration path (platform first, then one service at a time)

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

ADR-0001, ADR-0002, ADR-0006 and ADR-0008 decided where we are going: pnpm workspaces, TypeScript on Express v5, Zod, `apps/` / `libs/` / `infra/`, Drizzle. They didn't decide in what order we get there.

Where we are today:

- The repo is still **npm workspaces** with a `package-lock.json` per service. There is no `pnpm-workspace.yaml`.
- Each service's Docker image is built from its own folder with `npm ci`, so a shared library can't reach the image.
- The services are **CommonJS**, tested with **jest 30**, with a 100 % coverage gate per service. They run on Node 26 in CI and in the images.
- Every service has a test suite and an OpenAPI file checked against its routes, so changes can be made with little risk.

Each service has three changes coming: TypeScript, Zod (ADR-0010) and Drizzle (ADR-0008, ADR-0012).

## Options

### Order of the work

| Option                                                              | Upside                                         | Downside                                               |
| ------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| Service by service, all steps before the next service               | Each service is done once                      | Shared helpers designed six times, or guessed up front |
| One step at a time across all services                              | Shared tooling built once per step             | Every service is half old, half new for a long time    |
| **One pilot service through all steps, then the rest step by step** | The pilot shows what the shared libraries need | The pilot takes longer than one step                   |

### What comes before the pilot

| Option                                                          | Upside                                                                                         | Downside                                                |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Platform first: pnpm, Docker from the root, CI, folder move** | The pilot builds its helpers in a real shared library; each file is moved once, then converted | Bigger first phase; open PRs must rebase                |
| pnpm and Docker first, folder move later                        | Pilot starts sooner                                                                            | Every path changes again in the middle of the migration |
| Pilot first, helpers inside the service                         | Fastest start                                                                                  | The pilot doesn't test the helpers as a shared library  |

### How TypeScript runs

| Option                                            | Upside                                                                          | Downside                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **Node's built-in type stripping, no build step** | Images run `.ts` directly; stack traces point at real lines; nothing to compile | Only erasable syntax (no `enum`, namespaces or parameter properties) |
| A compile step (tsc or swc)                       | All TypeScript syntax                                                           | Build stage, `dist/`, source maps                                    |

## What I propose

### 1. Platform phase

One series of PRs before any service changes:

- the pnpm workspace with one root lockfile;
- Docker images built from the repo root, each image with only its own dependencies (for example `pnpm deploy --filter <service>`);
- CI that runs a service's jobs when a shared library it depends on changes;
- the folder move from ADR-0006: `apps/`, `libs/` (today's `packages/` is renamed), `infra/`, and `tests/e2e/`.

**Open PRs rebase onto the new layout.** Nothing waits for them.

**CI stays on CircleCI** and is adapted in this phase. Whether to move to GitHub Actions later is not decided yet (#2262).

### 2. The discounts pilot

**discounts** (the smallest service) goes through every step first. It shows what the shared libraries need (Zod middleware, the 422 helper, Drizzle connection helpers, the migration commands) and whether the plan holds. The other services follow step by step after that.

### 3. The steps for each service

1. **jest → Vitest**, while the code is still JavaScript and CommonJS.
2. **CommonJS → ESM**, still JavaScript.
3. **JavaScript → TypeScript**, types only.
4. **Zod conversion** (ADR-0010). This is the step that changes behaviour.
5. **Sequelize → Drizzle** (ADR-0012).

The tests stay green at 100 % after each step. Steps 1 to 3 change no behaviour. A reviewer only checks that nothing else crept in.

Vitest comes first because `jest.mock` doesn't work on ESM code. Each service moves to Vitest in its own wave, not all at once in the platform phase.

### 4. TypeScript rules

- **Node's built-in type stripping, no build step.** Images run `node src/….ts`. Type checking is a CI job (`tsc --noEmit`, later perhaps tsgo).
- `tsconfig`: `erasableSyntaxOnly`, `verbatimModuleSyntax`, `.ts` in relative import paths. `strict` is turned on per directory, as soon as that directory can be made clean.
- **ESM.** In CommonJS, TypeScript types every `require()` result as `any`, and the typed CommonJS form (`import x = require()`) needs a compiler. So typed code without a build step means ESM.
- **`any` is banned by lint** (Oxlint `no-explicit-any`). Code that doesn't know a type uses `unknown` and narrows it.
- **Types only in step 3:** no refactors, no moved logic. Handlers use the generated request and response types.

### 5. Coverage through the Vitest switch

Vitest uses the **V8 coverage provider**. V8 counts some branches differently from jest's Istanbul. **The gate stays 100 %.** The switch PR covers what V8 newly reports, or excludes it with a comment that says why.

### 6. Zod before Drizzle

Zod comes first and Drizzle later. The Zod schemas are written by hand. The API contract is the source (ADR-0010), so Drizzle doesn't generate the API schemas.

## Benefits I see

- Shared libraries are designed once, on a real service.
- Each PR has one kind of change, so reviews are quick.
- No build step: what runs is what is in the repo.

## Consequences / tradeoffs

- The platform phase is large, and every open PR must rebase onto the new layout.
- Until the last service is done, the repo has services on both stacks.
- Some rules of the TypeScript migration (only erasable syntax) apply to every contributor.
- With `any` banned, step 3 sometimes needs a small type guard where a value's type isn't known. That's allowed in a "types only" PR as long as behaviour stays the same.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: pilot then waves, and start with discounts.
- Platform phase first, including the folder move. Open PRs can rebase.
- Native type stripping; switching to ESM early is fine; move to Vitest.
- V8 coverage with the gate kept at 100 %; each service switches to Vitest in its own wave.
- Zod first, Drizzle later.
- Stay on CircleCI for now; a GitHub Actions move is to be discussed later.
- `any` banned by lint; `strict` per directory as soon as possible.

## Related sources

- ADR-0001, ADR-0002, ADR-0006, ADR-0008, ADR-0010, ADR-0012
- [docs/testing/coverage.md](../testing/coverage.md)

## Open questions for the team

- Move CI to GitHub Actions (#2262)? Not decided.
