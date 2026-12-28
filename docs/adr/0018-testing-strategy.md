# ADR-0018: Testing strategy

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

Before the React migration, the platform got a full test suite. The decisions behind it were taken in November 2026 and are described in [docs/testing](../testing/README.md), but they were never recorded as an ADR:

- **Service tests** per service: every route with its success, unauthenticated, forbidden, validation and not-found cases. The OpenAPI file is checked against the real routes, and every response against the OpenAPI file. 100 % coverage gate per service.
- **A mocked-API Playwright suite** for the frontend's behaviour, on a desktop and a phone viewport. A coverage gate per area (90 % script lines, 85 % branches), and an axe check per page that may only get better.
- **A real-stack Playwright suite** for what only the whole stack shows, plus contract checks that keep the mocked answers matching the real services.
- **No Vue unit or component tests and no visual regression tests**, because they wouldn't survive the move to React.

Two later decisions change parts of this: the services move from jest to Vitest (ADR-0011), and the frontend moves to React (ADR-0016), where component tests do carry over.

## Options

**Main tool for the React frontend**

| Option                                                                      | Upside                                     | Downside                                         |
| --------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| **Vitest component tests where possible, Playwright only when needed**      | Fast, close to the code, run on every save | Doesn't see how services and pages work together |
| Playwright for pages, component tests only for the shared component library | One behaviour suite                        | Slow feedback for every page detail              |
| Playwright only, as with Vue                                                | Specs survive rewrites                     | Slowest; the reason for it goes away with React  |

**Environment for component tests**

| Option                                              | Upside                                        | Downside                                         |
| --------------------------------------------------- | --------------------------------------------- | ------------------------------------------------ |
| jsdom                                               | Fast                                          | No layout; focus and keyboard behave differently |
| Vitest Browser Mode (real Chromium)                 | Real focus, keyboard and accessibility checks | Slower                                           |
| **jsdom where possible, Browser Mode where needed** | Fast by default, real browser when it matters | Two setups                                       |

## What I propose

1. **Backend:** service tests as today, moving from jest to Vitest per service (ADR-0011), with the 100 % gate kept on V8 coverage.
2. **React frontend: Vitest component tests wherever possible.** jsdom by default; **Vitest Browser Mode** where a test needs a real browser (focus, keyboard handling in React Aria widgets, layout, real accessibility checks).
3. **Storybook for the shared React components:** a catalogue of every component and its states, which also helps when designing pages. Its Vitest addon runs each story as a Vitest Browser Mode test, so a story is a test as well. No Storybook for the Vue app, and no visual regression tests (point 6).
4. **Playwright only when needed:**
   - **The mocked-API suite stays as the parity check** between Vue and React until Vue is gone: the same specs run against both apps. After that, specs that component tests cover are deleted.
   - **The real-stack suite stays permanently**, for flows that cross services (sign-up and email confirmation, applying to an event and getting the mail, login and renewal), plus the contract checks.
5. **The frontend coverage gate is rewritten for React** once the move is done. The 90 % / 85 % per-area gate is the Vue-era gate.
6. Unchanged: the axe check per page that may only get better, desktop Chromium plus a phone smoke test, and no visual regression tests.

## Benefits I see

- Fast feedback for most frontend changes.
- The Vue-to-React move is protected by the specs that already exist.
- Cross-service flows stay tested end to end.

## Consequences / tradeoffs

- The rule "the frontend has no unit or component tests" in docs/testing changes for the React app.
- A new coverage gate has to be designed for React.
- Two Playwright suites run until Vue is gone.
- Stories are kept up to date with the components they show.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: Vitest component tests where we can, Playwright only when needed; the coverage gate is rewritten once on React.
- jsdom where possible, Browser Mode where needed.
- Keep the mocked suite until Vue is gone.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: agreed with both choices; suggested Storybook as a component catalogue that also tests. WikiRik: yes, for the shared component library, without visual regression.

## Related sources

- [docs/testing](../testing/README.md)
- [Storybook Vitest addon](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon)
- ADR-0011, ADR-0016

## Open questions for the team

- The React coverage gate (to be designed with the React move).
