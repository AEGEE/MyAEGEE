# ADR-0007: Lint and format tool

- Status: **Accepted**
- Date: 2026-11-18
- Proposed by: me (for team review)
- Accepted: 2026-12-02
- Amended: 2026-12-06, open questions answered; 2026-12-28, oxfmt on its default settings and all stable rule groups at once.

## Context

Each Node service carries its own ESLint setup (and often Prettier). Configs drift. CI repeats the same job shape. Volunteers arrive with different editor defaults and argue about formatting in review instead of behavior.

I propose **one** lint/format tool for JS/TS in the monorepo so “make it green” is the same command everywhere.

## Options

| Option                                  | Upside                       | Downside                                |
| --------------------------------------- | ---------------------------- | --------------------------------------- |
| Keep per-app ESLint + Prettier          | Familiar                     | Drift; slow; many configs               |
| Shared ESLint config package + Prettier | One policy                   | Still two tools and plugin trees        |
| dprint + ESLint                         | Fast format                  | Still ESLint complexity                 |
| **Biome** (lint + format)               | Fast; one config; fewer deps | Rule set differs from classic ESLint    |
| Oxlint + separate formatter             | Very fast lint               | Younger ecosystem; still split format   |
| “No standard; editor whatever”          | Max freedom                  | Inconsistent PRs; painful for reviewers |

## What I propose

I propose **Biome** as the default linter and formatter for JavaScript/TypeScript. Root `biome.json` plus Nx `lint` targets. Drop per-app ESLint/Prettier as we touch apps.

## Vertical whitespace

I propose a readability convention on top of Biome: put a blank line between declarations, checks (`if`, `switch`), loops, and calls that do different jobs, and before `return`. Short groups of the same kind (for example several `const` lines that belong together) can stay together.

Biome does not enforce this. It keeps blank lines you write but never adds them, and the maintainers have declined an equivalent of ESLint's `padding-line-between-statements`. So today this is a review convention. Ways to enforce it later:

| Option                                                        | Upside           | Downside                        |
| ------------------------------------------------------------- | ---------------- | ------------------------------- |
| Review convention only                                        | No extra tooling | Relies on people noticing       |
| ESLint with only `@stylistic/padding-line-between-statements` | Automatic fix    | Brings ESLint back for one rule |
| Wait for a Biome option                                       | Stays one tool   | No timeline                     |

## Benefits I see

- One mental model for format and lint.
- Faster local/CI feedback for people with limited volunteer time.
- Less dependency surface than eslint plugin stacks that bit-rot.
- Fewer bikeshedding comments in PR review.

## Consequences / tradeoffs

- Some ESLint-only rules need Biome equivalents or explicit exceptions.
- Vue SFC linting may need a short dual period.
- Contributors run Biome via Nx/root scripts, not `eslint .` per service.

## Decision

**Accepted with change:** **Oxlint + oxfmt** (Rik’s suggestion), not Biome.

Deciding factors ([#2309](https://github.com/AEGEE/MyAEGEE/pull/2309)):

- WikiRik: prefers Oxlint + oxfmt (+ tsgo/tsrs-style type-aware rules later); better custom rules than Biome’s GritQL; closer to the Vite ecosystem.

Consequences of this decision:

- Root lint/format scripts target Ox, not Biome.
- Per-app ESLint/Prettier still get dropped as apps are touched.
- Vertical-whitespace convention can stay review-only until Ox/ESLint stylistic rules earn a place.
- **Amended (2026-12-28):** oxfmt runs with its default settings (2 spaces, double quotes, 100 characters). It formats everything it supports, including the end-to-end tests, Markdown, YAML and JSON. The Vue app keeps its own style until it is removed, and generated files are skipped.

## Related sources

- [Biome documentation](https://biomejs.dev)
- ADR-0001

## Open questions for the team

- How strict on day one vs enable rules gradually? **Answered (2026-12-06):** Oxlint's correctness rules are errors from day one; other rule groups are switched on one at a time, each in its own PR. **Amended (2026-12-28):** all stable groups (`correctness`, `suspicious`, `pedantic`, `perf`, `style`, `restriction`) are errors, for the backends and the end-to-end tests, in one PR. Rules run with their default options where that works. Some rules are off by name in the configs: they can't work with CommonJS or Express, following them can change behaviour, or they are about taste and have very many hits. More of them go on during the TypeScript rewrite. The groups don't cover the jest plugin; a small set of its rules is on by name. The `nursery` group stays off, except rules that replace a check we already rely on.
- Is a review convention enough for blank lines, or is the ESLint stylistic rule worth the extra tool? **Answered (2026-12-06):** a review convention is enough.
- Frontend/Vue special-case timeline? **Answered (2026-12-06):** the Vue app keeps its current ESLint until it is removed; Oxlint covers the backends and the React app (ADR-0016). **Amended (2026-12-28):** the end-to-end tests use Oxlint too, with their own rules as a JS plugin and tsrs for the rules that need types.
