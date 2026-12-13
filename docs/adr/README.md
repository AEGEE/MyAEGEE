# Architecture Decision Records

These ADRs record how we harden and evolve MyAEGEE. They started as proposals; the Accepted ones below close the round from [PR #2309](https://github.com/AEGEE/MyAEGEE/pull/2309) and follow-up chat.

## Why this exists

Almost everyone contributing to MyAEGEE is a **volunteer**. People show up with different editors, Node versions, lint setups, and habits from university or day jobs. That mismatch is normal, and it is also expensive: every extra tool in the repo is another thing someone has to install, debug, or disagree about before they can ship a small fix.

I propose a **small, shared toolset** so contributing stays as simple as possible: clone, install, run, change code, open a PR. These ADRs explain what I propose we standardize on, what I considered instead, and what benefits I see for volunteers.

## Status legend

| Status | Meaning |
| --- | --- |
| **Working draft** | Early idea; please challenge it |
| **Proposed** | Ready for review; not binding yet |
| **Accepted** | We agreed to follow this |
| **Rejected** | We looked at it and declined (keep for history) |
| **Superseded** | Replaced by a newer ADR |

## Index

| ID | Title | Status |
| --- | --- | --- |
| [0001](0001-monorepo-tooling.md) | Monorepo tooling | Accepted |
| [0002](0002-typescript-and-backend-framework.md) | TypeScript and backend framework | Accepted |
| [0003](0003-deployment-architecture.md) | Deployment and runtime | Accepted |
| [0004](0004-application-topology.md) | Application topology | Accepted |
| [0005](0005-docker-only-local-dev.md) | Docker-only local development | Accepted |
| [0006](0006-apps-libs-infra-layout.md) | `apps` / `libs` / `infra` layout | Accepted |
| [0007](0007-biome-lint-format.md) | Lint and format tool | Accepted |
| [0008](0008-typeorm-and-db-ownership.md) | ORM and DB ownership | Accepted |
| [0009](0009-postgresql-standard.md) | Database standard | Accepted |
| [0022](0022-design-system-and-component-library.md) | Design system and component library | Working draft |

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
