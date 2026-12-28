const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const app = process.argv[2];
if (!app) {
    console.error('Usage: node scripts/audit-app.cjs <package>');
    process.exit(2);
}

const manifest = path.join(__dirname, '..', 'apps', app, 'package.json');
if (!fs.existsSync(manifest) || JSON.parse(fs.readFileSync(manifest, 'utf8')).name !== app) {
    console.error(`Unknown workspace package: ${app}`);
    process.exit(2);
}

const result = spawnSync('pnpm', ['audit', '--prod', '--json'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
});

if (result.error) {
    console.error(result.error.message);
    process.exit(1);
}

let report;
try {
    report = JSON.parse(result.stdout);
} catch {
    process.stderr.write(result.stderr || '');
    process.stdout.write(result.stdout || '');
    console.error('pnpm audit did not return JSON');
    process.exit(1);
}

// When the registry fails, pnpm prints an object with only an `error`. Without this
// check that would look like a clean audit.
if (report.error || typeof report.advisories !== 'object' || report.advisories === null) {
    const reason = report.error
        ? report.error.message || report.error.code
        : 'no advisories in its answer';
    console.error(`pnpm audit failed: ${reason}`);
    process.exit(1);
}

const matches = [];
for (const advisory of Object.values(report.advisories)) {
    const paths = [];
    for (const finding of advisory.findings || []) {
        for (const depPath of finding.paths || []) {
            if (
                depPath === app ||
                depPath.startsWith(`${app}>`) ||
                depPath === `apps__${app}` ||
                depPath.startsWith(`apps__${app}>`)
            ) {
                paths.push(depPath);
            }
        }
    }
    if (paths.length > 0) {
        matches.push({ advisory, paths });
    }
}

if (matches.length === 0) {
    console.log(`No production advisories for ${app}.`);
    process.exit(0);
}

for (const { advisory, paths } of matches) {
    console.log(`${advisory.severity}: ${advisory.title}`);
    console.log(`  ${advisory.module_name} ${advisory.vulnerable_versions}`);
    console.log(`  ${advisory.url}`);
    for (const depPath of paths) {
        console.log(`  ${depPath}`);
    }
}

console.log(
    `${matches.length} production ${matches.length === 1 ? 'advisory' : 'advisories'} for ${app}.`,
);
process.exit(1);
