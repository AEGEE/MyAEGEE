# ADR-0022: Design system and component library

- Status: **Working draft**
- Date: 2026-12-12
- Proposed by: lvugts (ADR interview, 2026-12-12)

## Context

ADR-0016 sets the React stack: React Aria Components, CSS Modules and design tokens, one shared `DataTable`, and Storybook for the shared components (ADR-0018). It doesn't say where the tokens come from, what the colours mean, or which components the library holds. The React spike's roadmap (#2333) marked the brand palette as blocking phase 1.

The colours live in three places today:
- **Vue app:** 27 VI colours and two approved screen shades (`#757575` grey and `#926C00` dark yellow, added for AA contrast) in `main.scss`. Seven design PRs moved the app onto them.
- **React spike:** `tokens.css`, with 11 values that are not VI colours, such as `#a8329f` for Thematic and `#0f4f99` for link hover. A comparison of every spike token with the VI colours shows they aren't needed for accessibility: info, success and danger pass AA with VI colours. Only coloured warning text and Thematic as a light purple behind white text need a new screen shade. The spike also changes the event colours.
- **aegee.org** (WordPress with the Avada theme): the five standard VI colours without their tones, its own greys, and a yellow link colour (`#EAB818`) at 1.85:1, far under the AA minimum of 4.5:1.

So the same VI is copied by hand into three places, and the copies have drifted apart.

The VI is changing too. VI 2.0 dates from 2017. CC is preparing a VI 2.5 with minor changes, which the CD approves. At the same time a new digital VI moves further away from VI 2.0, for example with rounded corners instead of sharp ones, and will feed both aegee.org and MyAEGEE. Building doesn't wait for that approval: the work moves towards the proposed VI in close contact with CC and the CD.

## Options

**Token format**

| Option | Upside | Downside |
| --- | --- | --- |
| **DTCG JSON, built with Style Dictionary** | W3C format that design tools read and write; one build makes every output | A build step and a new tool |
| CSS custom properties as the source | Simplest | No metadata; no round trip to design tools |
| `main.scss` stays the source | No new tool | Tied to Vue, Bulma and MyAEGEE |

**Where the tokens live**

| Option | Upside | Downside |
| --- | --- | --- |
| **Own repository under the AEGEE organisation** | aegee.org doesn't depend on MyAEGEE | One more repository to maintain and release |
| `libs/tokens` in MyAEGEE | No extra repository; fits ADR-0006; release-please and Dependabot already run there | aegee.org takes its file from a MyAEGEE release |

## What I propose

1. **One token source, led by the VI**, in DTCG JSON and built with Style Dictionary. It is released as a versioned npm package with release-please (ADR-0014) and bumped by Dependabot (ADR-0021). aegee.org downloads the built CSS file from the release.
2. **Three layers of tokens:**
   - VI values: the VI colours and their tones, type, spacing and radius;
   - purpose tokens: UI roles (action, link, focus, status) and the colour meanings, each pointing at a VI value;
   - for each purpose token, the places in MyAEGEE that use it, so a change shows what it touches.
3. **Every colour gets a written purpose**, not only the event-type colours: the calendar, body tags, statistics charts, status notices and so on. aegee.org's pillars and MyAEGEE's event types point at the same colour meanings, so a colour means one thing on both sites. Which colour each event type gets is design work in the token source; changing it needs no change to this ADR. Colour is never the only signal: event types and statuses keep their text label.
4. **One build, three outputs:**

   | Output | For | When |
   | --- | --- | --- |
   | `main.scss` variables | Vue app | Now, generated instead of the hand-written VI block |
   | `tokens.css` | React app | From React phase 1 |
   | CSS custom properties | aegee.org theme | Now |

   The package also ships the fonts, self-hosted: Bebas Neue Bold and Open Sans. Google Fonts only serves Bebas Neue Regular.
5. **CI checks contrast.** Each text token names the backgrounds it is meant for. CI fails a pair below 4.5:1 for text, or below 3:1 for control boundaries and focus rings (WCAG 2.2 AA). This also catches pairs that no page shows yet, and it covers aegee.org.
6. **Who decides:**
   - CC owns the VI: the colours and their tones, typefaces, logo and colour meanings;
   - the CD approves a new VI version, such as VI 2.5. Building doesn't wait for it;
   - maintainers review and merge the tokens and the components. The designer advises through comments and never blocks a release; design fixes come as follow-up PRs.
7. **The component library lives in `libs/ui` in MyAEGEE**, built on React Aria Components, CSS Modules and the purpose tokens. Only MyAEGEE uses it, because aegee.org runs on WordPress. Each component is built when the first route needs it:

   | Group | Components |
   | --- | --- |
   | Actions | Button, Link |
   | Fields | Text field, Select, Checkbox, Radio group, Date picker, each with label, description and error |
   | Data | `DataTable` (ADR-0016), Pagination, empty state |
   | Labels | Tag (event type, status) |
   | Feedback | Notice, Toast |
   | Layout | Card, Dialog, Tabs, navigation |
   | Media | Icon |

   Every component PR adds or updates its Storybook story and shows a screenshot, so design can comment.
8. **Stories are tests.** Every story runs in a real browser through Storybook's Vitest addon (ADR-0018), and axe checks it against WCAG 2.2 AA. The axe check per page that may only get better (ADR-0018) stays.
9. **Icons, toasts and other widgets:**
   - icons: Lucide in React, always through the `Icon` component. The Vue app keeps FontAwesome until each area moves. All 76 icons in use today have a Lucide equivalent;
   - toasts: React Aria's Toast, wrapped in `libs/ui`. It already announces to screen readers and handles focus;
   - charts (Chart.js), the calendar (FullCalendar) and maps (MapLibre): the library is chosen per widget when its route moves. Whatever is chosen takes its colours from the purpose tokens and gets a text alternative, such as a table under a chart or a list view of the calendar.
10. **Vue and React stay in step.** The Vue app takes token changes only, through the generated `main.scss`, and gets no new component work, because it is thrown away once a route moves. Every PR that moves a route shows screenshots of the Vue and the React version from the mocked suite, and a person compares them. No visual regression tests (ADR-0018).

## Benefits I see

- A VI change is made once and reaches the Vue app, the React app and aegee.org.
- The React app starts on the VI colours, not on a separate palette.
- A colour means the same thing everywhere, and its purpose is written down.
- Nothing waits on a design approval to ship.

## Consequences / tradeoffs

- A token change reaches MyAEGEE only after a release and a Dependabot bump.
- Values built ahead of VI 2.5 may change again if the CD decides differently.
- Every colour needs a written purpose before it goes into the token source.
- Vue and React show different icons until each area has moved. A whole area moves at once, so the two styles don't meet on one page.
- A shared FontAwesome to Lucide name map is needed, because discount categories store FontAwesome names in the database.
- The spike's `tokens.css` is replaced by the generated file.

## Decision

**Working draft.** lvugts chose this in the ADR interview; it is not open for team review yet.

Deciding factors (ADR interview, 2026-12-12):
- lvugts: DTCG JSON with Style Dictionary as an npm package; `main.scss` generated now so both apps share one source from the start.
- Building doesn't wait for the CD's approval of VI 2.5.
- A designer shouldn't be able to block a release: maintainers merge, design advises.
- Colours get a purpose, linked to their place in MyAEGEE; pillars and event types share one set of colour meanings.
- Lucide for React; Vue keeps FontAwesome. Fonts are self-hosted.

## Related sources

- React migration spike: #2333
- Design PRs on the VI colours: #2357, #2359, #2474, #2476, #2481, #2484, #2486
- [DTCG format](https://www.designtokens.org/), [Style Dictionary](https://styledictionary.com/)
- [React Aria Toast](https://react-spectrum.adobe.com/react-aria/Toast.html), [Storybook accessibility tests](https://storybook.js.org/docs/writing-tests/accessibility-testing), [Lucide](https://lucide.dev/)
- [EN 301 549 V4.1.1](https://nda.ie/news/en301549-published), [European Accessibility Act](https://eur-lex.europa.eu/eli/dir/2019/882/oj)
- ADR-0006, ADR-0014, ADR-0016, ADR-0018, ADR-0021

## Open questions

- For the CD to decide: which accessibility rules AEGEE adheres to, and how far it goes (for example the European Accessibility Act and EN 301 549).
- Own repository for the tokens, or `libs/tokens` in MyAEGEE? An own repository keeps aegee.org independent of MyAEGEE. `libs/tokens` saves a repository and fits if the aegee.org CMS becomes a MyAEGEE module.
- Should component stories fail CI on any axe violation, or keep a baseline that may only go down, like the pages?
- Does every interactive component need a keyboard test, one that checks where focus lands after Tab, Enter, the arrows and Esc?
- Which libraries for charts, the calendar and maps once their routes move?
- Do we want to include a dark mode from the start?
