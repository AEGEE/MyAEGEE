const lodash = require('lodash');

const config = {
    default: {
        port: 8084,
        postgres: {
            host: process.env.DB_HOST || 'postgres-statutory',
            port: parseInt(process.env.DB_PORT, 10) || 5432,
            username: process.env.DB_USERNAME || 'postgres',
            password: process.env.PG_PASSWORD || '5ecr3t',
            database: process.env.DB_DATABASE || 'statutory',
            // Milliseconds a request waits for a lock (Postgres lock_timeout) before it
            // answers 503. Each waiting request holds a database connection.
            lock_timeout: 5000,
        },
        core: {
            url: 'http://core',
            port: 8084,
            // Milliseconds to wait for an answer of core.
            timeout: 10000,
            user: {
                login: process.env.CORE_LOGIN || 'admin@example.com',
                password: process.env.CORE_PASSWORD || '5ecr3t5ecr3t',
            },
        },
        mailer: {
            url: 'http://mailer',
            port: 4000,
            // Milliseconds to wait for the mailer's answer.
            timeout: 10000,
        },
        application_notification: ['juridical@aegee.eu'],
        memberslist_notification: ['treasurer@aegee.eu'],
        // The monthly currency conversion rates of the European Commission, which
        // memberslist fees are converted to euro with.
        conversion_rate_api: {
            host: process.env.CONVERSION_RATE_API_HOST || 'https://ec.europa.eu',
            // Milliseconds to wait for the rates.
            timeout: 10000,
        },
        logger: {
            silent: false,
            level: process.env.LOGLEVEL || 'info',
        },
        host: process.env.HOST || 'localhost',
        bugsnagKey: process.env.BUGSNAG_KEY || '',
        images_dir: '/usr/app/media',
    },
    development: {},
    // End-to-end tests: services run as plain Node processes on localhost (see e2e/README.md).
    e2e: {
        port: Number(process.env.E2E_PORT) || 18087,
        postgres: {
            host: process.env.DB_HOST || 'localhost',
            username: process.env.DB_USERNAME || 'postgres',
            database: process.env.E2E_DB_NAME || 'statutory-e2e',
        },
        core: {
            url: 'http://localhost',
            port: Number(process.env.E2E_CORE_PORT) || 18084,
        },
        mailer: {
            url: 'http://localhost',
            port: Number(process.env.E2E_MAILER_PORT) || 18090,
        },
        logger: {
            level: process.env.LOGLEVEL || 'warn',
        },
        bugsnagKey: '00000000000000000000000000000000', // valid format; reporting is disabled in e2e
        images_dir: `${process.env.E2E_MEDIA_ROOT || '/tmp/myaegee-e2e'}/statutory-media`,
    },
    test: {
        port: parseInt(process.env.TEST_PORT, 10) || 8085,
        postgres: {
            host: 'localhost',
            database: 'statutory-testing',
            lock_timeout: 1000,
        },
        logger: {
            silent:
                typeof process.env.ENABLE_LOGGING !== 'undefined'
                    ? !process.env.ENABLE_LOGGING
                    : true,
        },
        bugsnagKey: 'CHANGEME',
        images_dir: './tmp_upload',
    },
};

// Assuming by default that we run in 'development' environment, if no
// NODE_ENV is specified.
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
const env = process.env.NODE_ENV;

// The config.json file can contain a 'default' field and some environment
// fields. (e.g. 'development'). The 'default' field is loaded first, if exists,
// and then its fields are overwritten by the environment field, if exists.
// If both 'default' and environment fields are missing, than there's no config
// and we throw an error.
if (!config[env] && !config.default) {
    throw new Error(`Both 'default' and '${process.env.NODE_ENV}' are not set in config/index.js; \
cannot run without config.`);
}

// If we have the default config, set it first.
let appConfig = config.default || {};

// If we have the environment config, overwrite the config's fields with its fields
if (config[env]) {
    appConfig = lodash.merge(appConfig, config[env]);
}

module.exports = appConfig;
