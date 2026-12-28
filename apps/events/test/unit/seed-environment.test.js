const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "../..");

// Run with only this NODE_ENV (undefined: not set) and without a database to connect to.
function run(command, args, nodeEnv, env = {}) {
  return spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      DB_HOST: "127.0.0.1",
      DB_PORT: "1",
      ...(nodeEnv !== undefined && { NODE_ENV: nodeEnv }),
      ...env,
    },
  });
}

describe("Seed environment", () => {
  test.each([undefined, "", "production", "Production", "developement", "staging"])(
    "should refuse to seed with NODE_ENV %p",
    (nodeEnv) => {
      const result = run(process.execPath, ["scripts/seed.js"], nodeEnv);

      expect(result.status).toEqual(1);
      expect(result.stderr).toContain(`Not seeding: NODE_ENV is "${nodeEnv ?? ""}"`);
      // It stopped before it tried to connect.
      expect(result.stdout).toEqual("");
    },
  );

  test.each(["development", "test", "e2e"])("should allow seeding with NODE_ENV %p", (nodeEnv) => {
    const result = run(process.execPath, ["scripts/check-seed-environment.js"], nodeEnv);

    expect(result.status).toEqual(0);
    expect(result.stderr).toEqual("");
  });

  test.each([undefined, "production"])(
    "should not drop the database in db:recreate with NODE_ENV %p",
    (nodeEnv) => {
      const result = run(
        process.execPath,
        ["../../libs/backend-test-utils/workspace-task.js", "recreate"],
        nodeEnv,
      );

      expect(result.status).toEqual(1);
      expect(result.stderr).toContain("Not seeding");
      // Sequelize, which drops the database, prints its name when it starts.
      expect(result.stdout).toEqual("");
    },
  );
});

// The script needs `sh`, which Windows doesn't have.
const describeWithShell = process.platform === "win32" ? describe.skip : describe;

describeWithShell("Container start", () => {
  let binDir;

  // An `npm` that only prints what it was asked to run, and fails for $FAILS.
  beforeAll(() => {
    binDir = fs.mkdtempSync(path.join(os.tmpdir(), "seed-environment-"));
    fs.writeFileSync(path.join(binDir, "npm"), '#!/bin/sh\necho "npm $*"\n[ "$2" != "$FAILS" ]\n', {
      mode: 0o755,
    });
  });

  afterAll(() => {
    fs.rmSync(binDir, { recursive: true, force: true });
  });

  test.each([
    [undefined, false],
    ["", false],
    ["production", false],
    ["developement", false],
    ["test", false],
    ["development", true],
  ])("should with NODE_ENV %p seed: %p", (nodeEnv, seeds) => {
    const result = run("sh", ["docker/events/bootstrap.sh"], nodeEnv, {
      PATH: `${binDir}:${process.env.PATH}`,
    });

    // The service only starts when this succeeds.
    expect(result.status).toEqual(0);
    expect(result.stdout).toContain("npm run db:migrate");
    expect(result.stdout.includes("npm run db:seed")).toEqual(seeds);
  });

  test.each([undefined, "production", "development"])(
    "should not start the service with NODE_ENV %p when the migrations fail",
    (nodeEnv) => {
      const result = run("sh", ["docker/events/bootstrap.sh"], nodeEnv, {
        PATH: `${binDir}:${process.env.PATH}`,
        FAILS: "db:migrate",
      });

      expect(result.status).toEqual(1);
      expect(result.stdout).not.toContain("npm run db:seed");
    },
  );
});
