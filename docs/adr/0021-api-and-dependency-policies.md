# ADR-0021: API change and dependency policies

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

Two policies kept coming up without being written down:

- **Breaking API changes.** The frontend is the main user of the APIs and is released from the same repository. There are no known outside users worth warning right now.
- **Node and dependency updates.** CI and the images run Node 26. Dependabot opens updates, and #2480 started an ignore list for major versions we can't adopt yet. Drizzle will be used as a release candidate (ADR-0012).

## Options

### API versioning

| Option                                                                               | Upside                   | Downside                                                  |
| ------------------------------------------------------------------------------------ | ------------------------ | --------------------------------------------------------- |
| URL versions (`/v1`, `/v2`)                                                          | Old clients keep working | Two versions of routes to keep alive; nobody needs it now |
| **No URL versions; breaking changes ship with the frontend change, marked as major** | Simple                   | Outside users would have to follow along                  |

### Node version

| Option                                                 | Upside                                               | Downside                     |
| ------------------------------------------------------ | ---------------------------------------------------- | ---------------------------- |
| **Move to a new Node major as soon as it becomes LTS** | Always on a supported line, with the latest features | An upgrade every October     |
| Move a few months after it becomes LTS                 | Lets the ecosystem catch up                          | Less time on the newest line |

## What I propose

1. **No URL versioning.** A breaking change is allowed when the frontend changes in the same release. The diff of the generated OpenAPI (ADR-0010) shows the break in review. The commit is marked with `!` (`feat(events)!: …`), so release-please (ADR-0014) bumps the major version and the changelog says so.
2. **Node:** the images and CI use the newest **LTS** line, and **move to a new major as soon as it becomes LTS**, unless a dependency we need doesn't support it yet. Then the move waits, and the reason is written down.
3. **Dependencies:**
   - Dependabot updates come grouped;
   - a major version is adopted on purpose. One we can't adopt yet goes on the Dependabot ignore list, with the reason;
   - pre-release dependencies (such as the Drizzle 1.0 release candidate) are pinned to an exact version and bumped on purpose.

## Benefits I see

- Clear rules for reviewers and Dependabot PRs.
- No version bookkeeping for API routes nobody else uses.

## Consequences / tradeoffs

- If an outside user of the API appears, this policy needs another look.
- A Node upgrade lands every October.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485. The first proposal in the interview said "within about three months" for Node; WikiRik chose to move as soon as a new major becomes LTS.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: no outside user worth warning right now; move to LTS when it comes out; agreed with the rest.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: no URL versions for now, revisit when needed; move Node when the libraries allow it, and keep dependencies fresh.

## Related sources

- ADR-0010, ADR-0012, ADR-0014
- `.github/dependabot.yml`

## Open questions for the team

- None.
