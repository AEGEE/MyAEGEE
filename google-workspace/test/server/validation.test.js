// HTTP tests for requests that are rejected before any call to Google.
// npx mocha test/server/validation.test.js
const chai = require('chai');

chai.should();
const { request } = require('./test-helper');
const { startServer, stopServer } = require('../../lib/server');

describe('Server validation (no Google calls)', () => {
    before(async () => startServer());
    after(async () => stopServer());

    const valid = {
        userPK: 1,
        givenName: 'Valid',
        familyName: 'User',
        recoveryEmail: 'valid.user@example.com',
        antenna: 'AEGEE-Timbuktu',
    };

    it('GET /healthcheck answers 200', async () => {
        const res = await request({ uri: '/healthcheck', method: 'GET' });
        res.statusCode.should.equal(200);
        res.body.success.should.equal(true);
    });

    ['userPK', 'givenName', 'familyName', 'recoveryEmail', 'antenna'].forEach((field) => {
        it(`POST /account answers 400 when ${field} is missing`, async () => {
            const body = { ...valid };
            delete body[field];

            const res = await request({ uri: '/account', method: 'POST', body });
            res.statusCode.should.equal(400);
            res.body.success.should.equal(false);
            res.body.message.should.contain(field);
        });

        it(`POST /account answers 400 when ${field} is blank`, async () => {
            const res = await request({ uri: '/account', method: 'POST', body: { ...valid, [field]: '   ' } });
            res.statusCode.should.equal(400);
        });
    });

    it('POST /account answers 400 without a body', async () => {
        const res = await request({ uri: '/account', method: 'POST' });
        res.statusCode.should.equal(400);
    });

    it('POST /account answers 400 for an invalid recoveryEmail', async () => {
        const res = await request({ uri: '/account', method: 'POST', body: { ...valid, recoveryEmail: 'not-an-email' } });
        res.statusCode.should.equal(400);
        res.body.message.should.contain('recoveryEmail');
    });

    it('POST /account answers 422 when no address can be built from the name', async () => {
        const res = await request({ uri: '/account', method: 'POST', body: { ...valid, givenName: 'Олена' } });
        res.statusCode.should.equal(422);
    });

    it('POST /account answers 422 when primaryEmail is outside the domain', async () => {
        const res = await request({ uri: '/account', method: 'POST', body: { ...valid, primaryEmail: 'someone@gmail.com' } });
        res.statusCode.should.equal(422);
    });
});
