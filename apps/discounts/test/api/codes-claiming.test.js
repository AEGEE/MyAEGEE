const { default: nock } = require('nock');

const config = require('../../config');
const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock');
const generator = require('../scripts/generator');
const user = require('../assets/oms-core-valid.json').data;
const { Code, Integration } = require('../../models');
const { sequelize } = require('../../lib/sequelize');

describe('Codes claiming', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    test('should fail if the integration is not found', async () => {
        const res = await request({
            path: '/integrations/1337/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if the user claimed codes already', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });

        // The user has claimed the code.
        await generator.createCode({ claimed_by: user.id }, integration);

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test.each(['day', 'year'])(
        'should fail if the user claimed codes already for the %s quota',
        async (quotaPeriod) => {
            const integration = await generator.createIntegration({
                quota_period: quotaPeriod,
                quota_amount: 1,
            });

            await generator.createCode({ claimed_by: user.id }, integration);
            // A free code is available, so only the quota can block the claim.
            await generator.createCode({}, integration);

            const res = await request({
                path: '/integrations/' + integration.id + '/claim',
                method: 'POST',
                headers: { 'X-Auth-Token': 'blablabla' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).not.toHaveProperty('data');
            expect(res.body.message).toContain('quota');
        },
    );

    test('should succeed if the user is still under the quota', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 2,
        });

        await generator.createCode({ claimed_by: user.id }, integration);
        const availableCode = await generator.createCode({}, integration);

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.id).toEqual(availableCode.id);
        expect(res.body.data.claimed_by).toEqual(user.id);
    });

    test('skips archived and expired codes and claims in expiry order, with undated codes last', async () => {
        const integration = await generator.createIntegration({ quota_amount: 5 });
        const undated = await generator.createCode({}, integration);
        const later = await generator.createCode(
            { expires_at: new Date('2099-01-02T10:00:00Z') },
            integration,
        );
        const soon = await generator.createCode(
            { expires_at: new Date('2099-01-01T10:00:00Z') },
            integration,
        );
        const same = await generator.createCode({ expires_at: soon.expires_at }, integration);
        await generator.createCode({ expires_at: new Date('2020-01-01T10:00:00Z') }, integration);
        await generator.createCode(
            {
                expires_at: new Date('2098-01-01T10:00:00Z'),
                archived_at: new Date(),
            },
            integration,
        );

        const claim = () =>
            request({
                path: `/integrations/${integration.id}/claim`,
                method: 'POST',
                headers: { 'X-Auth-Token': 'blablabla' },
            });
        expect((await claim()).body.data).toMatchObject({
            id: soon.id,
            expires_at: soon.expires_at.toISOString(),
        });
        expect((await claim()).body.data.id).toBe(same.id);
        expect((await claim()).body.data.id).toBe(later.id);
        expect((await claim()).body.data).toMatchObject({ id: undated.id, expires_at: null });
        const unavailable = await claim();
        expect(unavailable.statusCode).toBe(403);
        expect(unavailable.body.message).toBe('There are no codes left. Wait for CD to add them.');
    });

    test('counts a claimed expired code by claimed_at, regardless of when it was updated', async () => {
        const integration = await generator.createIntegration({ quota_amount: 1 });
        const past = new Date('2020-01-01T10:00:00Z');
        const used = await generator.createCode(
            { claimed_by: user.id, expires_at: past },
            integration,
        );
        const available = await generator.createCode({}, integration);
        const setUpdatedAt = () =>
            sequelize.query('UPDATE codes SET updated_at = :past WHERE id = :id', {
                replacements: { past, id: used.id },
            });
        const claim = () =>
            request({
                path: `/integrations/${integration.id}/claim`,
                method: 'POST',
                headers: { 'X-Auth-Token': 'blablabla' },
            });
        await setUpdatedAt();
        expect((await claim()).body.message).toBe('Your quota is exceeded for this integration.');

        await used.update({ claimed_at: past });
        expect((await claim()).body.data.id).toBe(available.id);
    });

    test('counts an older-service claim by updated_at when claimed_at is null', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'year',
            quota_amount: 1,
        });
        const legacy = await generator.createCode(
            { claimed_by: user.id, claimed_at: null },
            integration,
        );
        await generator.createCode({}, integration);
        expect(legacy.claimed_at).toBeNull();

        const result = await request({
            path: `/integrations/${integration.id}/claim`,
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });
        expect(result.statusCode).toBe(403);
        expect(result.body.message).toBe('Your quota is exceeded for this integration.');
    });

    describe('at an exact instant', () => {
        const now = new Date(2027, 5, 30, 23, 59, 59, 999);
        const nextPeriod = new Date(2027, 6, 1);
        let integration;

        const call = (action, method) =>
            request({
                path: `/integrations/${integration.id}/${action}`,
                method,
                headers: { 'X-Auth-Token': 'blablabla' },
            });

        beforeEach(async () => {
            jest.useFakeTimers({
                now,
                doNotFake: [
                    'hrtime',
                    'nextTick',
                    'performance',
                    'queueMicrotask',
                    'setImmediate',
                    'clearImmediate',
                    'setTimeout',
                    'clearTimeout',
                    'setInterval',
                    'clearInterval',
                ],
            });
            integration = await generator.createIntegration({
                quota_period: 'month',
                quota_amount: 1,
            });
        });

        afterEach(() => {
            jest.useRealTimers();
        });

        test('the list and claim both treat expiry equal to now as expired', async () => {
            const code = await generator.createCode({ expires_at: now }, integration);

            const listed = await call('codes', 'GET');
            expect(listed.body.data).toEqual([
                expect.objectContaining({ id: code.id, state: 'expired' }),
            ]);
            expect(listed.body.meta.counts).toEqual({
                free: 0,
                claimed: 0,
                expired: 1,
                archived: 0,
            });

            const claimed = await call('claim', 'POST');
            expect(claimed.statusCode).toBe(403);
            expect(claimed.body.message).toBe('There are no codes left. Wait for CD to add them.');
        });

        test('midnight at the start of the next month belongs only to the next quota', async () => {
            await generator.createCode(
                { claimed_by: user.id, claimed_at: nextPeriod },
                integration,
            );
            const available = await generator.createCode({}, integration);

            const prior = await call('claim', 'POST');
            expect(prior.statusCode).toBe(200);
            expect(prior.body.data.id).toBe(available.id);

            jest.setSystemTime(nextPeriod);
            await generator.createCode({}, integration);
            const next = await call('claim', 'POST');
            expect(next.statusCode).toBe(403);
            expect(next.body.message).toBe('Your quota is exceeded for this integration.');
        });
    });

    test('should fail if there are no codes', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        // no codes

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should succeed and return code if available', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });

        // 1 code available
        const code = await generator.createCode({}, integration);

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.id).toEqual(code.id);
        expect(res.body.data.claimed_by).toEqual(user.id);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(user.id);
    });

    test('should send expected payload to mailer when code is claimed', async () => {
        mock.cleanAll();
        mock.mockCore({});
        mock.mockCoreMainPermissions({});

        const integration = await generator.createIntegration({
            name: 'Flixbus',
            quota_period: 'month',
            quota_amount: 1,
            description: 'Ride cheaper',
        });
        const code = await generator.createCode(
            { value: 'CLAIM-ME', expires_at: new Date('2099-01-31T23:59:00Z') },
            integration,
        );

        const mailerScope = nock(`${config.mailer.url}:${config.mailer.port}`)
            .post(
                '/',
                (body) =>
                    body.to === 'admin@aegee.org' &&
                    body.subject === 'Your Flixbus discount code' &&
                    body.template === 'custom.html' &&
                    body.parameters.email_body.includes('Partner: Flixbus') &&
                    body.parameters.email_body.includes('Code: CLAIM-ME') &&
                    body.parameters.email_body.includes('valid until 2099-02-01 00:59 CET.') &&
                    body.parameters.email_body.includes('Ride cheaper'),
            )
            .reply(200, { success: true });

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.id).toEqual(code.id);
        expect(mailerScope.isDone()).toEqual(true);
    });

    test('should find integration by code when claiming', async () => {
        const integration = await generator.createIntegration({
            code: 'flixbus',
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);

        const res = await request({
            path: '/integrations/flixbus/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.id).toEqual(code.id);
        expect(res.body.data.claimed_by).toEqual(user.id);
    });

    test.each([
        ['a network error', { netError: true }],
        ['a response that is not JSON', { badResponse: true }],
        ['an unsuccessful response', { unsuccessfulResponse: true }],
    ])(
        'should keep the claim and answer 200 when the mailer returns %s',
        async (_, mailerOptions) => {
            mock.mockAll({ mailer: mailerOptions });
            const integration = await generator.createIntegration({
                quota_period: 'month',
                quota_amount: 1,
            });

            // 1 code available
            const code = await generator.createCode({}, integration);

            const res = await request({
                path: '/integrations/' + integration.id + '/claim',
                method: 'POST',
                headers: { 'X-Auth-Token': 'blablabla' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.data.id).toEqual(code.id);
            expect(res.body.data.claimed_by).toEqual(user.id);

            // The code is the member's: "My codes" shows it.
            const myCodes = await request({
                path: '/codes/mine',
                method: 'GET',
                headers: { 'X-Auth-Token': 'blablabla' },
            });

            expect(myCodes.statusCode).toEqual(200);
            expect(myCodes.body.data.map((myCode) => myCode.id)).toEqual([code.id]);
        },
    );
});

describe('Codes claiming: who may claim', () => {
    const CLAIM_MESSAGE = 'Only members of an antenna, contact antenna or contact can claim codes.';

    const makeBody = (id, type, status = 'active') => ({ id, name: `Body ${id}`, type, status });

    const claimAs = async (bodies) => {
        mock.cleanAll();
        mock.mockCore({ user: { bodies } });
        mock.mockCoreMainPermissions({});
        mock.mockCoreMailer({});

        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);

        const res = await request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        return { res, code };
    };

    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    test.each(['antenna', 'contact antenna', 'contact'])(
        'should let a member of a body of type %s claim a code',
        async (type) => {
            const { res, code } = await claimAs([makeBody(1, type)]);

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.data.id).toEqual(code.id);
        },
    );

    test.each([
        'interest group',
        'working group',
        'commission',
        'committee',
        'project',
        'partner',
        'external',
        'other',
    ])('should not let a member of only a body of type %s claim a code', async (type) => {
        const { res, code } = await claimAs([makeBody(1, type)]);

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(CLAIM_MESSAGE);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(null);
    });

    test('should not let a user without bodies claim a code', async () => {
        const { res, code } = await claimAs([]);

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(CLAIM_MESSAGE);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(null);
    });

    test('should not let a user claim a code when core sends no bodies', async () => {
        const { res } = await claimAs();

        expect(res.statusCode).toEqual(403);
        expect(res.body.message).toEqual(CLAIM_MESSAGE);
    });

    test('should not count a membership of a deleted antenna', async () => {
        const { res, code } = await claimAs([
            makeBody(1, 'antenna', 'deleted'),
            makeBody(2, 'working group'),
        ]);

        expect(res.statusCode).toEqual(403);
        expect(res.body.message).toEqual(CLAIM_MESSAGE);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(null);
    });

    test('should let a member of a deleted antenna and an active contact claim a code', async () => {
        const { res, code } = await claimAs([
            makeBody(1, 'antenna', 'deleted'),
            makeBody(2, 'contact'),
        ]);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.id).toEqual(code.id);
    });

    test('should let a member of a working group and an antenna claim a code', async () => {
        const { res, code } = await claimAs([makeBody(1, 'working group'), makeBody(2, 'antenna')]);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.id).toEqual(code.id);
    });

    test('should still answer 404 for an unknown integration to a user who may not claim', async () => {
        mock.cleanAll();
        mock.mockCore({ user: { bodies: [] } });
        mock.mockCoreMainPermissions({});

        const res = await request({
            path: '/integrations/1337/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(404);
    });
});

describe('Codes claiming: parallel claims', () => {
    const PARALLEL = 8;

    // Every token answers as its own user: token-3 is the user with id 1003.
    const mockUsersByToken = () => {
        mock.cleanAll();
        mock.mockCore({
            userByToken: (token) => ({ id: 1000 + Number(token.replace('token-', '')) }),
        });
        mock.mockCoreMainPermissions({});
        mock.mockCoreMailer({});
    };

    const claimInParallel = (integration, tokens) =>
        Promise.all(
            tokens.map((token) =>
                request({
                    path: '/integrations/' + integration.id + '/claim',
                    method: 'POST',
                    headers: { 'X-Auth-Token': token },
                }),
            ),
        );

    // A short pause after each read of the codes widens the window between reading and
    // claiming, so that the parallel requests overlap on every run.
    const slowDown = (method) => {
        const original = Code[method].bind(Code);
        return jest.spyOn(Code, method).mockImplementation(async (...args) => {
            const result = await original(...args);
            await new Promise((resolve) => {
                setTimeout(resolve, 25);
            });
            return result;
        });
    };

    beforeEach(async () => {
        mockUsersByToken();
        slowDown('count');
        slowDown('findOne');
        await startServer();
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    test('should give the last free code to exactly one of several members claiming at once', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);

        const tokens = Array.from({ length: PARALLEL }, (_, index) => `token-${index}`);
        const responses = await claimInParallel(integration, tokens);

        const succeeded = responses.filter((res) => res.statusCode === 200);
        const refused = responses.filter((res) => res.statusCode === 403);
        expect(succeeded).toHaveLength(1);
        expect(refused).toHaveLength(PARALLEL - 1);
        refused.forEach((res) => expect(res.body.message).toContain('no codes left'));

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(succeeded[0].body.data.claimed_by);
    });

    test('should give each member claiming at once a different code', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        for (let index = 0; index < PARALLEL / 2; index += 1) {
            await generator.createCode({}, integration);
        }

        const tokens = Array.from({ length: PARALLEL }, (_, index) => `token-${index}`);
        const responses = await claimInParallel(integration, tokens);

        const succeeded = responses.filter((res) => res.statusCode === 200);
        expect(succeeded).toHaveLength(PARALLEL / 2);
        expect(responses.filter((res) => res.statusCode === 403)).toHaveLength(PARALLEL / 2);

        const claimedIds = succeeded.map((res) => res.body.data.id);
        expect(new Set(claimedIds).size).toEqual(PARALLEL / 2);

        const claimedBy = succeeded.map((res) => res.body.data.claimed_by);
        expect(new Set(claimedBy).size).toEqual(PARALLEL / 2);

        const codesFromDb = await Code.findAll({ where: { integration_id: integration.id } });
        expect(codesFromDb.map((code) => code.claimed_by).sort()).toEqual([...claimedBy].sort());
    });

    test('should give a member at most their quota when their claims run at once', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        for (let index = 0; index < PARALLEL; index += 1) {
            await generator.createCode({}, integration);
        }

        const tokens = Array.from({ length: PARALLEL }, () => 'token-1');
        const responses = await claimInParallel(integration, tokens);

        const succeeded = responses.filter((res) => res.statusCode === 200);
        const refused = responses.filter((res) => res.statusCode === 403);
        expect(succeeded).toHaveLength(1);
        expect(refused).toHaveLength(PARALLEL - 1);
        refused.forEach((res) => expect(res.body.message).toContain('quota'));

        const claimedCount = await Code.count({
            where: { integration_id: integration.id, claimed_by: 1001 },
        });
        expect(claimedCount).toEqual(1);
    });
});

describe('Codes claiming: waiting for other claims of the integration', () => {
    const BUSY_MESSAGE =
        'Other claims of this integration are being processed. Please try again in a moment.';
    let originalClaimConfig;

    // Holds the integration's row lock, as a running claim does, until `release` is called.
    const holdIntegrationLock = async (integration) => {
        const transaction = await sequelize.transaction();
        await Integration.findOne({
            where: { id: integration.id },
            lock: transaction.LOCK.UPDATE,
            transaction,
        });
        return { release: () => transaction.rollback() };
    };

    // Resolves once another session of the test database waits for a row lock in a
    // SELECT ... FOR UPDATE, which is the claim waiting for the integration's lock. The tests
    // release the lock only then, so they do not depend on how fast the claim gets there.
    const claimWaitsForLock = async (attempt = 0, alternative = '%FOR UPDATE%') => {
        const [[{ waiting }]] = await sequelize.query(
            `
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid()
              AND wait_event_type = 'Lock' AND (query LIKE '%FOR UPDATE%' OR query LIKE :alternative)`,
            {
                replacements: { alternative },
            },
        );
        if (waiting > 0) {
            return;
        }
        if (attempt === 100) {
            throw new Error('No request waited for the integration lock');
        }
        await new Promise((resolve) => {
            setTimeout(resolve, 10);
        });
        await claimWaitsForLock(attempt + 1, alternative);
    };

    const claim = (integration) =>
        request({
            path: '/integrations/' + integration.id + '/claim',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

    beforeEach(async () => {
        mock.mockAll();
        originalClaimConfig = config.claim;
        config.claim = { ...config.claim, lockTimeout: 100 };
        await startServer();
    });

    afterEach(async () => {
        config.claim = originalClaimConfig;
        jest.restoreAllMocks();
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    test('should answer 503 and claim nothing when the lock is not free within the lock timeout', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);

        // The lock is released only after the answer, so the claim cannot get it in time.
        const { release } = await holdIntegrationLock(integration);
        const res = await claim(integration);
        await release();

        expect(res.statusCode).toEqual(503);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(BUSY_MESSAGE);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(null);
    });

    test('should still answer 500 and claim nothing when the database fails during the claim', async () => {
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);
        jest.spyOn(Code, 'count').mockRejectedValueOnce(new Error('Database is gone.'));

        const res = await claim(integration);

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);

        const codeFromDb = await Code.findByPk(code.id);
        expect(codeFromDb.claimed_by).toEqual(null);
    });

    test.each([
        ['claiming', 'POST', '/claim', undefined],
        ['adding', 'POST', '/codes', ['NEW']],
        ['archiving', 'PATCH', '/codes', { all_unclaimed: true, archived: true }],
        ['deleting', 'DELETE', '', undefined],
    ])(
        'should answer 404 when the integration is deleted while %s waits for the lock',
        async (_, method, action, body) => {
            config.claim.lockTimeout = 30_000;
            const integration = await generator.createIntegration({
                quota_period: 'month',
                quota_amount: 1,
            });

            // A delete that holds the integration's lock and commits once the claim waits for it.
            const transaction = await sequelize.transaction();
            await Integration.findOne({
                where: { id: integration.id },
                lock: transaction.LOCK.UPDATE,
                transaction,
            });
            await Integration.destroy({ where: { id: integration.id }, transaction });

            const pending = request({
                path: `/integrations/${integration.id}${action}`,
                method,
                body,
                headers: { 'X-Auth-Token': 'blablabla' },
            });
            try {
                await claimWaitsForLock();
            } finally {
                await transaction.commit();
                await pending;
            }
            const res = await pending;

            expect(res.statusCode).toEqual(404);
            expect(res.body.message).toEqual('The integration is not found.');
        },
    );

    test('a delete racing an add waits for the integration lock and returns 409', async () => {
        const integration = await generator.createIntegration();
        let resumeAdd;
        let signalAdd;
        const addReady = new Promise((resolve) => {
            signalAdd = resolve;
        });
        const addHeld = new Promise((resolve) => {
            resumeAdd = resolve;
        });
        const bulkCreate = Code.bulkCreate;
        jest.spyOn(Code, 'bulkCreate').mockImplementationOnce(async function heldInsert(...args) {
            const rows = await bulkCreate.apply(this, args);
            signalAdd();
            await addHeld;
            return rows;
        });

        const path = `/integrations/${integration.id}`;
        const headers = { 'X-Auth-Token': 'blablabla' };
        const adding = request({ path: path + '/codes', method: 'POST', body: ['NEW'], headers });
        await addReady;
        const deleting = request({ path, method: 'DELETE', headers });
        try {
            await claimWaitsForLock(0, '%DELETE FROM "integrations"%');
        } finally {
            resumeAdd();
            await adding;
            await deleting;
        }

        expect((await adding).statusCode).toBe(200);
        expect((await deleting).statusCode).toBe(409);
        expect(await Code.count({ where: { integration_id: integration.id } })).toBe(1);
    });

    test('an archive waits for a concurrent claim and refuses the code after the claim commits', async () => {
        config.claim.lockTimeout = 30_000;
        const integration = await generator.createIntegration({ quota_amount: 1 });
        const code = await generator.createCode({}, integration);
        let resumeClaim;
        let signalClaim;
        const claimReady = new Promise((resolve) => {
            signalClaim = resolve;
        });
        const claimHeld = new Promise((resolve) => {
            resumeClaim = resolve;
        });
        const update = Code.prototype.update;
        jest.spyOn(Code.prototype, 'update').mockImplementationOnce(async function heldUpdate(
            ...args
        ) {
            signalClaim();
            await claimHeld;
            return update.apply(this, args);
        });

        const pendingClaim = claim(integration);
        await claimReady;
        const pendingArchive = request({
            path: `/integrations/${integration.id}/codes`,
            method: 'PATCH',
            body: { id: code.id, archived: true },
            headers: { 'X-Auth-Token': 'blablabla' },
        });
        try {
            await claimWaitsForLock();
        } finally {
            resumeClaim();
        }

        expect((await pendingClaim).statusCode).toBe(200);
        expect((await pendingArchive).statusCode).toBe(422);
        expect(await code.reload()).toMatchObject({ claimed_by: user.id, archived_at: null });
    });

    test('should claim the code when the lock is free within the lock timeout', async () => {
        config.claim.lockTimeout = 30_000;
        const integration = await generator.createIntegration({
            quota_period: 'month',
            quota_amount: 1,
        });
        const code = await generator.createCode({}, integration);

        const { release } = await holdIntegrationLock(integration);
        const pending = claim(integration);
        await claimWaitsForLock();
        await release();
        const res = await pending;

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.id).toEqual(code.id);
    });
});
