const Bugsnag = require('@bugsnag/js');

const config = require('../config');
const logger = require('./logger');
const packageInfo = require('../package.json');

const bugsnagClient = Bugsnag.start({
    apiKey: config.bugsnag_key,
    logger,
    appVersion: packageInfo.version,
    hostname: config.host,
    releaseStage: process.env.NODE_ENV,
    // Never report errors from test runs.
    ...(['e2e', 'test'].includes(process.env.NODE_ENV) && { enabledReleaseStages: [] }),
});

module.exports = bugsnagClient;
