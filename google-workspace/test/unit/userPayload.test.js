// Pure unit tests: no network, no Google.
// npx mocha test/unit/userPayload.test.js
const chai = require('chai');

chai.should();
const config = require('../../lib/config/configFile');
const {
    createUserPayload, buildPrimaryEmail, toEmailLocalPart, getUserPK,
} = require('../../lib/util/userPayload');

describe('userPayload', () => {
    const user = {
        userPK: 42,
        givenName: 'Test',
        familyName: 'Payload',
        recoveryEmail: 'test.payload@example.com',
        antenna: 'AEGEE-Timbuktu',
    };

    describe('toEmailLocalPart', () => {
        it('lowercases and strips accents', () => {
            toEmailLocalPart('José').should.equal('jose');
            toEmailLocalPart('Núñez').should.equal('nunez');
        });

        it('transliterates letters NFD cannot decompose', () => {
            toEmailLocalPart('Strauß').should.equal('strauss');
            toEmailLocalPart('Łukasz').should.equal('lukasz');
            toEmailLocalPart('Søren').should.equal('soren');
        });

        it('removes spaces, dashes and apostrophes', () => {
            toEmailLocalPart('Anna-Lena').should.equal('annalena');
            toEmailLocalPart("D'Angelo").should.equal('dangelo');
            toEmailLocalPart('De La Cruz').should.equal('delacruz');
        });

        it('returns an empty string for non-latin names', () => {
            toEmailLocalPart('Олена').should.equal('');
        });
    });

    describe('buildPrimaryEmail', () => {
        it('builds firstname.lastname@domain', () => {
            buildPrimaryEmail('José-María', 'Núñez').should.equal(`josemaria.nunez@${config.domain}`);
        });

        it('returns null when a part would be empty', () => {
            chai.expect(buildPrimaryEmail('Олена', 'Shevchenko')).to.equal(null);
        });
    });

    describe('createUserPayload', () => {
        it('creates the account suspended, in the configured org unit', () => {
            const payload = createUserPayload(user);
            payload.suspended.should.equal(true);
            payload.orgUnitPath.should.equal(config.orgUnitPath);
        });

        it('maps MyAEGEE fields to Google fields', () => {
            const payload = createUserPayload(user);
            payload.primaryEmail.should.equal(`test.payload@${config.domain}`);
            payload.name.should.deep.equal({ givenName: 'Test', familyName: 'Payload' });
            payload.recoveryEmail.should.equal(user.recoveryEmail);
            payload.organizations[0].department.should.equal('AEGEE-Timbuktu');
        });

        it('stores the MyAEGEE id as an external id', () => {
            const payload = createUserPayload(user);
            getUserPK(payload).should.equal('42');
        });

        it('uses an explicit primaryEmail when given', () => {
            const payload = createUserPayload({ ...user, primaryEmail: `custom@${config.domain}` });
            payload.primaryEmail.should.equal(`custom@${config.domain}`);
        });

        it('generates a different random password every time', () => {
            const first = createUserPayload(user).password;
            const second = createUserPayload(user).password;
            first.should.not.equal(second);
            first.length.should.be.at.least(8);
        });
    });
});
