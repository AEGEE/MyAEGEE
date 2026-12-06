# ADR-0012: Database migrations with Drizzle

- Status: **Proposed** (one point open, see below)
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)

## Context

ADR-0008 moves the services from Sequelize to Drizzle. Each app owns its schema, and shared code is plumbing only. It left open how we get there, and which defaults the shared database helper sets.

Today:
- Each service container runs `db:create` and `db:migrate` (Sequelize) every time it starts. The app's database user therefore needs rights to create and change tables.
- discounts has 4 migrations; core and statutory together have about 100.
- Every model uses snake_case columns (`underscored: true`) with `created_at` and `updated_at` (`timestamptz` in Postgres).
- No model uses Sequelize's built-in soft delete. Some tables have their own flags instead (`deleted` on events, Summer University events and statutory positions; `cancelled` on statutory and Summer University applications).

## Options

**When migrations run**

| Option | Upside | Downside |
| --- | --- | --- |
| At container start (today) | Simple | App user needs rights to change the schema; two containers starting together race; an older image can't start after a migration |
| **A separate step in the deploy, under its own database user** | The running app can't change the schema; migrations run once, on purpose | One more step in the deploy routine |

**Rollback rule**

| Option | Upside | Downside |
| --- | --- | --- |
| Any migration allowed | Changes land in one release | Rolling back past a migration can break |
| **Expand/contract: every migration works with the previous release too** | Rolling back is always "deploy the previous tag" | Renames and drops take two releases |

## What I propose

1. **Drizzle 1.0 (release candidate)**, not 0.x. It's pinned to an exact version (ADR-0021) and bumped to 1.0 final on purpose.
2. **One baseline per service:**
   - build a database from all existing Sequelize migrations;
   - compare its `pg_dump --schema-only` with the production schema, and fix any drift first;
   - `drizzle-kit pull` becomes migration `0000`. It is marked as already applied on existing databases and runs normally on fresh ones;
   - the Sequelize migrations are deleted. Git keeps them, and no service runs two migration tools.
3. **Migrations are a separate step in the deploy** (for example `docker compose run --rm <service> migrate` before `up`), under a migration user. **The running app's database user can read and write data, but not change the schema.** That limits what an SQL injection or a compromised service can do. Locally, `compose.yaml` runs the same step as a one-off service before the app starts, so contributors notice no difference.
4. **Expand/contract.** Every migration must work with the previous release of the service. Add a column first, use it in the next release, drop the old one a release later. Rolling back is then always "deploy the previous tag". **Some changes, like renaming a column, take two releases. That is accepted.**
5. **Shared helper defaults** (`@myaegee/db`, ADR-0006):
   - a `timestamps()` helper for `created_at` and `updated_at` as `timestamptz`, with `updated_at` set by the app on each update;
   - **no generic soft delete.** A table that needs one keeps its own flag with a name that says what it means (`deleted`, `cancelled`).

## Benefits I see

- One migration tool per service, starting from a verified baseline.
- The running app has fewer rights.
- Rollbacks are predictable, which the release flow (ADR-0014) needs.

## Consequences / tradeoffs

- The deploy routine (in the private infrastructure repo) gets a migrate step and a separate database user per service.
- Contributors must think about the previous release when they write a migration.
- Finding drift between the migrations and production may need a fix before the baseline.

## Decision

**Proposed**, with one point left open. WikiRik chose the rest in the ADR interview; it is open for team review before it is accepted.

Deciding factors (ADR interview, 2026-12-06):
- WikiRik: use Drizzle 1.0 RC, since it is almost final.
- Baseline, separate migrate step and expand/contract accepted; two releases for some changes is acceptable.

**Open: names in TypeScript.** Either snake_case property names in code (the same as the columns and the API's JSON, so no mapping layer, but unusual TypeScript and the lint config must allow it), or camelCase in code with one mapping layer at the API edge. To be discussed before the discounts pilot reaches the Drizzle step.

## Related sources

- ADR-0008, ADR-0009, ADR-0011, ADR-0014
- Per-service `migrations/` and `lib/sequelize.js`

## Open questions for the team

- snake_case or camelCase property names in TypeScript (see Decision).
