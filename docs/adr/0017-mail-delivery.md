# ADR-0017: Mail delivery through the dispatcher

- Status: **Proposed**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)

## Context

There are two mail systems, and every mail template exists twice:
- **The Elixir mailer** (`mailer/`): every service calls it synchronously over HTTP today. It renders `.eex` templates. Some flows depend on the synchronous call: when the mail fails, the change is rolled back and the user is told nothing was saved.
- **The Python dispatcher** (`dispatcher/`): it consumes a RabbitMQ queue, renders Jinja2 templates, retries through parking queues and sends alerts. It is meant to replace the mailer, but **nothing sends to it yet**.

Both render the same contract (`mailer/contract/mail-templates.json`), and tests keep the two template sets in sync. Every new mail is written twice, in two languages.

## Options

| Option | Upside | Downside |
| --- | --- | --- |
| **Finish the dispatcher, retire the Elixir mailer** | Retries and alerting exist; Elixir is the rarest skill here | Python stays as an exception; RabbitMQ in production |
| Keep the Elixir mailer, delete the dispatcher | No new infrastructure | Keeps the rarest language; no retries |
| A TypeScript mail service on the shared stack, with a queue in Postgres | One language and one database (ADR-0002, ADR-0009); Zod for mail parameters | Rewrites both; throws away the dispatcher work |

## What I propose

1. **Finish the dispatcher and retire the Elixir mailer.** Python stays as the one exception to ADR-0002, for this service. RabbitMQ runs in production.
2. Services **publish mail messages through an outbox**: the message is written in the same database transaction as the change, then published to the queue. A crash or a queue outage can't lose a mail or send one for a change that was rolled back.
3. **"The mail failed, so nothing was saved" goes away.** The mail is queued and retried. Flows that say otherwise change their wording ("we'll send you an email shortly"). A mail that really can't be delivered raises an alert for the maintainers, not an error in the user's browser.
4. **Mail parameters get Zod schemas as their source**, the same pattern as the API contract (ADR-0010). A shared `mail-contract` library holds a Zod schema per template, next to its examples and `senders` list. `mailer/contract/mail-templates.json` is generated from it and committed with a drift check, so the dispatcher and its pytest keep reading JSON. The Python and Node validators handle whatever JSON Schema the generator emits, instead of today's deliberately small subset. Until a service is TypeScript, the hand-written manifest stays the source.

## Benefits I see

- One mail system, and each template written once.
- Retries and alerting instead of failed requests.
- No mail lost between a saved change and the queue.

## Consequences / tradeoffs

- RabbitMQ becomes a production service (set up in the private infrastructure repository).
- Each service needs an outbox table and a publisher, which belongs in the shared libraries.
- The Elixir mailer and its templates are removed once nothing calls it.
- The contract checks in `mailer/contract/` move to the generated manifest; its README's rule "any other keyword is an error" changes.

## Decision

**Proposed.** WikiRik chose this in the ADR interview; it is open for team review before it is accepted.

Deciding factors (ADR interview, 2026-12-06):
- WikiRik: go with finishing the dispatcher now, but **reconsider the TypeScript mail service with a Postgres queue later**, for example with the modular monolith (ADR-0004).
- Zod as the source of the mail parameters, with the JSON manifest generated.

## Related sources

- [dispatcher/README.md](../../dispatcher/README.md)
- [mailer/contract/README.md](../../mailer/contract/README.md)
- ADR-0002, ADR-0004, ADR-0009, ADR-0010

## Open questions for the team

- When to look again at a TypeScript mail service with a Postgres queue.
