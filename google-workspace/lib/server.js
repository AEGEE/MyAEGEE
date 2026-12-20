/**
 * Google-Workspace Microservice
 * Express app and routes. Only reachable inside the docker network: other
 * services (core) call it, the frontend never does, because it has no auth.
 */

const express = require('express');
const wrapper = require('./wrapper');
const config = require('./config/configFile');

const GsuiteRouter = express.Router();

GsuiteRouter.get('/healthcheck', wrapper.healthcheck);

// Creates a suspended account
GsuiteRouter.post('/account', wrapper.createAccount);

// userKey is the account's primary email (or Google's numeric user id)
GsuiteRouter.get('/account/:userKey', wrapper.getAccount);
GsuiteRouter.put('/account/:userKey/suspend', wrapper.suspendAccount);
GsuiteRouter.put('/account/:userKey/activate', wrapper.activateAccount);

const server = express();
server.use(express.json());
server.use('/', GsuiteRouter);

let app;

async function startServer() {
    return new Promise((res, rej) => {
        const localApp = server.listen(config.port, () => {
            app = localApp;
            console.log(`Up and running on port ${config.port}`);
            console.log(`Org unit: ${config.orgUnitPath} (restricted to it: ${config.restrictToOrgUnit})`);
            // Production must set GOOGLE_WORKSPACE_ORG_UNIT and
            // GOOGLE_WORKSPACE_RESTRICT_TO_ORG_UNIT=false in its .env
            if (process.env.NODE_ENV === 'production' && config.orgUnitPath === '/gsuiteWrapperTest') {
                console.warn('WARNING: production is still using the test org unit /gsuiteWrapperTest. '
                    + 'Set GOOGLE_WORKSPACE_ORG_UNIT and GOOGLE_WORKSPACE_RESTRICT_TO_ORG_UNIT in .env.');
            }
            if (process.env.NODE_ENV === 'production' && config.restrictToOrgUnit) {
                console.warn(`WARNING: production refuses to suspend/activate accounts outside ${config.orgUnitPath}. `
                    + 'Set GOOGLE_WORKSPACE_RESTRICT_TO_ORG_UNIT=false in .env.');
            }
            res();
        });

        localApp.on('error', (err) => rej(new Error('Error starting server: ' + err.stack)));
    });
}

async function stopServer() {
    if (app) {
        await new Promise((res) => app.close(res));
        app = null;
    }
}

module.exports = {
    server,
    stopServer,
    startServer,
};
