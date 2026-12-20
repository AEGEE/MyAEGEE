// HTTP tests through the Express server, against the REAL Google Admin API.
// Run one case at a time (Google propagates changes slowly):
//   npx mocha test/server/accounts-server.test.js --grep "Should add an account"
//   npx mocha test/server/accounts-server.test.js --grep "Should read the suspended state"
//   ...
//   npx mocha test/server/accounts-server.test.js --grep "Should clean up"
const chai = require('chai');

chai.should();
const config = require('../../lib/config/configFile');
const { request } = require('./test-helper');
const { startServer, stopServer } = require('../../lib/server');
const { runGsuiteOperation, gsuiteOperations } = require('../../lib/google-workspace');

describe('Accounts (HTTP, real Google)', () => {
    // The body core sends to POST /account
    const user = {
        userPK: 'test-router',
        givenName: 'Router',
        familyName: 'Test',
        recoveryEmail: 'recovery@example.com',
        antenna: 'AEGEE-Timbuktu',
    };
    const primaryEmail = `router.test@${config.domain}`;

    before(async () => startServer());
    after(async () => stopServer());

    describe('/account', function accounts() {
        this.timeout(20000);

        it('Should add an account', async () => {
            const res = await request({ uri: '/account', method: 'POST', body: user });
            // Expect a [google-workspace] 404 : it fails to find a user with same name
            // Check lib/wrapper.js:74

            res.statusCode.should.equal(201);
            res.body.success.should.equal(true);
            res.body.data.primaryEmail.should.equal(primaryEmail);
            res.body.data.suspended.should.equal(true);
        });

        it('Should return the existing account when the same user asks again', async () => {
            const res = await request({ uri: '/account', method: 'POST', body: user });

            res.statusCode.should.equal(200);
            res.body.data.primaryEmail.should.equal(primaryEmail);
        });

        it('Should refuse the address if it belongs to another user', async () => {
            const res = await request({ uri: '/account', method: 'POST', body: { ...user, userPK: 'someone-else' } });

            res.statusCode.should.equal(409);
            res.body.success.should.equal(false);
        });

        it('Should read the suspended state of an account', async () => {
            const res = await request({ uri: `/account/${primaryEmail}`, method: 'GET' });

            res.statusCode.should.equal(200);
            res.body.data.should.deep.equal({ primaryEmail, suspended: true });
        });

        it('Should answer 404 when reading an unknown account', async () => {
            const res = await request({ uri: `/account/does.not.exist@${config.domain}`, method: 'GET' });

            res.statusCode.should.equal(404);
        });

        it('Should activate an account', async () => {
            const res = await request({ uri: `/account/${primaryEmail}/activate`, method: 'PUT' });

            res.statusCode.should.equal(200);
            res.body.data.suspended.should.equal(false);
        });

        it('Should suspend an account', async () => {
            const res = await request({ uri: `/account/${primaryEmail}/suspend`, method: 'PUT' });

            res.statusCode.should.equal(200);
            res.body.data.suspended.should.equal(true);
        });

        it('Should answer 404 when suspending an unknown account', async () => {
            const res = await request({ uri: `/account/does.not.exist@${config.domain}/suspend`, method: 'PUT' });

            res.statusCode.should.equal(404);
        });

        it('Should clean up the test account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.deleteAccount, { userKey: primaryEmail });
            res.code.should.equal(204);
        });
    });
});
