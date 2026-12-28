# ADR-0019: Observability in the apps

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

ADR-0002 chose OpenTelemetry and said Bugsnag can go. Today:

- every service reports errors to Bugsnag, and nothing else alerts on application errors;
- the repo had `monitor/` (an old Grafana, Prometheus and status page) and `monitor-agents/` (log shipping and host metrics), which are not part of the planned production setup;
- where telemetry is collected and stored, and which alerts exist, is decided in the private infrastructure repository (ADR-0003).

## Options

| Option                                                           | Upside                 | Downside                                   |
| ---------------------------------------------------------------- | ---------------------- | ------------------------------------------ |
| Remove Bugsnag with the move to OpenTelemetry                    | Fewer tools at once    | Errors go unnoticed until a backend exists |
| **Keep Bugsnag until an OpenTelemetry backend alerts on errors** | No gap in error alerts | Two error paths for a while                |

## What I propose

This ADR covers **what the apps emit**. The backend that receives it belongs to the private infrastructure repository.

1. **OpenTelemetry setup in a shared library**, used by every service: traces, metrics and logs, sent over OTLP to an endpoint set in configuration. **Without an endpoint, nothing is sent and nothing breaks**, so local development and CI need no collector.
2. **Structured JSON logs to stdout**, with **a request id that travels between services**, so one user action can be followed across them.
3. **Bugsnag stays until a backend that alerts on errors is running.** Then it's removed from every service in one PR.
4. **`monitor/` and `monitor-agents/` are deleted** from the repo. Git keeps them. Phase 2 of the monorepo train removed both folders.

## Benefits I see

- One way to instrument every service.
- No period without error alerts.
- Local development needs nothing extra.

## Consequences / tradeoffs

- Bugsnag and OpenTelemetry both run until the backend exists.
- The request id must be passed on every call between services, including the shared HTTP and core clients.

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: keeping Bugsnag until something replaces its alerts is acceptable.

Deciding factors (review of #2485, 2026-12-10):

- wisienek suggested Sentry. WikiRik: OpenTelemetry in the apps is already decided; which tools receive the data gets its own ADR in a later round.
- wisienek: a tool's own SDK (such as Sentry's) needs little setup but ties us more to that tool; plain OpenTelemetry with our own adapters is the most flexible, but more work to build and test (for example checking that every propagated request is traced). Input for the backend ADR.

## Related sources

- ADR-0002, ADR-0003, ADR-0006

## Open questions for the team

- Which backend and tools receive the telemetry and alert on errors (for example Sentry, GlitchTip or a Grafana stack): a separate ADR in a later round. It also weighs a tool's own SDK against plain OpenTelemetry.
