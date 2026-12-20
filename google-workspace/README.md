# google-workspace

Manages `@aegee.eu` Google Workspace accounts for MyAEGEE. Replaces `gsuite-wrapper`.
Phase 1 covers the account lifecycle: create (always suspended), suspend, activate.

The API has no authentication. It is only reachable from other containers on the
`OMS` network; Traefik routes nothing but `/api/google-workspace/healthcheck`.
The frontend goes through core (`POST /members/:user_id/workspace-account`).

## API

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/healthcheck` | | |
| POST | `/account` | `{ userPK, givenName, familyName, recoveryEmail, antenna, primaryEmail? }` | 201 created (suspended), 200 if the address already belongs to this `userPK`, 409 if it belongs to someone else |
| PUT | `/account/:userKey/suspend` | | `userKey` = primary email or Google user id |
| PUT | `/account/:userKey/activate` | | |

`primaryEmail` defaults to `firstname.lastname@aegee.eu`, with accents, spaces and
punctuation removed. The MyAEGEE user id is stored in the account's `externalIds`.

## Configuration

`lib/config/default.json`, overridable through environment variables
(`lib/config/custom-environment-variables.json`):

| Key | Env | Default |
|---|---|---|
| `orgUnitPath` | `GOOGLE_WORKSPACE_ORG_UNIT` | `/gsuiteWrapperTest` |
| `restrictToOrgUnit` | `GOOGLE_WORKSPACE_RESTRICT_TO_ORG_UNIT` | `true`: suspend/activate refuse accounts outside `orgUnitPath` |
| `domain` | `GOOGLE_WORKSPACE_DOMAIN` | `aegee.eu` |

The org unit defaults are for testing only. The root `.env` of the **production** server must set:

```bash
# full path of the org unit, starting with /
GOOGLE_WORKSPACE_ORG_UNIT=/<real org unit>
# existing accounts may live in other org units
GOOGLE_WORKSPACE_RESTRICT_TO_ORG_UNIT=false
```

Then, from the repo root, recreate the container:
`./helper.sh --docker -- up -d --build --force-recreate google-workspace`.
The service logs the org unit in use at startup, and warns if production still has either testing value.

Secrets (gitignored, copy them from the `.example` files):
- `lib/config/myaegee-serviceaccount.json`: the service account key from Google Cloud console
- `lib/config/secrets.json`: `delegatedUser` (the admin the service account impersonates) and `customer_ID`

Core only calls this service when `GOOGLE_WORKSPACE_ENABLED=true`.

## Tests

```bash
npm test                  # offline: payload builder + request validation, no Google calls
```

These talk to the **real** Google Admin API inside `orgUnitPath`. Google propagates
changes slowly, so run one case at a time (see `test/README.md`):

```bash
npx mocha test/accounts.test.js --timeout 20000 --grep "Should add an account"
npx mocha test/server/accounts-server.test.js --timeout 20000 --grep "Should add an account"
```

The last case of each file deletes the test account again.
