// The db:* scripts that drop or empty a database refuse to run outside development and tests.
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "../../..");
const services = ["core", "discounts", "events", "network", "statutory", "summeruniversity"];
const refused = [undefined, "", "production", "Production", "developement", "e2e"];

const scriptsOf = (service) =>
  JSON.parse(fs.readFileSync(path.join(root, "apps", service, "package.json"), "utf8")).scripts;

// Runs a "node <file> <arguments>" script of a service's package.json. Nothing listens on port 1,
// so a script that should have refused can't reach a database either.
function run(service, script, nodeEnv, cwd = path.join(root, "apps", service)) {
  const [node, file, ...args] = scriptsOf(service)[script].split(" ");
  assert.equal(node, "node");
  const env = { ...process.env, DB_HOST: "127.0.0.1", DB_PORT: "1", NODE_ENV: nodeEnv };
  if (nodeEnv === undefined) {
    delete env.NODE_ENV;
  }
  return spawnSync(process.execPath, [path.resolve(root, "apps", service, file), ...args], {
    cwd,
    env,
    encoding: "utf8",
  });
}

for (const service of services) {
  for (const script of ["db:setup", "db:clear", "db:recreate"]) {
    if (script in scriptsOf(service)) {
      test(`${service}: ${script} refuses to run outside development`, () => {
        // Tests don't use db:clear.
        const values = script === "db:clear" ? [...refused, "test"] : refused;
        for (const nodeEnv of values) {
          const result = run(service, script, nodeEnv);
          assert.equal(result.status, 1, `NODE_ENV ${nodeEnv}`);
          assert.match(result.stderr, /^Not .*NODE_ENV is ".*", it has to be /);
          // Sequelize and the logger, which come after the check, write to stdout.
          assert.equal(result.stdout, "");
        }
      });
    }
  }
}

test("db:setup drops, creates and migrates in development and test", (t) => {
  // A service with a fake Sequelize CLI, which only prints the command.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "db-scripts-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const cli = path.join(cwd, "node_modules/sequelize-cli/lib");
  fs.mkdirSync(cli, { recursive: true });
  fs.writeFileSync(path.join(cli, "sequelize.js"), "console.log(process.argv[2]);\n");

  for (const nodeEnv of ["development", "test"]) {
    const result = run("discounts", "db:setup", nodeEnv, cwd);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split(/\r?\n/), ["db:drop", "db:create", "db:migrate"]);
  }
});

for (const service of ["core", "events"]) {
  test(`${service}: db:clear connects to the database in development`, () => {
    const result = run(service, "db:clear", "development");
    assert.doesNotMatch(result.stderr, /Not clearing/);
    assert.match(result.stdout, /Unable to connect to the database/);
  });
}
