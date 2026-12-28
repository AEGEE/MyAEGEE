// Checks the lint rules that guard the tests (the suite's own `e2e/e2e-*` rules in lint/rules/,
// and the `e2e/no-restricted-syntax` lists of .oxlintrc.json) against the files in lint/fixtures/.
//
// Each fixture is linted with the real configuration, as the file its first line names
// (`// lint-as: ui/events/example.spec.ts`). A line the rules must report has
// `// expect-lint: <rule>[, <rule>]` above it; every other line must stay clean. So a rule
// that stops firing, a rule that is switched off for a folder, and a rule that starts to refuse
// what the suite does on purpose all fail here. See lint/fixtures/README.md.
//
// Usage: node --test lint/rules.test.js   (part of `pnpm run lint`)
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, describe, it } = require("node:test");

const ts = require("typescript");

const e2e = path.resolve(__dirname, "..");
const root = path.resolve(e2e, "../..");
const fixturesDir = path.join(__dirname, "fixtures");
const oxlint = path.join(path.dirname(require.resolve("oxlint/package.json")), "bin/oxlint");

// The rules that guard the tests. What other rules say about a fixture (unused variables,
// style) is not what the fixtures are about.
const GUARDS = /^(e2e\/|eslint-comments\/require-description$|typescript\/no-floating-promises$)/;
const TYPED = "typescript/no-floating-promises";
const REASON = "eslint-comments/require-description";

const ownRules = fs
  .readdirSync(path.join(__dirname, "rules"))
  .filter((file) => file.endsWith(".js"))
  .map((file) => `e2e/${file.slice(0, -3)}`)
  .sort();
const fixtures = fs
  .readdirSync(fixturesDir)
  .filter((file) => file.endsWith(".ts"))
  .sort();

const byName = (a, b) => a.localeCompare(b);

// Line -> the rules expected to report it, from the `expect-lint` comments. The rule on the
// reason reports the comment itself and Oxlint counts from the line above it, where the
// `expect-lint` comment is.
const expectedIn = (source) => {
  const expected = {};
  for (const [index, line] of source.split("\n").entries()) {
    const marker = /^\s*\/\/ expect-lint: (.+)$/.exec(line);
    for (const rule of marker ? marker[1].split(",").map((name) => name.trim()) : []) {
      const at = rule === REASON ? index + 1 : index + 2;
      expected[at] = [...(expected[at] ?? []), rule].sort(byName);
    }
  }
  return expected;
};

// Lints a file with the command of the `lint` script and returns what the guards report in it.
const lint = (file, cwd, types) => {
  const { error, stdout } = spawnSync(
    process.execPath,
    [oxlint, ...(types ? ["--type-aware"] : []), "--format", "json", file],
    // Oxlint exits 1 when it reports something, which is what this is about.
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  assert.equal(error, undefined, "oxlint starts");
  assert.ok(stdout.startsWith("{"), `oxlint reports JSON, not: ${stdout.slice(0, 500)}`);

  const { diagnostics } = JSON.parse(stdout);
  const reports = diagnostics.map(({ code, labels, message }) => ({
    // `e2e(e2e-valid-expect)`; a file that can't be parsed gives a report without a code.
    rule: code?.replace(/^(.+)\((.+)\)$/, "$1/$2"),
    line: labels[0]?.span.line,
    message,
  }));
  assert.deepEqual(
    reports.filter(({ rule }) => !rule),
    [],
    "the file can be parsed",
  );

  const reported = {};
  for (const { rule, line } of reports) {
    if (GUARDS.test(rule)) {
      reported[line] = [...(reported[line] ?? []), rule].sort(byName);
    }
  }
  return reported;
};

// The fixtures are linted outside of the suite, so that a Playwright run that starts meanwhile
// doesn't pick them up: in a folder that looks like tests/e2e to Oxlint and TypeScript.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-lint-"));
const standIn = path.join(scratch, "tests/e2e");
fs.mkdirSync(standIn, { recursive: true });
fs.symlinkSync(path.join(root, "node_modules"), path.join(scratch, "node_modules"));
for (const name of ["node_modules", "lint", "support", ".oxlintrc.json", "tsconfig.json"]) {
  fs.symlinkSync(path.join(e2e, name), path.join(standIn, name));
}
after(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
});

// The rules of .oxlintrc.json for a file, the way Oxlint puts them together: those of the
// file, then of every override that matches, the last one wins.
const rulesFor = (file) => {
  const name = path.join(e2e, ".oxlintrc.json");
  const { config, error } = ts.parseConfigFileTextToJson(name, fs.readFileSync(name, "utf8"));
  assert.equal(error, undefined, ".oxlintrc.json can be read");
  const matching = config.overrides.filter(({ files }) =>
    files.some((pattern) => path.matchesGlob(file, pattern)),
  );
  const rules = Object.assign({}, config.rules, ...matching.map((override) => override.rules));
  return Object.fromEntries(Object.entries(rules).filter(([rule]) => GUARDS.test(rule)));
};

describe("the lint rules that guard the tests", () => {
  const reported = new Set();

  for (const file of fixtures) {
    it(`${file}: reports the marked lines and no others`, () => {
      const source = fs.readFileSync(path.join(fixturesDir, file), "utf8");
      const lintAs = /^\/\/ lint-as: (\S+)\n/.exec(source);
      assert.ok(lintAs, `${file} starts with \`// lint-as: <path under e2e/>\``);

      const target = path.join(standIn, lintAs[1]);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, source);
      // The one rule that needs types also needs what the fixture imports.
      const withTypes = /^\/\/ lint-with-types$/m.test(source);
      if (withTypes) {
        fs.symlinkSync(path.join(e2e, "ui/support"), path.join(standIn, "ui/support"));
      }

      const actual = lint(lintAs[1], standIn, withTypes);
      fs.rmSync(path.join(standIn, lintAs[1].split("/")[0]), { recursive: true });
      for (const rule of Object.values(actual).flat()) {
        reported.add(rule);
      }
      const expected = expectedIn(source);
      assert.ok(Object.keys(expected).length > 0, "the fixture marks at least one line");
      assert.deepEqual(actual, expected);
    });
  }

  // The fixtures above are linted in a folder of their own. A file with the same mistakes in the
  // suite itself has to be reported too.
  it("a promise nobody waits for is also reported in a file of the suite", () => {
    // Not named .spec.ts: a Playwright run that starts meanwhile must not pick it up.
    const probe = path.join(e2e, `ui/harness/lint-probe-${process.pid}.ts`);
    const source = fs.readFileSync(path.join(fixturesDir, "no-floating-promises.ts"), "utf8");
    const linesOf = (rules) => Object.keys(rules).filter((line) => rules[line].includes(TYPED));
    fs.writeFileSync(probe, source);
    let actual;
    try {
      actual = lint(path.relative(e2e, probe), e2e, true);
    } finally {
      fs.rmSync(probe, { force: true });
    }
    const expected = linesOf(expectedIn(source));
    assert.ok(expected.length > 0, "the fixture marks a line for the rule");
    assert.deepEqual(linesOf(actual), expected);
  });

  it("every rule of lint/rules/ is proven by a fixture", () => {
    assert.ok(ownRules.length > 0);
    assert.deepEqual(
      [...ownRules, TYPED].filter((rule) => !reported.has(rule)),
      [],
    );
  });

  it("every rule of lint/rules/ is on for the specs of the mocked-API suite", () => {
    const rules = rulesFor("ui/events/example.spec.ts");
    const off = [...ownRules, TYPED].filter((rule) => [rules[rule]].flat()[0] !== "error");
    assert.deepEqual(off, []);
  });

  it("a spec in any folder of ui/ gets the same rules, apart from the generated tests' own", () => {
    const behavioural = rulesFor("ui/events/example.spec.ts");
    for (const file of [
      "ui/shell/example.spec.ts",
      "ui/harness/example.spec.ts",
      "ui/core/deeper/example.spec.ts",
    ]) {
      assert.deepEqual(rulesFor(file), behavioural, file);
    }
    // The generated tests differ in two things only: the tag they carry, and the strict mode.
    for (const file of ["ui/smoke/routes.spec.ts", "ui/a11y/pages.spec.ts"]) {
      const generated = rulesFor(file);
      const different = Object.keys(behavioural)
        .filter((rule) => JSON.stringify(generated[rule]) !== JSON.stringify(behavioural[rule]))
        .sort();
      assert.deepEqual(different, ["e2e/e2e-no-weakened-checks", "e2e/no-restricted-syntax"], file);
      assert.deepEqual(
        generated["e2e/e2e-no-weakened-checks"],
        ["error", { allowStrictApiOff: true }],
        file,
      );
    }
  });
});
