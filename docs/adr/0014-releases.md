# ADR-0014: Releases with release-please

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

Today every squash merge to `stable` with a `feat`, `fix`, `perf` or `refactor` commit releases each module whose files it touched. That's semantic-release-monorepo, configured per module in `<module>/.releaserc.json` and run in CircleCI. It creates the tag (`<module>@<version>`), the GitHub release and the Docker image straight away. Since #2467, versions live only in tags and GitHub releases, not in `package.json`.

We want to release when we choose, in batches, not on every merge. Two other decisions affect this:

- shared libraries (ADR-0006, ADR-0011): a change to a shared library must release every service that uses it;
- migrations are a separate deploy step with an expand/contract rule (ADR-0012), so rolling back means deploying the previous tag.

## Options

| Option                               | Upside                                                                                                                                                                              | Downside                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Keep semantic-release on every merge | No change                                                                                                                                                                           | No batching; shared-library handling must be built on top         |
| **release-please**                   | Uses the conventional commits we already enforce; a standing release PR collects pending bumps and changelogs; merging it releases; bumps services that depend on a changed library | Changelogs are only as good as the commit messages                |
| changesets                           | Handwritten changelog lines; bump size chosen on purpose                                                                                                                            | A `.changeset` file in every PR; a CI check and an opt-out needed |

## What I propose

1. **release-please** replaces semantic-release. It keeps one release PR with the pending version bumps and changelog for each module. **Merging that PR is the release** for every module in it. Nothing is released before someone merges it, so it is the manual trigger, and it only holds the modules that changed or depend on a changed library.
2. It runs **from its CLI in CircleCI** (ADR-0011 keeps CI on CircleCI for now), as the AEGEE Release Bot GitHub App, not a person's account.
3. Its workspace plugin bumps the services that depend on a changed shared library.
4. **Versions stay per module**, with the `<module>@<version>` tag format, until the modular monolith (ADR-0004). That move comes with a new versioning policy.
5. **A release builds and pushes versioned Docker images to Docker Hub** (`aegee/<module>:<version>`), only for the modules it releases.
6. A breaking change is marked with `!` in the commit (`feat(events)!: …`) and gets a major version bump (ADR-0021).
7. **Deploying to production is out of scope** for this repository. How releases reach the server (pull or push, approval, pausing deploys during sensitive periods) is decided in the private infrastructure repository (ADR-0003). This repository's job ends at the images on Docker Hub. Choosing which released images to deploy is part of that.

## Benefits I see

- Releases happen when we choose, in batches.
- Contributors change nothing: conventional commits are already required.
- A change to a shared library can't be forgotten in the services that use it.

## Consequences / tradeoffs

- The 8 `.releaserc.json` files and the semantic-release jobs go away.
- Changelogs are commit messages. That's enough, because the readers are mostly the maintainers.
- `.circleci/package-version.sh` and the Docker tag steps need to read the version from release-please.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: release-please is fine; changelog readers are mostly us.
- Deploys are handled in the private repository; make sure the Docker images are pushed to Docker Hub.
- Versions per module, and images only for the modules a release contains, until the modular monolith. Then a different versioning policy.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: Nx would find the affected apps; otherwise a manual release step that only builds and releases what changed. ADR-0001 keeps Nx out for now, and release-please already gives both: merging the release PR is the manual step, and it only releases affected modules. Which ones reach production is decided in the infrastructure repository.
- wisienek: fine to try release-please.

## Related sources

- [docs/release-bot.md](../release-bot.md)
- [release-please](https://github.com/googleapis/release-please)
- ADR-0001, ADR-0003, ADR-0004, ADR-0011, ADR-0012, ADR-0021

## Open questions for the team

- None in this repository.
