const path = require('path');

const quote = (files) => files.map((file) => JSON.stringify(file)).join(' ');

const chunk = (files, size = 40) => {
    const groups = [];
    for (let i = 0; i < files.length; i += size) {
        groups.push(files.slice(i, i + size));
    }
    return groups;
};

const ox = (files) =>
    chunk(files).flatMap((group) => [`oxlint --fix ${quote(group)}`, `oxfmt ${quote(group)}`]);

module.exports = {
    'apps/{core,discounts,events,network,statutory,summeruniversity}/**/*.{js,cjs}': ox,
    'libs/backend-test-utils/**/*.js': ox,
    'scripts/**/*.cjs': ox,
    'apps/mailer/contract/**/*.{js,cjs}': ox,
    'lint-staged.config.cjs': ox,
    'apps/frontend/**/*.{js,vue}': (files) =>
        chunk(files).map(
            (group) => `pnpm --dir apps/frontend exec eslint --ext .js,.vue ${quote(group)}`,
        ),
    'tests/e2e/**/*.{js,ts}': (files) => {
        const e2eRoot = path.join(process.cwd(), 'tests', 'e2e');
        const rel = files.map((file) => path.relative(e2eRoot, file));
        return chunk(rel).map(
            (group) =>
                `pnpm --dir tests/e2e exec eslint --rulesdir lint/rules --ext .ts,.js ${quote(group)}`,
        );
    },
};
