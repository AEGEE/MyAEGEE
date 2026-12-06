# ADR-0015: Authentication, service accounts and permission definitions

- Status: **Proposed**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)

## Context

How it works today:
- **Login:** core issues random access and refresh tokens and stores them in its database. The refresh token is rotated, with a short grace period. The frontend keeps both tokens in `localStorage` and sends `X-Auth-Token`.
- **Every request to another service** makes that service ask core who the user is and what they may do (`members/me`, `my_permissions`, and the approve permissions).
- **Calls between services:** events, Summer University, statutory and network log in to core with one admin account (`CORE_LOGIN` / `CORE_PASSWORD`) and use that token, for example to look up organizers.
- **Permissions:** the definitions (`scope:action:object`) and the grants of the general circles come from `core/scripts/seed-permissions.js`, which only runs on fresh databases. In production, admins edit grants in the UI, so the seed and production can differ.

## Options

**Who handles login**

| Option | Upside | Downside |
| --- | --- | --- |
| **core stays the identity provider, fixed** | Small change; no new infrastructure | No single sign-on for other AEGEE tools yet |
| core becomes an OpenID Connect provider | "Log in with MyAEGEE" for other tools; services check signed tokens locally | More work now |
| A dedicated identity server (Keycloak, Authentik, Zitadel) | Login security off the shelf | One more system for volunteers to run, back up and upgrade |

**Calls between services**

| Option | Upside | Downside |
| --- | --- | --- |
| **A service account per service, in its own circle** | Uses the existing permission model; each service gets only the rights it needs | Services still use the normal endpoints |
| Internal endpoints plus a key per service | Tighter data | A second API surface to describe and test |
| Signed service tokens | Groundwork for OpenID Connect | Heavy to build now |

**Where permissions are defined**

| Option | Upside | Downside |
| --- | --- | --- |
| The UI, as today | Quick changes | Nobody can see from the repo what exists |
| **Definitions in code, grants in the UI** | A new feature's permission exists after deploying | Who holds it is still set by hand |
| Definitions and system circles' grants in code | Reviewed changes; the repo says what production grants | Every change to those circles needs a release |

## What I propose

1. **Now: core stays the identity provider**, with these fixes:
   - tokens move from `localStorage` to an **`HttpOnly`, `Secure`, `SameSite=Lax` cookie**, so a cross-site scripting bug can't read them;
   - against cross-site request forgery, every request that changes something must carry **a custom header** the frontend always sends. A form on another site can't send it. No CSRF token mechanism.
   - The cookie session lands **before the first React route goes to production** (ADR-0016), so the two frontends share the cookie instead of `localStorage`.
2. **Later: core becomes an OpenID Connect provider**, when other AEGEE tools should log in with MyAEGEE accounts. Services would then check signed tokens locally instead of asking core on every request. No dedicated identity server.
3. **A service account per service** replaces the shared admin login:
   - core gets one user per service (for example `svc-events`), marked as a service account so it can't log in through the frontend;
   - each is in its own circle with exactly the permissions that service needs;
   - each has its own credentials, kept with the other production secrets.
   Internal endpoints only come later, where a service needs data that no normal endpoint gives safely.
4. **Permission definitions live in code.** New or removed `scope:action:object` keys are added by migrations, so a feature's permission exists after deploying. **All grants stay in the UI**, including the service accounts' circles.
5. **Later, after a rework of the authorization model:** the grants of system circles (service accounts, General members, NetCom, admins) may move into code and become read-only in the UI. Opt-in elevation for admins and board visibility for members belong to that rework too.

## Benefits I see

- Each service has only the rights it needs, and the circle documents them.
- Tokens can't be read by scripts in the page.
- The repo says which permissions exist.

## Consequences / tradeoffs

- The frontend's token handling and every service's auth middleware change.
- Service account circles can be widened in the UI by accident until the authorization rework. Admins should treat them as system circles.
- Each service needs its own credentials in the deploy configuration.

## Decision

**Proposed.** WikiRik chose this in the ADR interview; it is open for team review before it is accepted.

Deciding factors (ADR interview, 2026-12-06):
- WikiRik: fix core now, OpenID Connect provider in the future.
- Service accounts per service, each in its own circle.
- Permission definitions in code now; system circles in code only after the authorization model is reworked.

## Related sources

- `core/scripts/seed-permissions.js`
- ADR-0003, ADR-0016

## Open questions for the team

- When does the authorization rework start, and what does it cover (system circles in code, opt-in elevation for admins, board visibility)?
