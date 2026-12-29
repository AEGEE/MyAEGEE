// The example users have a public password, so the seed only runs where that is safe: local
// setups (development), CI (test) and the end-to-end tests (e2e).
// Load this before the config, which turns an empty NODE_ENV into "development".
const SEED_ENVIRONMENTS = ["development", "test", "e2e"];

if (!SEED_ENVIRONMENTS.includes(process.env.NODE_ENV)) {
  process.stderr.write(
    `Not seeding: NODE_ENV is "${process.env.NODE_ENV ?? ""}", it has to be one of ${SEED_ENVIRONMENTS.join(", ")}.\n`,
  );
  process.exit(1);
}
