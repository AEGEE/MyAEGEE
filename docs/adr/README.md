# Architecture Decision Records

These ADRs record how we harden and evolve MyAEGEE. They started as proposals; ADR-0001 to ADR-0009 close the round from [PR #2309](https://github.com/AEGEE/MyAEGEE/pull/2309) and follow-up chat. ADR-0010 to ADR-0021, and the amendments to the earlier ones, come from an interview with WikiRik on 2026-12-06 and the team review of [PR #2485](https://github.com/AEGEE/MyAEGEE/pull/2485).

## Why this exists

Almost everyone contributing to MyAEGEE is a **volunteer**. People show up with different editors, Node versions, lint setups, and habits from university or day jobs. That mismatch is normal, and it is also expensive: every extra tool in the repo is another thing someone has to install, debug, or disagree about before they can ship a small fix.

I propose a **small, shared toolset** so contributing stays as simple as possible: clone, install, run, change code, open a PR. These ADRs explain what I propose we standardize on, what I considered instead, and what benefits I see for volunteers.

## Status legend

| Status            | Meaning                                                                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Working draft** | Early idea; please challenge it                                                                                                                                                           |
| **Proposed**      | Ready for review; not binding yet                                                                                                                                                         |
| **Accepted**      | We agreed to follow this                                                                                                                                                                  |
| **Rejected**      | We looked at it and declined (keep for history)                                                                                                                                           |
| **Superseded**    | Replaced by a newer ADR                                                                                                                                                                   |
| **Amended**       | Still in force; a dated `Amended:` line lists small fixes made in place (names, answered open questions). A changed decision gets a new ADR, and the old one says it is partly superseded |

## Index

| ID                                                  | Title                                                             | Status                                                   |
| --------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------- |
| [0001](0001-monorepo-tooling.md)                    | Monorepo tooling                                                  | Accepted, amended                                        |
| [0002](0002-typescript-and-backend-framework.md)    | TypeScript and backend framework                                  | Accepted, amended, partly superseded by 0010, 0011, 0019 |
| [0003](0003-deployment-architecture.md)             | Deployment and runtime                                            | Accepted, amended                                        |
| [0004](0004-application-topology.md)                | Application topology                                              | Accepted, amended                                        |
| [0005](0005-docker-only-local-dev.md)               | Docker-only local development                                     | Accepted, amended                                        |
| [0006](0006-apps-libs-infra-layout.md)              | `apps` / `libs` / `infra` layout                                  | Accepted, amended                                        |
| [0007](0007-biome-lint-format.md)                   | Lint and format tool                                              | Accepted, amended                                        |
| [0008](0008-drizzle-and-db-ownership.md)            | ORM and DB ownership                                              | Accepted, amended                                        |
| [0009](0009-postgresql-standard.md)                 | Database standard                                                 | Accepted, amended                                        |
| [0010](0010-api-contract.md)                        | API contract (Zod as the source)                                  | Accepted                                                 |
| [0011](0011-backend-migration-path.md)              | Backend migration path                                            | Accepted                                                 |
| [0012](0012-database-migrations.md)                 | Database migrations with Drizzle                                  | Accepted                                                 |
| [0013](0013-dates-and-times.md)                     | Dates and times                                                   | Accepted                                                 |
| [0014](0014-releases.md)                            | Releases with release-please                                      | Accepted                                                 |
| [0015](0015-authentication-and-service-accounts.md) | Authentication, calls between services and permission definitions | Accepted                                                 |
| [0016](0016-react-frontend-stack.md)                | React frontend stack                                              | Accepted                                                 |
| [0017](0017-mail-delivery.md)                       | Mail delivery from a Postgres outbox                              | Accepted                                                 |
| [0018](0018-testing-strategy.md)                    | Testing strategy                                                  | Accepted                                                 |
| [0019](0019-observability.md)                       | Observability in the apps                                         | Accepted                                                 |
| [0020](0020-media-storage.md)                       | Media storage                                                     | Accepted                                                 |
| [0021](0021-api-and-dependency-policies.md)         | API change and dependency policies                                | Accepted                                                 |

For the order of the platform and backend migration, see the [monorepo train plan](../plans/monorepo-train.md).

## Template

```markdown
# ADR-NNNN: Title

- Status: …
- Date: YYYY-MM-DD
- Proposed by: …

## Context

## Options

## What I propose

## Benefits I see

## Consequences / tradeoffs

## Decision

## Related sources

## Open questions for the team
```
