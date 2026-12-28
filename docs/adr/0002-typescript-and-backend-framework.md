# ADR-0002: TypeScript and backend framework

- Status: **Accepted**, partly superseded by ADR-0010, ADR-0011 and ADR-0019
- Date: 2026-11-18
- Proposed by: me (for team review)
- Accepted: 2026-12-02
- Amended: 2026-12-06, open questions answered; detail in ADR-0010, ADR-0011, ADR-0016; Bugsnag timing changed by ADR-0019.

## Context

Most backends are untyped JavaScript Express plus Sequelize, with the same patterns copied per service. Mailer is Elixir; dispatcher is Python; frontend is Vue 2.

Volunteers arrive with different language comfort levels. Untyped shared copy-paste makes that worse: a small helper change can break three services in ways CI only catches late. I propose **TypeScript for shared and new code** so we can extract libraries safely, without asking everyone into a Nest rewrite in the same breath.

## Options

| Option                                                              | Upside                             | Downside                                    |
| ------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------- |
| Stay JS everywhere                                                  | No migration                       | Keeps the copy-paste tax; weak shared libs  |
| **TypeScript for libs + new code; Express apps migrate on contact** | Incremental; fits volunteers' time | Mixed JS/TS for a while                     |
| TypeScript big-bang rewrite of all APIs                             | Clean end state                    | Unrealistic for volunteer bandwidth         |
| NestJS + Fastify now                                                | Structure, DI, OpenAPI             | Steep for first contribution; large rewrite |
| NestJS + Express adapter                                            | More middleware familiarity        | Heavier than plain Express                  |
| Fastify + plugins only                                              | Lightweight                        | We rebuild module/DI/OpenAPI glue ourselves |
| Elixir (Phoenix) for all backends                                   | Strong runtime                     | Smaller contributor pool for this org       |
| Go / .NET / Java                                                    | Strong platforms                   | Far from current skill base                 |

## What I propose

1. **TypeScript** is the language for **new shared libraries** and for backend code as we touch apps.
2. Existing Express services may stay JavaScript temporarily; migrate on contact (especially with the ORM move).
3. **NestJS** stays a candidate for a later modular API (see ADR-0004). I am **not** asking us to adopt Nest in the first monorepo train.
4. ORM choice lives in **ADR-0008** (TypeORM), not Sequelize forever.

## Benefits I see

- Typed shared clients (HTTP, mail, errors) catch integration mistakes earlier.
- Volunteers can contribute to one lib instead of patching six copies.
- We separate “language for safety” from “framework for topology,” so reviews stay smaller.

## Consequences / tradeoffs

- Tooling needs to support mixed JS/TS until migration finishes.
- Nest, if we want it, needs its own explicit decision later.
- Vue 2 frontend stays on its current stack for this train.

## Decision

**Accepted with change:** TypeScript + **Express v5**; validation **Zod**; observability **OpenTelemetry** (Bugsnag can go); frontend rewrite path **React**. NestJS and Effect are out for this train.

Deciding factors ([#2309](https://github.com/AEGEE/MyAEGEE/pull/2309)):

- WikiRik: Effect is fine personally but not beginner-friendly; Nest not a fit; vote TS + Express v5; Zod; OTel-first; React redesign.
- Agreement that AI can help a TS migration, but default remains incremental and AI must not become a contributor requirement.

Consequences of this decision:

- New libs and touched backends move to TypeScript on Express v5.
- Shared validation and telemetry choices are fixed (Zod, OTel).
- Amended 2026-12-06: "Bugsnag can go" now means once an OpenTelemetry backend alerts on errors (ADR-0019). The migration order is in ADR-0011, the API contract in ADR-0010 and the React stack in ADR-0016. TypeORM in the proposal is historical; the ORM is Drizzle (ADR-0008).
- Vue 2 stays until the React redesign; Nest is not the near-term framework bet.

## Related sources

- [How to start a microservice](https://myaegee.atlassian.net/wiki/spaces/GENERAL/pages/637632524/How+to+start+a+microservice)
- [Standardized API](https://myaegee.atlassian.net/wiki/spaces/GENERAL/pages/21635707/Standardized+API)
- ADR-0008, ADR-0001

## Open questions for the team

- Validation library when/if Nest lands (Zod vs class-validator)? **Answered (2026-12-06):** moot, Nest is out. Zod is the API contract source (ADR-0010).
- Bugsnag vs OpenTelemetry-first errors? **Answered (2026-12-06):** OpenTelemetry-first, but Bugsnag stays until an OpenTelemetry backend alerts on errors (ADR-0019).
- Comfort level with gradual TS vs waiting for a Nest-shaped rewrite? **Answered (2026-12-06):** gradual, one service at a time after a platform phase (ADR-0011).
