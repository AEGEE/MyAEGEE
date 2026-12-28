// When CI may skip the mocked-API suite, and that everything else runs it.
// Run: node --test scripts/   (part of `pnpm run lint`)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { canAffectMockedTests, decide } from "./can-skip-mocked-tests.ts";

const root = path.resolve(import.meta.dirname, "../../..");

describe("the changed files", () => {
  for (const file of [
    "apps/frontend/src/views/events/Single.vue",
    "apps/frontend/docker/devserver/proxy.js",
    "tests/e2e/ui/smoke/routes.spec.ts",
    "tests/e2e/scripts/can-skip-mocked-tests.ts",
    "apps/core/scripts/seed-permissions.js",
    "apps/core/package.json",
    "apps/mailer/contract/mail-templates.json",
    "libs/api-types/core.ts",
    "libs/backend-test-utils/package.json",
    ".circleci/config.yml",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "codecov.yml",
    // Not there today: nobody has said yet that the tests don't use them.
    "apps/new-service/lib/run.js",
    "libs/new-library/index.js",
    "postcss.config.js",
    "documents/README.md",
  ]) {
    test(`${file} runs the tests`, () => {
      assert.equal(canAffectMockedTests(file), true);
    });
  }

  for (const file of [
    "docs/testing/running.md",
    "README.md",
    "infra/gateways/docker/docker-compose.yml",
    "scripts/check-gateway.sh",
    ".github/dependabot.yml",
    "apps/core/lib/members.js",
    "apps/core/openapi.yaml",
    "apps/statutory/test/api/events.test.js",
    "apps/mailer/lib/omsmailer_web/router.ex",
    "libs/backend-test-utils/openapi.js",
  ]) {
    test(`${file} doesn't`, () => {
      assert.equal(canAffectMockedTests(file), false);
    });
  }

  // Keeps the lists true when the suite or the frontend starts to use another part of the
  // repository: every relative path in their code that leaves their own directory.
  test("every file outside their directories that the suite and the frontend name runs the tests", () => {
    const own = ["tests/e2e", "apps/frontend"];
    const files = execFileSync("git", ["ls-files", "-z", ...own], { cwd: root, encoding: "utf8" })
      .split("\0")
      .filter((file) => /\.(c?js|ts|vue|scss)$/.test(file) && !file.includes("/lint/fixtures/"));
    const named = files.flatMap((file) =>
      [
        ...fs
          .readFileSync(path.join(root, file), "utf8")
          .matchAll(/["'`]((?:\.\.\/)+[^"'`\s]+)["'`]/g),
      ]
        .map((match) => path.posix.join(path.posix.dirname(file), match[1]))
        .filter(
          (target) =>
            !target.startsWith("..") &&
            !own.some((directory) => target === directory || target.startsWith(`${directory}/`)) &&
            fs.statSync(path.join(root, target), { throwIfNoEntry: false })?.isFile(),
        ),
    );

    assert.ok(named.includes("apps/core/scripts/seed-permissions.js"));
    assert.deepEqual(
      named.filter((file) => !canAffectMockedTests(file)),
      [],
    );
  });
});

describe("the comparison with stable", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "can-skip-mocked-tests-"));
  after(() => {
    fs.rmSync(directory, { recursive: true });
  });

  // Git without the settings of the machine, and without the repository a git hook runs in.
  const env = {
    PATH: process.env.PATH,
    GIT_CONFIG_GLOBAL: os.devNull,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
  const git = (...args: string[]): void => {
    execFileSync("git", args, { cwd: directory, env, stdio: "ignore" });
  };
  const write = (file: string): void => {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), `the content of a file that can move\n`);
  };
  const commit = (): void => {
    git("add", "--all");
    git("commit", "--quiet", "--message", "test");
  };
  // A branch from the first commit with one more commit, that `change` makes.
  const branch = (name: string, change: () => void): void => {
    git("checkout", "--quiet", "-b", name, "start");
    change();
    commit();
  };

  git("init", "--quiet", "--initial-branch", "start");
  write("apps/frontend/src/moved.js");
  commit();
  git("checkout", "--quiet", "-b", "their-work");
  write("apps/frontend/src/merged-later.js");
  commit();
  git("update-ref", "refs/remotes/origin/stable", "HEAD");

  test("skips a branch that only changes what the tests don't read, also when stable moved on", () => {
    branch("backend", () => {
      write("apps/core/lib/new.js");
      write("docs/an é.md");
    });
    assert.deepEqual(decide(directory, "backend"), {
      skip: true,
      reason: "none of the 2 changed file(s) can affect them",
    });
  });

  test("runs them on stable, whatever changed", () => {
    assert.equal(decide(directory, "stable").skip, false);
  });

  test("runs them when one of the files can affect them", () => {
    branch("both", () => {
      write("apps/core/lib/new.js");
      write("tests/e2e/ui/new.spec.ts");
    });
    assert.equal(decide(directory, "both").skip, false);
  });

  test("runs them when a file moved out of the frontend", () => {
    branch("moved", () => {
      fs.mkdirSync(path.join(directory, "docs"), { recursive: true });
      git("mv", "apps/frontend/src/moved.js", "docs/moved.js");
    });
    assert.equal(decide(directory, "moved").skip, false);
  });

  test("runs them when nothing differs from stable", () => {
    git("checkout", "--quiet", "origin/stable");
    assert.equal(decide(directory, "same").skip, false);
  });

  test("runs them without a commit in common with stable", () => {
    git("checkout", "--quiet", "--orphan", "unrelated");
    commit();
    assert.equal(decide(directory, "unrelated").skip, false);
  });

  test("runs them without a stable to compare with", () => {
    git("checkout", "--quiet", "backend");
    git("update-ref", "-d", "refs/remotes/origin/stable");
    assert.equal(decide(directory, "backend").skip, false);
  });
});
