# ADR-0015: Authentication, calls between services and permission definitions

- Status: **Accepted**
- Date: 2026-12-06, changed after review on 2026-12-10
- Proposed by: WikiRik (ADR interview, 2026-12-06; review of #2485, 2026-12-10)
- Accepted: 2026-12-14

## Context

How it works today:

- **Login:** core issues random access and refresh tokens and stores them in its database. The refresh token is rotated, with a short grace period. The frontend keeps both tokens in `localStorage` and sends `X-Auth-Token`.
- **Every request to another service** makes that service ask core who the user is and what they may do (`members/me`, `my_permissions`, and the approve permissions).
- **Calls between services:** events, Summer University, statutory and network log in to core with one admin account (`CORE_LOGIN` / `CORE_PASSWORD`) and use that token. They only use it for a few read lookups: a member by id, a body, the members of a body, and members' email addresses, for example for organizers and applicants.
- **Permissions:** the definitions (`scope:action:object`) and the grants of the general circles come from `apps/core/scripts/seed-permissions.js`, which only runs on fresh databases. In production, admins edit grants in the UI, so the seed and production can differ.

## Options

### Who handles login

| Option                                                     | Upside                                                                      | Downside                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **core stays the identity provider, fixed**                | Small change; no new infrastructure                                         | No single sign-on for other AEGEE tools yet                |
| core becomes an OpenID Connect provider                    | "Log in with MyAEGEE" for other tools; services check signed tokens locally | More work now                                              |
| A dedicated identity server (Keycloak, Authentik, Zitadel) | Login security off the shelf                                                | One more system for volunteers to run, back up and upgrade |

### Calls between services

| Option                                           | Upside                                                                                                                              | Downside                                                                                        |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| A service account per service, in its own circle | Uses the existing permission model                                                                                                  | Services use the endpoints meant for people; their circles can be widened in the UI by accident |
| **Internal endpoints plus a key per service**    | Services get exactly the data they need and no permission model; the endpoints become the module interfaces in the modular monolith | A few more routes to describe and test                                                          |
| Signed service tokens                            | Groundwork for OpenID Connect                                                                                                       | Heavy to build now                                                                              |

### Where permissions are defined

| Option                                         | Upside                                                 | Downside                                      |
| ---------------------------------------------- | ------------------------------------------------------ | --------------------------------------------- |
| The UI, as today                               | Quick changes                                          | Nobody can see from the repo what exists      |
| **Definitions in code, grants in the UI**      | A new feature's permission exists after deploying      | Who holds it is still set by hand             |
| Definitions and system circles' grants in code | Reviewed changes; the repo says what production grants | Every change to those circles needs a release |

## What I propose

1. **Now: core stays the identity provider**, with these fixes:
   - tokens move from `localStorage` to an **`HttpOnly`, `Secure`, `SameSite=Lax` cookie**, so a cross-site scripting bug can't read them;
   - against cross-site request forgery, every request that changes something must carry **a custom header** the frontend always sends. A form on another site can't send it. No CSRF token mechanism.
   - The cookie session lands **before the first React route goes to production** (ADR-0016), so the two frontends share the cookie instead of `localStorage`.
2. **Later: core becomes an OpenID Connect provider**, when other AEGEE tools should log in with MyAEGEE accounts. Core then issues signed tokens (JWT) and publishes its keys (JWKS), so services check a login locally instead of asking core on every request. No dedicated identity server. Until then the tokens stay opaque, so a logout or a blocked account takes effect at once.
3. **Internal endpoints with a key per service** replace the shared admin login:
   - core gets a small set of read-only endpoints under `/internal/` for what the other services look up today: a member by id, a body, the members of a body, and members' email addresses;
   - each calling service has its own key, sent in a header, and each key only opens the endpoints that service needs;
   - the gateway refuses `/internal/` from outside, so only services on the internal network reach them;
   - they are described in core's OpenAPI and tested like every other route;
   - requests made for a user (`members/me`, `my_permissions`) keep using that user's token.
4. **Permission definitions live in code.** New or removed `scope:action:object` keys are added by migrations, so a feature's permission exists after deploying. **All grants stay in the UI.** The seed of default grants stays for fresh databases.
5. **Later, after a rework of the authorization model:** the grants of system circles (General members, NetCom, admins) may move into code and become read-only in the UI. Opt-in elevation for admins and board visibility for members belong to that rework too.

## Benefits I see

- Services only get the data their internal endpoints return, with no user account or circle behind them.
- Tokens can't be read by scripts in the page.
- The repo says which permissions exist.
- The internal endpoints carry over into the modular monolith (ADR-0004) as the interface core offers the other modules.

## Consequences / tradeoffs

- The frontend's token handling and every service's auth middleware change.
- core gets a few internal endpoints, with OpenAPI entries and tests.
- Each service needs its own key in the deploy configuration, and the gateway needs a rule for `/internal/`.
- The admin account used by the services today is removed once nothing logs in with it.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview and changed the calls between services after the team review of #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: fix core now, OpenID Connect provider in the future.
- Permission definitions in code now; system circles in code only after the authorization model is reworked.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: what services need is not what people need. Service-only endpoints with a key per service keep services off the endpoints meant for people and need no permission model for them.
- WikiRik: internal endpoints instead of service accounts. They are only a handful of read lookups, and they map onto module interfaces in the modular monolith.
- wisienek suggested signed tokens checked with JWKS. WikiRik: that comes with the OpenID Connect step (point 2), not with the cookie change.

## Related sources

- `apps/core/scripts/seed-permissions.js`
- ADR-0003, ADR-0004, ADR-0010, ADR-0016

## Open questions for the team

- When does the authorization rework start, and what does it cover (system circles in code, opt-in elevation for admins, board visibility)?
