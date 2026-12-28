// The suite's own rules as an Oxlint plugin (`jsPlugins` in tests/e2e/.oxlintrc.json, where their
// names get the prefix `e2e/`): every file of rules/, and ESLint's `no-restricted-syntax`, which
// Oxlint does not have.
const fs = require("node:fs");
const path = require("node:path");
const { builtinRules } = require("eslint/use-at-your-own-risk");

const rulesDir = path.join(__dirname, "rules");

const rules = Object.fromEntries(
  fs
    .readdirSync(rulesDir)
    .filter((file) => file.endsWith(".js"))
    // eslint-disable-next-line node/global-require, import/no-dynamic-require -- the files of this folder
    .map((file) => [path.basename(file, ".js"), require(path.join(rulesDir, file))]),
);
rules["no-restricted-syntax"] = builtinRules.get("no-restricted-syntax");

module.exports = { meta: { name: "e2e" }, rules };
