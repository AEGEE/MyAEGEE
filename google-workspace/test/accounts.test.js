// Talks to the REAL Google Admin API, inside config.orgUnitPath.
// Google propagates changes slowly, so run one case at a time:
//   npx mocha test/accounts.test.js --grep "Should add an account"
//   npx mocha test/accounts.test.js --grep "Should get an account"
//   ...
//   npx mocha test/accounts.test.js --grep "Should delete an account"   (cleanup)
const chai = require('chai');

chai.should();
const config = require('../lib/config/configFile');
const { runGsuiteOperation, gsuiteOperations } = require('../lib/google-workspace');
const { createUserPayload } = require('../lib/util/userPayload');

describe('Accounts (Google operations)', () => {
    const data = createUserPayload({
        userPK: 'test-operations',
        givenName: 'Test',
        familyName: 'Operations',
        recoveryEmail: 'recovery@example.com',
        antenna: 'AEGEE-Timbuktu',
    });
    const userKey = data.primaryEmail;

    describe('CRUD Accounts', function crud() {
        // Google API calls are slow (mocha's default timeout is 2s)
        this.timeout(15000);

        it('Should add an account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.addAccount, structuredClone(data));
            res.code.should.equal(200);
            res.data.primaryEmail.should.equal(userKey);
            res.data.suspended.should.equal(true);
            res.data.orgUnitPath.should.equal(config.orgUnitPath);
        });

        it('Should get an account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.getAccount, { userKey });
            res.code.should.equal(200);
            res.data.primaryEmail.should.equal(userKey);
            res.data.externalIds.should.deep.include({ type: 'organization', value: 'test-operations' });
        });

        it('Should suspend an account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.suspendAccount, { userKey });
            res.code.should.equal(200);
            res.data.suspended.should.equal(true);
        });

        it('Should activate an account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.activateAccount, { userKey });
            res.code.should.equal(200);
            res.data.suspended.should.equal(false);
        });

        it('Should fail with 404 for an unknown account', async () => {
            try {
                await runGsuiteOperation(gsuiteOperations.getAccount, { userKey: `does.not.exist@${config.domain}` });
                throw new Error('expected a 404');
            } catch (err) {
                err.code.should.equal(404);
            }
        });

        it('Should delete an account', async () => {
            const res = await runGsuiteOperation(gsuiteOperations.deleteAccount, { userKey });
            res.code.should.equal(204);
        });
    });
});
