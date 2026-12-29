const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

// Run in the service directory, where its own dependencies and configuration live.
const cwd = process.cwd();
const [task, ...args] = process.argv.slice(2);
const env = { ...process.env };
const marker = () => path.join(cwd, "state", `.seed-executed-${env.NODE_ENV || "development"}`);
const hasSeed = fs.existsSync(path.join(cwd, "scripts", "seed.js"));

function runNode(modulePath, argv, options = {}) {
  const result = spawnSync(process.execPath, [...(options.nodeArgs || []), modulePath, ...argv], {
    cwd,
    env: options.env || env,
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0 && !options.allowFailure) {
    process.exit(result.status || 1);
  }
}
function sequelize(command, options) {
  runNode(require.resolve("sequelize-cli/lib/sequelize", { paths: [cwd] }), [command], options);
}
function setup() {
  // This drops the database. "test" is for CI and the test suites.
  if (!["development", "test"].includes(env.NODE_ENV)) {
    process.stderr.write(
      `Not dropping the database: NODE_ENV is "${env.NODE_ENV ?? ""}", it has to be development or test.\n`,
    );
    process.exit(1);
  }
  sequelize("db:drop", { allowFailure: true });
  sequelize("db:create");
  sequelize("db:migrate");
  if (hasSeed) {
    fs.rmSync(marker(), { force: true });
  }
}
function seed() {
  runNode(path.join(cwd, "scripts", "seed.js"), [], {
    env: { ...env, LOGLEVEL: "info" },
    nodeArgs: ["--experimental-repl-await"],
  });
  fs.mkdirSync(path.dirname(marker()), { recursive: true });
  fs.closeSync(fs.openSync(marker(), "w"));
}
switch (task) {
  case "setup": {
    setup();
    break;
  }
  case "test": {
    env.NODE_ENV = "test";
    setup();
    runNode(require.resolve("jest/bin/jest", { paths: [cwd] }), args, {
      env,
      nodeArgs: ["--experimental-vm-modules"],
    });
    break;
  }
  case "seed": {
    seed();
    break;
  }
  case "clear": {
    runNode(path.join(cwd, "scripts", "clear.js"), [], {
      env: { ...env, LOGLEVEL: "info" },
      nodeArgs: ["--experimental-repl-await"],
    });
    fs.rmSync(marker(), { force: true });
    break;
  }
  case "recreate": {
    // Before the database is dropped, not after.
    runNode(path.join(cwd, "scripts", "check-seed-environment.js"), []);
    setup();
    seed();
    break;
  }
  default: {
    process.stderr.write(
      "Usage: workspace-task.js <setup|test|seed|clear|recreate> [jest options]\n",
    );
    process.exitCode = 1;
  }
}
