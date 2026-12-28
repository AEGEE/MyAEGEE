# backend-test-utils

Test-only helpers for the Node services' jest suites and CI. How to use them:
[docs/testing/backend-openapi.md](../../docs/testing/backend-openapi.md).

| File                        | What                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openapi.js`                | `createContract()` and `createRequestHook()`: checks each test response (and each accepted JSON request body) against `<service>/openapi.yaml`; `resetHitsFile()`                                       |
| `spec-lint.js`              | The spec conventions (closed response schemas, `x-free-form`, no `Todo`, no status ranges, operation-level `x-untested`). `createContract()` runs them; as a CLI it checks every spec in `redocly.yaml` |
| `jest-global-setup.js`      | jest `globalSetup` that starts `OPENAPI_HITS_FILE` afresh for each run                                                                                                                                  |
| `routes.js`                 | Records the routes `lib/server.js` registers (`instrumentExpress`, `listExpressRoutes`) and lists spec operations (`listSpecOperations`, `listOperations`)                                              |
| `unexercised.js`            | CLI: documented responses that no test produced                                                                                                                                                         |
| `check-coverage.js`         | CLI: merges the CI shards' coverage and checks the service's `jest.coverageThreshold`                                                                                                                   |
| `check-coverage-lowered.js` | CLI: fails when a branch lowers the ratchet without a `Coverage-lowered: <service>: <why>` commit trailer                                                                                               |
| `check-codecov-builds.js`   | CLI: checks `codecov.yml` `after_n_builds` against the uploads in `.circleci/config.yml`                                                                                                                |
| `test/`                     | Their unit tests: `node --test libs/backend-test-utils/test/`                                                                                                                                           |

The package is `@myaegee/backend-test-utils`. It has no dependencies of its own: `ajv`, `ajv-formats`,
`yaml` and `istanbul-lib-coverage` are resolved from the service being checked (`createRequire`),
or from `core` for `check-codecov-builds.js` and the unit tests. Services require the helpers
as `@myaegee/backend-test-utils/openapi`. Lint with Oxlint: `pnpm --filter @myaegee/backend-test-utils lint`.
