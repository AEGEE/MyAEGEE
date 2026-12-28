# ADR-0010: API contract (Zod as the source, OpenAPI generated)

- Status: **Accepted**
- Date: 2026-12-06
- Proposed by: WikiRik (ADR interview, 2026-12-06)
- Accepted: 2026-12-14

## Context

Each service has a hand-written OpenAPI file (`apps/<service>/openapi.yaml`, about 13,000 lines over six services). The jest tests check every response, and every JSON request body that is accepted, against it. A route test checks that the file documents exactly the routes Express registers. The TypeScript types in `libs/api-types` are generated from these files, and CI fails when they are out of date. See [docs/testing/backend-openapi.md](../testing/backend-openapi.md).

ADR-0002 picked **Zod** for validation. Once a service is TypeScript (ADR-0011), the same rules would otherwise be written twice: once in Zod for the code and once in YAML for the contract. One of them has to be the source.

Today the services also validate requests in their own way: checks in the handlers and Sequelize model validators. All six Node services already answer a failed validation the same way, through a `makeError` helper copied into each `lib/errors.js`.

## Options

| Option                                                                        | Upside                                                                               | Downside                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Hand-written OpenAPI stays the source; types and validators generated from it | No change to how specs are written                                                   | Validators generated from OpenAPI are weaker than Zod; rules live in YAML, far from the code |
| **Zod is the source; OpenAPI generated from it**                              | Rules live next to the code; one definition gives runtime validation, types and docs | 13,000 lines of YAML to convert, one service at a time                                       |
| Both hand-written, kept in sync by tests                                      | No generator                                                                         | Every change twice; drift only found by tests                                                |

**How the Zod schemas become routes and OpenAPI** (compared in the discounts pilot, point 9)

| Option                                                                                        | Upside                                                                                                  | Downside                                                                                                        |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [`zod-openapi`](https://github.com/samchungy/zod-openapi) next to plain Express routes        | Express handlers stay as they are; built for Zod 4; OpenAPI 3.1                                         | We write the glue ourselves: the validation middleware and the list of routes the generator reads               |
| [oRPC](https://orpc.unnoticed.dev) contract-first, served as REST through its OpenAPI handler | One contract gives validation, OpenAPI and a typed client, with a TanStack Query integration (ADR-0016) | Routes become oRPC procedures instead of Express handlers; its error format must be set up to keep our 422 body |
| [ts-rest](https://ts-rest.com) contract with its Express adapter                              | Similar to oRPC, closer to plain Express                                                                | Another contract layer to learn; its OpenAPI output for Zod 4 has to be checked                                 |

## What I propose

1. **Until a service is migrated to TypeScript, its hand-written `openapi.yaml` stays the source.** Nothing changes for that service.
2. **After the migration, the Zod schemas are the source.** A contributor who adds a field edits the Zod schema. The service's `openapi.yaml` is generated from the schemas and the route definitions.
3. **The generated `openapi.yaml` stays committed**, with a CI check that it is up to date, like the generated API types today. Reviewers keep seeing every contract change as a YAML diff, and the Redocly lint and type generation keep working.
4. **The PR that converts a service to Zod proves the contract stayed the same**: the generated OpenAPI matches the old hand-written file, or the PR lists and explains every difference.
5. **Zod validates requests at runtime from the conversion on.** It replaces the hand-written shape checks in the handlers. The Sequelize model validators go away with the Drizzle step (ADR-0011). Because this changes behaviour, the conversion PR lists which requests are now accepted or rejected differently.
6. **Zod checks the request's shape and every rule that can be decided from the request alone** (types, lengths, formats, required fields, rules across fields of the same request). **Rules that need the database stay in the handlers**: an email that is already taken, membership of an organizing body, the state of a related record. No asynchronous database checks inside Zod.
7. **The 422 response stays as it is today:**

   ```json
   { "success": false, "message": "…", "errors": { "field": ["message", "…"] } }
   ```

   A shared helper turns Zod's issues into `errors`, with nested paths written as `"address.city"` or `"organizers.0.user_id"`. Messages are readable English sentences. Where Zod's default message would reach a user ("Expected string, received number"), the schema sets its own. The helper and the Express middleware that runs the schemas live in the shared library (ADR-0006), not in each service.

8. **The frontend uses the contract in two ways:**
   - API calls are typed from the generated OpenAPI types, or from the chosen tool's typed client (point 9).
   - **A form and the API must give the same validation message for the same input.** So every form that submits to an endpoint uses that service's Zod request schema. A form may only add rules that exist just in the UI. To make that possible, each service keeps its request schemas in a contract module that imports nothing server-side, and publishes it as a workspace library the frontend can import.
9. **The tool is chosen in the discounts pilot (ADR-0011)** from `zod-openapi`, oRPC and ts-rest (see the second table). `zod-openapi` is the starting point. Whichever tool wins must keep:
   - the same REST paths and methods, so the frontend doesn't change;
   - the 422 body of point 7;
   - a generated `openapi.yaml` that is committed and checked (point 3);
   - each route declared once, so the route test ("documents exactly the routes Express registers") keeps working;
   - request schemas in a browser-safe contract module (point 8);
   - Express v5 as the server (ADR-0002).

   The Redocly lint and the spec conventions in docs/testing may change along the way where the generated output is better than what they check today.

## Benefits I see

- A rule is written once and is the same in the code, the docs, the types and the form.
- The frontend and the React rewrite need no change for the switch, because the 422 shape stays.
- The committed YAML keeps contract changes visible in review.

## Consequences / tradeoffs

- Each service's conversion is a real behaviour change and needs careful review of what is now accepted or rejected.
- Contract modules must stay browser-safe: no imports of database code, Node-only modules or server configuration.
- ADR-0008's rule "the app owns its schema" now covers a public contract library per service. Other services still don't import another service's contract module for their own logic. They call its API.
- Mail template parameters follow the same pattern inside the mail library (ADR-0017).

## Decision

**Accepted (2026-12-14).** WikiRik chose this in the ADR interview; the team reviewed it in #2485.

Deciding factors (ADR interview, 2026-12-06):

- WikiRik: the Zod schema is the source once a service is migrated, and OpenAPI is generated from it.
- Runtime validation comes with the Zod conversion, not in a later step.
- The split between Zod (request only) and handlers (database) works.
- Same validation message in the form and the API is wanted, so forms must use the shared schemas.
- `zod-openapi` is the preferred generator; the Redocly checks can improve along the way.

Deciding factors (review of #2485, 2026-12-10):

- wisienek: there should be only one source, so the generated OpenAPI is always valid; suggested oRPC for contract-first communication.
- WikiRik: compare oRPC (and ts-rest) with `zod-openapi` in the discounts pilot, with the constraints of point 9.
- wisienek: prefers ts-rest, as the nicest of the three. WikiRik (2026-12-14): noted for the pilot, which still decides (point 9).

## Related sources

- [docs/testing/backend-openapi.md](../testing/backend-openapi.md)
- `libs/api-types/README.md`
- ADR-0002, ADR-0006, ADR-0008, ADR-0011, ADR-0016, ADR-0021

## Open questions for the team

- `zod-openapi`, oRPC or ts-rest: chosen in the discounts pilot (point 9). `zod-openapi` is the starting point; wisienek prefers ts-rest.
