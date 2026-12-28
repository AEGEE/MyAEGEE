# ADR-0005: Docker-only local development

- Status: **Accepted**
- Date: 2026-11-18
- Proposed by: me (for team review)
- Accepted: 2026-12-02
- Amended: 2026-12-06, Vagrant files are deleted; open questions answered.

## Context

Local setup historically asked people for VirtualBox, Vagrant, guest hostname checks, `start.sh`, `Makefile`, and `helper.sh`. That is a lot of ceremony for a volunteer who wants to fix one bug on a Windows laptop after work.

The runtime is already Docker. The VM layer mostly exists to paper over “works on my Linux guest.” I propose **one supported local path**: Docker Compose on the machine you already use.

## Options

| Option                                                   | Upside                    | Downside                                                 |
| -------------------------------------------------------- | ------------------------- | -------------------------------------------------------- |
| Keep Vagrant as the blessed path                         | Matches old docs          | Heavy; Windows pain; dual maintenance                    |
| Document WSL-only scripts                                | Closer to Linux guest     | Still not “just Docker”; another OS to learn             |
| Devcontainers in VS Code/Cursor only                     | Nice for some editors     | Excludes people not using that editor                    |
| **Docker Compose on the host (Docker Desktop / Engine)** | Same on Win/macOS/Linux   | Must fix Traefik/modern Engine quirks                    |
| “Run Node processes only, mock the rest”                 | Fastest for pure API work | Diverges from real wiring; easy to miss integration bugs |

## What I propose

I propose **Docker Compose as the supported local path.** Root compose entrypoint. No Vagrant/Make/helper required for day-to-day work. Guest-oriented glue can leave the default contributor story.

## Benefits I see

- Fewer tools to install before the first green page.
- Same commands across operating systems volunteers actually use.
- Compose files stay the source of truth for service wiring.
- Onboarding docs get shorter and more honest.

## Consequences / tradeoffs

- README should stop centering `vagrant up`.
- Traefik v1’s Docker provider breaks on Docker Engine 29+; we need file-based local routes or a Traefik upgrade.
- Unsupported legacy files should not keep receiving “official” support effort.

## Decision

**Accepted with change:** **hybrid** local path (Compose for deps/edge + apps on the host when useful). **No Vagrant** as the default. Edge proxy **Caddy**.

Deciding factors ([#2309](https://github.com/AEGEE/MyAEGEE/pull/2309)):

- WikiRik: Compose-on-host is a good compromise and can grow into devcontainers; not Compose-only as the only story; agree to drop Vagrant default and move edge with ADR-0003.
- linuxbandit: host processes historically made support harder, but AI softens that; “Node only / mock the rest” is too weak for real integration.

Consequences of this decision:

- Docs teach Compose + optional host apps, not `vagrant up`.
- Contributors get a fast edit loop without giving up real Postgres/Caddy wiring.
- Traefik leave / Caddy cutover pairs with ADR-0003.
- Amended 2026-12-06: the Vagrant files and scripts are deleted, not kept as an unsupported option.

## Related sources

- Root `compose.yaml`
- ADR-0003, ADR-0006

## Open questions for the team

- How long do we keep Vagrant files in the tree as unsupported archaeology? **Answered (2026-12-06):** not at all; they are deleted.
- Traefik v3 migration timing vs file-provider workaround? **Answered (2026-12-06):** moot, the edge proxy is Caddy (ADR-0003).
