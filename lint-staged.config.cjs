const path = require("node:path");

const E2E = "tests/e2e";
const FRONTEND = "apps/frontend";

// One command per 40 files, so that the command line does not get too long.
const run = (command, files, size = 40) => {
  const commands = [];
  for (let i = 0; i < files.length; i += size) {
    const group = files.slice(i, i + size).map((file) => JSON.stringify(file));
    commands.push(`${command} ${group.join(" ")}`);
  }
  return commands;
};

// Every staged file goes to oxfmt, which skips what it does not support or what .oxfmtrc.json
// ignores. The linters only report: some of their fixes change what the code does. The commands
// run one after the other, so that a linter reads what oxfmt wrote.
const commandsFor = (staged) => {
  const files = staged.map((file) => path.relative(__dirname, file).replaceAll("\\", "/"));
  const code = files.filter((file) => /\.[cm]?[jt]s$/.test(file));
  const inside = (folder) => (file) => file.startsWith(`${folder}/`);

  const e2e = code.filter(inside(E2E)).map((file) => path.posix.relative(E2E, file));
  const frontend = files
    .filter((file) => inside(FRONTEND)(file) && /\.(js|vue)$/.test(file))
    .map((file) => path.posix.relative(FRONTEND, file));
  const backend = code.filter((file) => !inside(E2E)(file) && !inside(FRONTEND)(file));

  // The colon makes markdownlint read a name with ( or { as a file, not as a pattern.
  const markdown = files.filter((file) => file.endsWith(".md")).map((file) => `:${file}`);

  return [
    ...run("oxfmt --no-error-on-unmatched-pattern", files),
    ...run("oxlint --no-error-on-unmatched-pattern", backend),
    ...run(`pnpm --dir ${E2E} exec oxlint --type-aware --no-error-on-unmatched-pattern`, e2e),
    ...run("markdownlint-cli2 --no-globs", markdown),
    ...run(`pnpm --dir ${FRONTEND} exec eslint --ext .js,.vue`, frontend),
  ];
};

module.exports = commandsFor;
