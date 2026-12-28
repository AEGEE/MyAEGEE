# ADR-0013: Dates and times

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

The platform has no single rule for dates and times, and the gaps show up as bugs:

- A birthday is saved a day early for users east of UTC: the form sends a local midnight, and core formats the date in the server's time zone.
- Statutory date-only fields given with an offset move to another day. statutory also sets `moment.tz.setDefault('CET')` in its Event model.
- network compares "elected today" in the server's time zone, so a user ahead of the server gets a 422 between their midnight and the server's.
- The frontend shows everything in the browser's time zone, with a tooltip that says so. Some texts say dates are not in CET, while others follow the browser.
- The mocked frontend tests fix the browser to `Europe/Brussels`, which hides these bugs.

AEGEE spans roughly UTC−1 to UTC+4. Events happen in one place, while their deadlines concern people across the whole network.

**The base rule is simple: moments are stored in UTC, and the frontend shows them in the viewer's time zone.** The server still needs a time zone in two places, which the options below are about:

- when it checks a rule about a calendar date, such as "the election date can't be in the future";
- when someone types a deadline such as "15 March, 23:59", to know which moment that is.

## Options

### Whose "today" when the server checks a calendar date

| Option                                                               | Upside                               | Downside                                       |
| -------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------- |
| The client sends its date; the server accepts it within a day of UTC | Exact                                | Needs extra input in every request             |
| One organisation zone (`Europe/Brussels`)                            | Simple                               | Rejects honest users far east or west          |
| **Today anywhere in the network (up to today in UTC+4)**             | Simple, never rejects an honest user | Allows a few hours early for users in the west |

### Which zone a typed deadline is read in

| Option                                      | Upside                                         | Downside                                        |
| ------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| **A fixed list per field**                  | Predictable; no guessing when someone types it | A deadline that moves keeps its zone            |
| By where it falls (during the event or not) | No list                                        | Circular when typed in; can flip near the start |
| A zone chosen per deadline by the organiser | Flexible                                       | One more field each; easy to get wrong          |

## What I propose

1. **Instants** (start and end times, deadlines, `created_at`) are stored as `timestamptz` and always returned with `Z`. The API **accepts any explicit offset** (`Z` or `+02:00`) and **rejects timestamps without one**, because those are ambiguous.
2. **Calendar dates** (birthday, term start, election date) are only accepted as `YYYY-MM-DD`, stored as `date` and compared as days.
3. **`TZ=UTC`** in every service image and database session.
4. In Zod (ADR-0010): `z.iso.datetime({ offset: true })` for instants and `z.iso.date()` for calendar dates, so the generated OpenAPI says `date-time` or `date` for each field.
5. **"Today" for calendar-date rules** means today anywhere in the network: a date is accepted up to today in UTC+4.
6. **Events get a time zone** (an IANA name such as `Europe/Istanbul`), **required on new events**. Online events default to `Europe/Brussels`. Old events stay empty and keep showing times in the viewer's zone, as today.
7. **Whose clock:**
   - an event's own times (`starts`, `ends`, and later things that happen during the event, such as voting sessions) use **the event's time zone**;
   - **application periods and deadlines for the whole network use `Europe/Brussels`**: event application periods, Summer University season-wide periods and deadlines, and statutory deadlines before the event;
   - each field's zone comes from **a fixed list per field**, not from where the date falls;
   - the page also shows the viewer's local time next to it.
8. **Statutory:** every deadline that exists today falls before the event, as the CIA sets them (proposals, candidatures, members lists, booklet, applications). So all current statutory deadline fields are in `Europe/Brussels`. The event's zone applies to `starts` and `ends`, and to in-event items once they exist (the votings rework, #2300).
9. **Tests in more than one time zone.** The mocked suite fixes the browser to `Europe/Brussels`, which hides time zone bugs. The specs for pages that send or show dates (birthday, event and statutory editors, application periods, board election date) also run in one zone west of UTC and one east of it (for example `Atlantic/Azores` and `Asia/Yerevan`). The rest of the suite stays on Brussels. After the React move, date helpers and form components get the same treatment in Vitest.

## Benefits I see

- One rule that every service and form follows.
- Deadlines mean the same moment for everyone, and say whose clock they use.
- The known bugs get a clear fix instead of a local workaround each.

## Consequences / tradeoffs

- An audit of every date field per service (instant or calendar date, which zone) is needed before validators get stricter. What current forms and stored production data send must be checked first.
- Mail templates that print dates need the same rule (ADR-0017). A mail has no browser, so it prints a time in its field's zone (point 7) and names the zone. A time zone setting per user, for mails and notifications, can come later.
- Events, Summer University events and statutory events get a time zone field, required on new events.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: "today anywhere in the network" for plain calendar dates.
- Add a time zone to events and make it required.
- Statutory deadlines before the event in `Europe/Brussels`, during the event in the event's local zone; a fixed list per field.
- Event application periods and Summer University season-wide periods in `Europe/Brussels`.
- Date specs also run in one zone west and one east of UTC.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: store dates in UTC and let the frontend show them in the user's zone. That is the base rule (points 1 and 7); the context now says so first, and the options are named after the two places where the server still needs a zone.

## Related sources

- ADR-0010, ADR-0017
- `apps/frontend/src/components/notifications/TimezoneNotification.vue`

## Open questions for the team

- None.
