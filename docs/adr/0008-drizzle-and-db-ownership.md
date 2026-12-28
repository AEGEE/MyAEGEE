# ADR-0008: ORM and database ownership

- Status: **Accepted**
- Date: 2026-11-18
- Proposed by: me (for team review)
- Accepted: 2026-12-02
- Amended: 2026-12-06, file renamed from `0008-typeorm-and-db-ownership.md`; open questions answered by ADR-0012; the pilot is discounts.

## Context

Seven Node APIs share near-identical Sequelize bootstrap files and diverge on models. The majors we pin are dated. If we extract a “shared entities” package, we create a fake shared domain and couple services that should talk over APIs.

Volunteers should know: **the app that owns the table owns the model.** Shared code should be connection/migration plumbing, not everyone else’s schema.

## Options

| Option                                        | Upside                                             | Downside                                 |
| --------------------------------------------- | -------------------------------------------------- | ---------------------------------------- |
| Keep Sequelize; extract shared bootstrap only | Smallest diff                                      | Stays on a stack we want to leave        |
| Sequelize upgrade in place                    | Less rewrite                                       | Still Sequelize; still copy-paste models |
| Prisma                                        | Strong DX, migrations                              | Different model; large rewrite           |
| Drizzle                                       | Lightweight SQL-first                              | Less familiar here                       |
| Knex / raw SQL only                           | Full control                                       | More boilerplate; easy inconsistency     |
| **TypeORM**                                   | TS entities; active ecosystem; Nest-friendly later | Decorator style; migration rewrite       |
| Shared `libs/entities` for all services       | Appears DRY                                        | Ownership nightmare; tight coupling      |

## What I propose

1. Replace Sequelize with **TypeORM** + `pg` for first-party Node apps.
2. Shared `@myaegee/db` holds **only** DataSource/connection helpers and migration CLI plumbing.
3. **Entities, views, repositories, and migrations live in the owning app.**
4. Cross-service data goes through **HTTP / a core client**, not by importing another app’s entities.

## Benefits I see

- Clear ownership for volunteers (“change pages in knowledge, not in a global bag”).
- Shared helpers stop bootstrap drift without a junk-drawer domain lib.
- TypeScript entities improve refactor safety.
- Leaves a clean path if we later adopt Nest modules (ADR-0002/0004).

## Consequences / tradeoffs

- Migrations are rewritten per app (no blind auto-translate).
- Pilot apps first, then roll (I suggest knowledge, then discounts).
- Reviews should push back on `libs/entities` grab-bags.

## Decision

**Accepted with change:** **Drizzle** instead of TypeORM. Ownership rule stands: **each app owns its schema**; shared helpers are plumbing only; cross-service data stays over HTTP/clients.

Deciding factors ([#2309](https://github.com/AEGEE/MyAEGEE/pull/2309)):

- WikiRik: looking at Drizzle 1.0; unhappy with Prisma’s direction; Sequelize maintainer here but votes **Drizzle** for MyAEGEE going forward.

Consequences of this decision:

- Sequelize → Drizzle migrations per owning app.
- No shared `libs/entities` grab-bag.
- Proposal text that names TypeORM is historical; Drizzle is what we implement.
- Amended 2026-12-06: the pilot is discounts, not knowledge (ADR-0011). Baseline, migrate step and rollback rule are in ADR-0012.

## Related sources

- Per-service `lib/sequelize.js` and `models/`
- ADR-0002, ADR-0009

## Open questions for the team

- Which naming/soft-delete defaults belong in `@myaegee/db`? **Answered (2026-12-06):** a `timestamps()` helper and no generic soft delete (ADR-0012). **Decided (2026-12-14):** property names in TypeScript keep today's mix, snake_case data and camelCase code (ADR-0012).
- Migration generator UX under Nx? **Answered (2026-12-06):** moot, there is no Nx. Baseline, migrate step and rollback rule are in ADR-0012.
