#!/usr/bin/env node
// Usage: node libs/backend-test-utils/check-coverage-lowered.js [--base <ref>] <service>...
//
// Fails when this branch lowers a coverage threshold of <service> compared with its merge base
// with <ref> (default origin/stable), unless a commit on the branch carries the trailer
//
//   Coverage-lowered: <service>: <reason>
//
// The trailer is part of the pull request's commits, so the reviewer sees and approves it,
// and it applies to that branch only. Raising the numbers needs nothing.
//
// The thresholds are the first of these the service has at the merge base:
//   package.json    jest.coverageThreshold.global (the Node services)
//   coveralls.json  coverage_options.minimum_coverage, as `lines` (the mailer, ExCoveralls)

const { execFileSync } = require('node:child_process');
const path = require('node:path');

function gitRunner(cwd) {
    return (...args) =>
        execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function thresholdsOf(manifestText) {
    const manifest = JSON.parse(manifestText);
    return (
        (manifest.jest &&
            manifest.jest.coverageThreshold &&
            manifest.jest.coverageThreshold.global) ||
        undefined
    );
}

function coverallsMinimum(text) {
    const options = JSON.parse(text).coverage_options || {};
    return typeof options.minimum_coverage === 'number'
        ? { lines: options.minimum_coverage }
        : undefined;
}

const RATCHETS = [
    { file: 'package.json', read: thresholdsOf },
    { file: 'coveralls.json', read: coverallsMinimum },
];

function findLowered(before, after) {
    if (!before) {
        return [];
    }
    return Object.keys(before)
        .filter(
            (m) =>
                typeof before[m] === 'number' &&
                !(typeof (after || {})[m] === 'number' && after[m] >= before[m]),
        )
        .map((m) => ({ metric: m, from: before[m], to: after ? after[m] : undefined }));
}

function overrideReason(commitMessages, service) {
    const pattern = /^Coverage-lowered:[ \t]*([\w./-]+):[ \t]*(.*\S)[ \t]*$/gim;
    const names = new Set([
        service,
        service.startsWith('apps/') ? service.slice('apps/'.length) : service,
    ]);
    for (const match of commitMessages.matchAll(pattern)) {
        if (names.has(match[1])) {
            return match[2];
        }
    }
    return;
}

// Returns { lines, failed }.
function checkCoverageLowered({
    repoRoot,
    service,
    base = 'origin/stable',
    git = gitRunner(repoRoot),
}) {
    let mergeBase;
    try {
        mergeBase = git('merge-base', 'HEAD', base).trim();
    } catch (error) {
        throw new Error(
            `No merge base with ${base} (fetch it first: git fetch origin stable): ${error.message.split('\n')[0]}`,
            { cause: error },
        );
    }
    let manifest;
    let before;
    let ratchet;
    for (const candidate of RATCHETS) {
        try {
            before = candidate.read(git('show', `${mergeBase}:${service}/${candidate.file}`));
        } catch {
            // oxlint-disable-line no-unused-vars
            before = undefined; // not this kind of service, or a new one
        }
        // A folder move keeps the ratchet: the merge base still has the old path.
        if (!before && service.startsWith('apps/')) {
            const previous = service.slice('apps/'.length);
            try {
                before = candidate.read(git('show', `${mergeBase}:${previous}/${candidate.file}`));
            } catch {
                // oxlint-disable-line no-unused-vars
                before = undefined;
            }
        }
        if (before) {
            ratchet = candidate;
            manifest = `${service}/${candidate.file}`;
            break;
        }
    }
    if (!before) {
        return {
            failed: false,
            lines: [`${service}: no coverage ratchet at the merge base, nothing to compare`],
        };
    }

    let after;
    try {
        after = ratchet.read(git('show', `HEAD:${manifest}`));
    } catch {
        // oxlint-disable-line no-unused-vars
        after = undefined; // the file is gone
    }
    const lowered = findLowered(before, after);
    if (lowered.length === 0) {
        return { failed: false, lines: [`${service}: the coverage ratchet was not lowered`] };
    }

    const list = lowered
        .map((l) => `${l.metric} ${l.from} -> ${l.to === undefined ? 'removed' : l.to}`)
        .join(', ');
    const reason = overrideReason(git('log', '--format=%B', `${mergeBase}..HEAD`), service);
    if (reason) {
        return {
            failed: false,
            lines: [
                `${service}: coverage ratchet lowered (${list}), approved by a commit trailer: ${reason}`,
            ],
        };
    }
    return {
        failed: true,
        lines: [
            `${service}: this branch lowers the coverage ratchet in ${manifest}: ${list}.`,
            "Raise the coverage back, or, with the maintainer's approval, add this trailer to a commit message on the branch:",
            `  Coverage-lowered: ${service.startsWith('apps/') ? service.slice('apps/'.length) : service}: <why>`,
        ],
    };
}

function parseArgs(argv) {
    const services = [];
    let base;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--base') {
            base = argv[++i];
        } else {
            services.push(argv[i]);
        }
    }
    if (services.length === 0) {
        throw new Error('Usage: check-coverage-lowered.js [--base <ref>] <service>...');
    }
    return { services, base };
}

if (require.main === module) {
    try {
        const { services, base } = parseArgs(process.argv.slice(2));
        const repoRoot = path.join(__dirname, '..', '..');
        let failed = false;
        for (const service of services) {
            // The service directory relative to the repository root, as git show needs it.
            const serviceDir = path
                .relative(repoRoot, path.resolve(service))
                .split(path.sep)
                .join('/');
            const result = checkCoverageLowered({ repoRoot, service: serviceDir, base });
            console.log(result.lines.join('\n'));
            failed ||= result.failed;
        }
        process.exit(failed ? 1 : 0);
    } catch (error) {
        console.error(error.message);
        process.exit(1);
    }
}

module.exports = { checkCoverageLowered, findLowered, overrideReason, parseArgs };
