# ADR-0017: Mail delivery from a Postgres outbox

- Status: **Accepted**
- Date: 2026-12-06, changed after review on 2026-12-10
- Proposed by: WikiRik (ADR interview, 2026-12-06; review of #2485, 2026-12-10)
- Accepted: 2026-12-14

## Context

There are two mail systems, and every mail template exists twice:

- **The Elixir mailer** (`apps/mailer/`): every service calls it synchronously over HTTP today. It renders `.eex` templates. Some flows depend on the synchronous call: when the mail fails, the change is rolled back and the user is told nothing was saved.
- **The Python dispatcher** (`dispatcher/`): it consumes a RabbitMQ queue, renders Jinja2 templates, retries through parking queues and sends alerts. It is meant to replace the mailer, but **nothing sends to it yet**.

Both render the same contract (`apps/mailer/contract/mail-templates.json`), and tests keep the two template sets in sync. Every new mail is written twice, in two languages.

Whichever system sends the mail, a service needs an **outbox**: the mail is written in the same database transaction as the change. Otherwise a crash can lose a mail, or send one for a change that was rolled back.

## Options

| Option                                                                          | Upside                                                                                                                                     | Downside                                                                               |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Finish the dispatcher, retire the Elixir mailer                                 | Retries and alerting exist; Elixir is the rarest skill here                                                                                | Python stays as an exception; RabbitMQ in production next to the outbox, only for mail |
| Keep the Elixir mailer, delete the dispatcher                                   | No new infrastructure                                                                                                                      | Keeps the rarest language; no retries                                                  |
| **A TypeScript mail library on the shared stack, with the outbox as the queue** | One language and one database (ADR-0002, ADR-0009); no RabbitMQ; templates in React, like the frontend (ADR-0016); Zod for mail parameters | Rewrites the templates once; throws away the dispatcher work                           |

## What I propose

1. **A TypeScript mail library, `@myaegee/mail`, replaces both the Elixir mailer and the Python dispatcher.** No RabbitMQ.
2. **Each service has an outbox table** in its own database (ADR-0008), created by its own migrations (ADR-0012). The mail is written in the same transaction as the change.
3. **The outbox is the queue.** A sender from the library runs in each service. It picks up pending mails, renders and sends them, and retries with a growing delay. Several instances of a service can run at once without sending a mail twice (rows are claimed with `FOR UPDATE SKIP LOCKED`). A mail that still fails after its retries raises an alert for the maintainers (ADR-0019).
4. **"The mail failed, so nothing was saved" goes away.** The mail is queued and retried. Flows that say otherwise change their wording ("we'll send you an email shortly"). A mail that really can't be delivered raises an alert for the maintainers, not an error in the user's browser.
5. **Templates are React components** ([React Email](https://react.email)), written once in the library. Each template has a Zod schema for its parameters (the same pattern as the API contract, ADR-0010), its examples and its sender. Tests render every template from its examples. This replaces `apps/mailer/contract/mail-templates.json`, the `.eex` templates and the Jinja2 templates.
6. **The library sends through a small transport interface** (SMTP, or a provider API such as the Gmail API). Which transport production uses is decided in the private infrastructure repository. Local development keeps Mailpit.
7. **Order of the switch:**
   - `dispatcher/` is deleted once this ADR is accepted, because nothing sends to it;
   - each service switches from the Elixir mailer to its outbox on its own. A service doesn't have to be TypeScript first;
   - the Elixir mailer keeps working for the services that haven't switched, and is deleted when the last one has.

## Benefits I see

- One mail system, and each template written once, in the language of the rest of the stack.
- No new production service: the queue is a table in a database we already run.
- Retries and alerting instead of failed requests.
- No mail lost between a saved change and the queue.
- In the modular monolith (ADR-0004), the library becomes the mail module as it is.

## Consequences / tradeoffs

- No Python and no RabbitMQ in production. Python stops being an exception to ADR-0002.
- Each service gets an outbox table and runs a sender.
- The ~40 templates are rewritten once in React. The contract checks in `apps/mailer/contract/` move to the library.
- RabbitMQ leaves the local compose setup together with the dispatcher.
- Mail templates that print dates follow ADR-0013.

## Decision

**Accepted (2026-12-14).** WikiRik chose this after the team review of #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: finish the dispatcher now, but reconsider a TypeScript mail service with a Postgres queue later.
- Zod as the source of the mail parameters.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: don't add infrastructure such as RabbitMQ just to send mail; write mails in React like the frontend; a simple transport with retries in the module is enough.
- WikiRik: take the TypeScript option now instead of later, as a shared library with a sender in each service. The dispatcher goes first, the Elixir mailer last.

## Related sources

- `dispatcher/` was deleted in the Phase 3 layout move. Git history keeps its README.
- [apps/mailer/contract/README.md](../../apps/mailer/contract/README.md)
- [React Email](https://react.email)
- ADR-0002, ADR-0004, ADR-0006, ADR-0008, ADR-0009, ADR-0010, ADR-0012, ADR-0013, ADR-0016, ADR-0019

## Open questions for the team

- Which transport production uses (decided in the private infrastructure repository).
