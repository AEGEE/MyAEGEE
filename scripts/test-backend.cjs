const { spawnSync } = require('node:child_process');

const services = ['core', 'discounts', 'events', 'network', 'statutory', 'summeruniversity'];
const selected = process.argv.slice(2);
const requested = selected.length > 0 ? selected : services;
const invalid = requested.filter((name) => !services.includes(name));
if (invalid.length > 0) {
    process.stderr.write(`Unknown backend service(s): ${invalid.join(', ')}\n`);
    process.exit(1);
}
const pnpm = process.env.npm_execpath;
if (!pnpm || !/^pnpm\//.test(process.env.npm_config_user_agent || '')) {
    process.stderr.write('Run this command through pnpm: pnpm run test:backend\n');
    process.exit(1);
}
for (const service of requested) {
    process.stdout.write(`\nRunning ${service} tests\n`);
    const args = ['--filter', service, 'run', 'test:ci'];
    const jsEntry = /\.[cm]?js$/i.test(pnpm);
    const cmdEntry = /\.(cmd|bat)$/i.test(pnpm);
    const result = cmdEntry
        ? spawnSync(process.env.ComSpec, ['/d', '/s', '/c', `"${pnpm}" ${args.join(' ')}`], {
              stdio: 'inherit',
          })
        : spawnSync(jsEntry ? process.execPath : pnpm, jsEntry ? [pnpm, ...args] : args, {
              stdio: 'inherit',
          });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        process.exit(result.status || 1);
    }
}
