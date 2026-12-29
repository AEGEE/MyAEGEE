// Decides in CI whether a branch can skip the mocked-API suite, the slowest job.
//
// Usage: node scripts/can-skip-mocked-tests.ts
// Exits with SKIP_EXIT_CODE when none of the files the branch changes can affect the suite. Every
// other exit code means "run the tests": a changed file this script doesn't know, a branch it
// can't compare with `stable`, and also a crash of the script itself. Prints the reason.
//
// It runs before `pnpm install`, so it can only use what comes with Node.
import { execFileSync } from "node:child_process";
import path from "node:path";

const DEFAULT_BRANCH = "stable";

// Not 0: a script that does nothing must not skip the tests. .circleci/config.yml looks for it.
export const SKIP_EXIT_CODE = 10;

// What the suite doesn't read. Only list a path here after checking that neither the frontend
// build, nor the specs in ui/, nor the coverage and axe checks use it: a path that is on no list
// runs the tests.
const NOT_READ = [
  /^(docs|infra|scripts|secrets|\.github|\.husky|\.vscode)\//,
  /^apps\/(core|discounts|events|mailer|network|statutory|summeruniversity)\//,
  /^libs\/backend-test-utils\//,
  /^(README\.md|CONTRIBUTING\.md|LICENSE\.txt|Makefile|compose\.yaml|helper\.sh|start\.sh)$/,
  /^(\.dockerignore|\.env\.example|\.gitmodules)$/,
];

// What runs the tests all the same, inside the directories above.
const READ = [
  // The permissions of the mocked users (support/core.ts).
  /^apps\/core\/scripts\//,
  // The real-stack suite and the mocked one share support/, whose fake mailer checks mails
  // against the contract.
  /^apps\/mailer\/contract\//,
  // Part of the install.
  /^(apps|libs)\/[^/]+\/(package\.json|\.npmrc)$/,
];

const matches = (patterns: RegExp[], file: string): boolean =>
  patterns.some((pattern) => pattern.test(file));

// Whether a change to this file (its path from the repository root) can affect the suite.
export const canAffectMockedTests = (file: string): boolean =>
  !matches(NOT_READ, file) || matches(READ, file);

export interface Decision {
  skip: boolean;
  reason: string;
}

export const decide = (root: string, branch: string | undefined): Decision => {
  if (branch === DEFAULT_BRANCH) {
    return { skip: false, reason: `${DEFAULT_BRANCH} always runs them` };
  }

  const git = (...args: string[]): string =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 64 * 1024 * 1024,
    });

  let changed: string[];
  try {
    const bases = git("merge-base", "--all", "HEAD", `origin/${DEFAULT_BRANCH}`).trim().split("\n");
    if (bases.length !== 1) {
      return { skip: false, reason: `the branch has ${bases.length} merge bases` };
    }
    // Without --no-renames a file that moved is only listed under its new path.
    changed = git("diff", "--name-only", "--no-renames", "-z", bases[0], "HEAD")
      .split("\0")
      .filter(Boolean);
  } catch (error) {
    return {
      skip: false,
      reason: `the branch can't be compared with ${DEFAULT_BRANCH}: ${(error as Error).message.trim()}`,
    };
  }

  if (changed.length === 0) {
    return { skip: false, reason: `nothing differs from ${DEFAULT_BRANCH}` };
  }
  const relevant = changed.filter((file) => canAffectMockedTests(file));
  return relevant.length === 0
    ? { skip: true, reason: `none of the ${changed.length} changed file(s) can affect them` }
    : {
        skip: false,
        reason: `${relevant.length} changed file(s) can affect them, such as ${relevant[0]}`,
      };
};

if (import.meta.main) {
  const { skip, reason } = decide(
    path.resolve(import.meta.dirname, "../../.."),
    process.env.CIRCLE_BRANCH,
  );
  console.log(`${skip ? "Skip" : "Run"} the mocked frontend tests: ${reason}.`);
  process.exitCode = skip ? SKIP_EXIT_CODE : 0;
}
