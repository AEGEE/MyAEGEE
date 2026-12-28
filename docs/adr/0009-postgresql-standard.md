# ADR-0009: Database standard (PostgreSQL)

- Status: **Accepted**
- Date: 2026-11-18
- Proposed by: me (for team review)
- Accepted: 2026-12-02
- Amended: 2026-12-06, pin the exact patch; YOURLS removed; "TypeORM" corrected to Drizzle; 2026-12-28, pass-manager removed; the versions in use corrected.

## Context

First-party APIs already use PostgreSQL, but images were stuck on **10.x**. Two infra stacks still used **MariaDB/MySQL**: pass-manager and url-shortener. A second RDBMS means a second backup story, second set of failure modes, and fewer people who can help when something breaks at midnight.

For a volunteer org, **one relational database product** (with a current major) is simpler to teach and operate. Postgres also gives us room for extensions later without inventing a new data platform.

## Options

| Option                                        | Upside                                 | Downside                                                     |
| --------------------------------------------- | -------------------------------------- | ------------------------------------------------------------ |
| Keep mixed Postgres + MariaDB                 | No infra migration now                 | Two ops stories; old Postgres majors                         |
| Standardize on MySQL/MariaDB                  | Unifies Bitwarden/YOURLS               | Moves first-party off Postgres; weaker fit for our direction |
| **PostgreSQL only, modern major**             | One skillset; transactions; extensions | Migrate or replace MariaDB-backed apps                       |
| Managed DB (RDS/Cloud SQL) immediately        | Less babysitting                       | Couples cloud choice early; cost/skills                      |
| “Polyglot persistence” (Postgres + Mongo + …) | Niche fits                             | Far too much for volunteer ops                               |

## What I propose

1. **PostgreSQL is the only RDBMS** for first-party apps and for infra we actively maintain.
2. Standardize service images on **Postgres 18** as stacks are touched. CI already uses `18.7`; the compose files of the services still use `postgres:10.21`. The same major across apps.
3. Migrate **pass-manager** to Postgres (Vaultwarden supports it).
4. **url-shortener / YOURLS**: keep as a **temporary exception**, and keep it **out of the default Compose stack** until we replace it or find a Postgres-friendly shortener.
5. I propose we do not add new MySQL/MariaDB services under `infra/`.

## Benefits I see

- Stronger transactional story for membership and events.
- Room for extensions later (PostGIS, `pgvector`, etc.) without a second database product.
- Simpler backups, monitoring, and onboarding (“we use Postgres”).
- Aligns with Drizzle + `pg` (ADR-0008).

## Consequences / tradeoffs

- Image major bumps need smoke tests. Postgres 18 images keep data under `/var/lib/postgresql`, so the compose volumes have to mount there after the bump. Existing local volumes from older majors must be recreated (`docker compose down -v`).
- The YOURLS url-shortener stack was removed from the repository.
- Short-term infra PR churn.

## Decision

**Accepted:** PostgreSQL only for first-party / maintained infra; standardize on **Postgres 18**.

Deciding factors ([#2309](https://github.com/AEGEE/MyAEGEE/pull/2309)):

- WikiRik: pass-manager and url-shortener are not prod; keep Postgres as much as possible and migrate to v18. Agreed with the Postgres-only option.

Consequences of this decision:

- Compose/CI images move to Postgres 18 as stacks are touched (local volume recreate when majors jump).
- No new MySQL/MariaDB under `infra/`.
- YOURLS can stay a temporary non-default exception until replaced.
- Amended 2026-12-06: the url-shortener (YOURLS) stack is removed from the repo instead. Images pin the exact patch version, bumped by Dependabot.
- Amended 2026-12-28: the pass-manager stack is removed from the repo instead of moved to Postgres. It was the last MariaDB service here.

## Related sources

- Per-service Postgres compose services (`apps/*/docker/docker-compose.yml`)
- ADR-0008

## Open questions for the team

- Pin the exact patch (`18.7`) or only the major (`18`) in compose files? **Answered (2026-12-06):** the exact patch, bumped by Dependabot, so local, CI and production run the same version.
- YOURLS: replace with what, and on what timeline? **Answered (2026-12-06):** not replaced; the stack is removed.
