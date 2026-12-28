# ADR-0012: Database migrations with Drizzle

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

ADR-0008 moves the services from Sequelize to Drizzle. Each app owns its schema, and shared code is plumbing only. It left open how we get there, and which defaults the shared database helper sets.

Today:

- Each service container runs `db:create` and `db:migrate` (Sequelize) every time it starts. The app's database user therefore needs rights to create and change tables.
- discounts has 4 migrations; core and statutory together have about 100.
- Every model uses snake_case columns (`underscored: true`) with `created_at` and `updated_at` (`timestamptz` in Postgres).
- No model uses Sequelize's built-in soft delete. Some tables have their own flags instead (`deleted` on events, Summer University events and statutory positions; `cancelled` on statutory and Summer University applications).

## Options

**When migrations run**

| Option                                                         | Upside                                                                   | Downside                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| At container start (today)                                     | Simple                                                                   | App user needs rights to change the schema; two containers starting together race; an older image can't start after a migration |
| **A separate step in the deploy, under its own database user** | The running app can't change the schema; migrations run once, on purpose | One more step in the deploy routine                                                                                             |

**Rollback rule**

| Option                                                                   | Upside                                           | Downside                                |
| ------------------------------------------------------------------------ | ------------------------------------------------ | --------------------------------------- |
| Any migration allowed                                                    | Changes land in one release                      | Rolling back past a migration can break |
| **Expand/contract: every migration works with the previous release too** | Rolling back is always "deploy the previous tag" | Renames and drops take two releases     |

## What I propose

1. **Drizzle 1.0 (release candidate)**, not 0.x. It's pinned to an exact version (ADR-0021) and bumped to 1.0 final on purpose.
2. **One baseline per service:**
   - build a database from all existing Sequelize migrations;
   - compare its `pg_dump --schema-only` with the production schema, and fix any drift first;
   - `drizzle-kit pull` becomes migration `0000`. It is marked as already applied on existing databases and runs normally on fresh ones;
   - the Sequelize migrations are deleted. Git keeps them, and no service runs two migration tools. This also replaces the ~100 migrations of core and statutory with one baseline each.
3. **Migrations are a separate step in the deploy** (for example `docker compose run --rm <service> migrate` before `up`), under a migration user. **The running app's database user can read and write data, but not change the schema.** That limits what an SQL injection or a compromised service can do. Locally, `compose.yaml` runs the same step as a one-off service before the app starts, so contributors notice no difference.
4. **Expand/contract.** Every migration must work with the previous release of the service. Add a column first, use it in the next release, drop the old one a release later. Rolling back is then always "deploy the previous tag". **Some changes, like renaming a column, take two releases. That is accepted.**
5. **Shared helper defaults** (`@myaegee/db`, ADR-0006). Every service migrates the same way:
   - the Drizzle configuration (migrations folder and file naming) and the `migrate` command come from the library, not from each service;
   - a `timestamps()` helper for `created_at` and `updated_at` as `timestamptz`, with `updated_at` set by the app on each update;
   - **no generic soft delete.** A table that needs one keeps its own flag with a name that says what it means (`deleted`, `cancelled`).
6. **Names in TypeScript keep today's mix.** Data properties (database rows, request and response bodies) are snake_case, like the columns and the JSON. Variables, functions and types are camelCase or PascalCase. Drizzle tables declare `first_name: text('first_name')`, so there is no `casing` setting and no conversion layer at the API edge.

## Benefits I see

- One migration tool per service, starting from a verified baseline.
- The running app has fewer rights.
- Rollbacks are predictable, which the release flow (ADR-0014) needs.

## Consequences / tradeoffs

- The deploy routine (in the private infrastructure repo) gets a migrate step and a separate database user per service.
- Contributors must think about the previous release when they write a migration.
- Finding drift between the migrations and production may need a fix before the baseline.
- Merging the services' migrations into one set belongs to the plan for the modular monolith (ADR-0004). The per-service baselines and the shared rules make that easier.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview and after the review of #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: use Drizzle 1.0 RC, since it is almost final.
- Baseline, separate migrate step and expand/contract accepted; two releases for some changes is acceptable.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: agreed; the migration setup and the casing setting should be shared so every service follows the same rules, and the old migrations should be collapsed. The shared setup and the baseline are spelled out (points 2 and 5); with today's mix of names there is no casing setting to share (point 6).
- WikiRik (2026-12-14): keep today's mix of names in TypeScript (point 6). No conversion layer means no conversion bugs, which outweighs the unusual style.

**Background to point 6.** What was already fixed:

- the API's JSON is snake_case (`first_name`, `body_id`), and the contract must not change (ADR-0010). So the Zod schemas, the generated OpenAPI types and the frontend's API types are snake_case either way;
- the columns are snake_case;
- today's JavaScript is already mixed: data is snake_case (`req.body.first_name`, `user.body_id`), variables and functions are camelCase (`fetchUser`, `makeError`).

So the question was only about the property names of database rows inside the backend:

| Option                                                                                                                                                                                                                        | Upside                                                                                          | Downside                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep today's mix: data properties (rows, requests, responses) in snake_case like the columns and the JSON; variables, functions and types in camelCase or PascalCase. Drizzle tables declare `first_name: text('first_name')` | No mapping anywhere; code reads like today's; the lint config has no naming rule for properties | Unusual for TypeScript; two naming styles in one file                                                                                                                                                      |
| camelCase everywhere in the backend, with Drizzle's `casing: 'snake_case'` mapping the columns                                                                                                                                | Idiomatic TypeScript                                                                            | Every response is converted back to snake_case and every request body forward, and the 422 error paths too. That conversion layer is a place for bugs, and the frontend still sees snake_case from the API |

## Related sources

- ADR-0004, ADR-0008, ADR-0009, ADR-0011, ADR-0014
- Per-service `migrations/` and `lib/sequelize.js`

## Open questions for the team

- None.
