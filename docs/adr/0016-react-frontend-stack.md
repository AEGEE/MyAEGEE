# ADR-0016: React frontend stack

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

ADR-0002 chose React for the frontend rewrite, but not the stack around it. The React migration spike (#2333) built a proof of concept (the events list, the event page and applying), which passes the same behaviour specs as the Vue app. Its target stack: Vite, React 19, strict TypeScript, React Router in library mode, TanStack Query, React context for the session, a small `fetch` wrapper, React Aria Components, CSS Modules with design tokens, React Hook Form with Zod for large editors, marked with DOMPurify, Vitest and Playwright.

The spike runs React **as a separate app on the same origin, next to Vue**, and moves routes one at a time. A route list (`migrated-routes.json`) tells the gateway which app serves a path.

Some of the spike's choices conflict with decisions made since:

| Spike                                         | Since                                                    | Resolution                                                |
| --------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------- |
| ESLint 9 with jsx-a11y                        | ADR-0007: Oxlint and oxfmt                               | Oxlint with its jsx-a11y rules                            |
| Hand-written API types                        | ADR-0010: generated OpenAPI types and shared Zod schemas | Generated types; forms use the services' contract schemas |
| Tokens in `localStorage`, shared by both apps | ADR-0015: `HttpOnly` cookie                              | Both apps share the cookie on the same origin             |
| traefik in front                              | ADR-0003: Caddy                                          | Caddy routes generated from `migrated-routes.json`        |

## Options

| Option                                                                                   | Upside                                                             | Downside                                                                              |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| The spike's stack as it is                                                               | Already proven                                                     | Conflicts with later ADRs                                                             |
| **The spike's stack with the fixes, using the TanStack libraries wherever they fit**     | Proven base; one family of libraries that share types and patterns | TanStack Router is less known than React Router                                       |
| A framework with server rendering (Next.js, TanStack Start, React Router framework mode) | Server rendering                                                   | Pages sit behind a login and need no search indexing; adds a server runtime to deploy |

## What I propose

Adopt the spike's target stack, with the four fixes above and **the TanStack libraries wherever they are useful**:

| Need                           | Choice                                                                                                                                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language, build                | TypeScript `strict`, Vite, React 19                                                                                                                                                                                                                              |
| Routing                        | **TanStack Router** (typed paths; search parameters validated with Zod)                                                                                                                                                                                          |
| Server data                    | **TanStack Query**                                                                                                                                                                                                                                               |
| Forms                          | **TanStack Form for every form that submits to the API.** It takes the services' Zod contract schemas directly (ADR-0010).                                                                                                                                       |
| Tables and lists               | **TanStack Table** for the state (sorting, filtering, pagination), rendered by **one shared `DataTable` component** built on React Aria Components' `Table` (keyboard navigation, selection, sort announcements) and styled with our tokens. Every table uses it |
| Very long lists                | **TanStack Virtual**, only where a list needs it                                                                                                                                                                                                                 |
| Search-as-you-type, debouncing | **TanStack Pacer**                                                                                                                                                                                                                                               |
| App state                      | React context for the session; **TanStack Store** only if context stops being enough                                                                                                                                                                             |
| Accessible widgets             | React Aria Components (TanStack has no widgets)                                                                                                                                                                                                                  |
| HTTP                           | A small `fetch` wrapper                                                                                                                                                                                                                                          |
| Styling                        | CSS Modules and design tokens                                                                                                                                                                                                                                    |
| Dates                          | `Intl`, `@internationalized/date` with the React Aria date pickers, following ADR-0013                                                                                                                                                                           |
| Markdown                       | marked and DOMPurify                                                                                                                                                                                                                                             |
| Lint, format                   | Oxlint (including its jsx-a11y rules) and oxfmt (ADR-0007)                                                                                                                                                                                                       |
| Tests                          | ADR-0018                                                                                                                                                                                                                                                         |
| Component catalogue            | Storybook for the shared components (ADR-0018)                                                                                                                                                                                                                   |

Also:

- **No server rendering and no TanStack Start.** The app stays a static single-page app.
- **Safe rendering by default.** JSX escapes text. `dangerouslySetInnerHTML` appears only inside the one component that renders sanitised markdown, and a lint rule enforces that.
- **The cookie session (ADR-0015) lands before the first React route goes to production.**
- React and Vue run side by side, route by route, until Vue is gone.

## Benefits I see

- A proven base with one family of libraries for routing, data, forms and tables.
- Forms and the API give the same validation messages.
- No server runtime: the deploy stays as simple as today.

## Consequences / tradeoffs

- Contributors learn TanStack Router instead of the more common React Router.
- Two frontend toolchains live in the repo until Vue is gone.
- The spike's `02-target-stack.md` is replaced by this ADR where they differ.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: adopt the spike with the fixes; TanStack Router.
- Use the TanStack ecosystem wherever useful instead of other dependencies; TanStack Start is not needed.
- TanStack Form for every form that submits to the API.
- The cookie session (ADR-0015) goes before the first React route.

Deciding factors (review of #2485, 2026-12-10):

- lvugts asked what renders the tables. WikiRik: one shared `DataTable` on React Aria's `Table`, with TanStack Table for the state.
- lvugts asked what "the login fix" is: the cookie session of ADR-0015, now named that way.
- wisienek: agreed; the app sits behind a login, so server rendering brings little.

## Related sources

- React migration spike: #2333
- [TanStack](https://tanstack.com)
- ADR-0002, ADR-0003, ADR-0007, ADR-0010, ADR-0013, ADR-0015, ADR-0018

## Open questions for the team

- None.
