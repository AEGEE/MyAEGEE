const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const regularUser = require('../assets/core-valid.json').data;
const { VoteAuthorisation } = require('../../models');

// The answer of the Juridical Commission and the Chairs to "may the votes of an absent delegate be cast
// by the other delegates of the Antenna": the written authorisation of the Antenna, recorded before a voting opens.
describe('Vote authorisations', () => {
    let event;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mock.mockAll();
        event = await generator.createEvent({ type: 'agora', applications: [] });
    });

    afterEach(async () => {
        mock.cleanAll();
        await generator.clearAll();
    });

    const call = (method, path = '') => request({
        path: '/events/' + event.id + '/vote-authorisations' + path,
        method,
        headers: { 'X-Auth-Token': 'blablabla' }
    });

    describe('listing', () => {
        test('should list only the bodies with a confirmed delegate who is not present', async () => {
            // Body 34: two delegates, one of them not registered.
            await generator.createPresentDelegate({ user_id: 10, body_id: 34, body_name: 'AEGEE-Atlantis' }, event);
            await generator.createPresentDelegate({ user_id: 11, body_id: 34, body_name: 'AEGEE-Atlantis', registered: false }, event);
            // Body 50: all present. Body 60: its absent delegate departed, but is not confirmed, so it does not count.
            await generator.createPresentDelegate({ user_id: 20, body_id: 50 }, event);
            await generator.createPresentDelegate({ user_id: 30, body_id: 60 }, event);
            await generator.createPresentDelegate({ user_id: 31, body_id: 60, confirmed: false, registered: false }, event);
            // Body 70: the absent delegate departed after being present.
            await generator.createPresentDelegate({ user_id: 40, body_id: 70, body_name: 'AEGEE-Zeta' }, event);
            await generator.createPresentDelegate({ user_id: 41, body_id: 70, body_name: 'AEGEE-Zeta', departed: true }, event);
            await generator.createVoteAuthorisation({ body_id: 70, confirmed_by: 1337 }, event);

            const res = await call('GET');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.map((row) => ({ ...row, confirmed_at: undefined }))).toEqual([
                { body_id: 34, body_name: 'AEGEE-Atlantis', delegates: 2, present: 1, authorised: false, confirmed_by: null, confirmed_at: undefined },
                { body_id: 70, body_name: 'AEGEE-Zeta', delegates: 2, present: 1, authorised: true, confirmed_by: 1337, confirmed_at: undefined }
            ]);
            expect(res.body.data[0].confirmed_at).toEqual(null);
            expect(typeof res.body.data[1].confirmed_at).toEqual('string');
        });

        test('should not count a cancelled delegate or an observer as absent', async () => {
            await generator.createPresentDelegate({ user_id: 10, body_id: 34 }, event);
            await generator.createApplication({ user_id: 11, body_id: 34, participant_type: 'observer', status: 'accepted', confirmed: true, registered: false }, event);
            await generator.createApplication({ user_id: 12, body_id: 34, participant_type: 'delegate', status: 'accepted', confirmed: false, registered: false, cancelled: true }, event);

            const res = await call('GET');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual([]);
        });

        test('should fail without the permission to manage votings', async () => {
            mock.mockAll({ mainPermissions: { permissions: ['global:manage_juridical:agora'] } });

            const res = await call('GET');

            expect(res.statusCode).toEqual(403);
        });

        test('should fail for an event that is not an Agora', async () => {
            event = await generator.createEvent({ type: 'epm', applications: [] });

            const res = await call('GET');

            expect(res.statusCode).toEqual(400);
        });
    });

    describe('confirming', () => {
        test('should record the authorisation of the body and who confirmed it', async () => {
            await generator.createPresentDelegate({ user_id: 10, body_id: 34 }, event);
            await generator.createPresentDelegate({ user_id: 11, body_id: 34, registered: false }, event);

            const res = await call('PUT', '/34');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toMatchObject({ event_id: event.id, body_id: 34, confirmed_by: regularUser.id });
            expect(await VoteAuthorisation.count({ where: { event_id: event.id, body_id: 34 } })).toEqual(1);
        });

        test('should change nothing when it is confirmed again', async () => {
            await generator.createPresentDelegate({ user_id: 10, body_id: 34 }, event);
            const first = await generator.createVoteAuthorisation({ body_id: 34, confirmed_by: 1337 }, event);

            const res = await call('PUT', '/34');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.id).toEqual(first.id);
            expect(res.body.data.confirmed_by).toEqual(1337);
        });

        test('should answer 404 for a body without a confirmed delegate at the event', async () => {
            await generator.createPresentDelegate({ user_id: 10, body_id: 34, confirmed: false, registered: false }, event);

            const res = await call('PUT', '/34');

            expect(res.statusCode).toEqual(404);
            expect(await VoteAuthorisation.count()).toEqual(0);
        });

        test('should fail without the permission to manage votings', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            await generator.createPresentDelegate({ user_id: 10, body_id: 34 }, event);

            const res = await call('PUT', '/34');

            expect(res.statusCode).toEqual(403);
            expect(await VoteAuthorisation.count()).toEqual(0);
        });
    });

    describe('withdrawing', () => {
        test('should remove the authorisation of the body only', async () => {
            await generator.createVoteAuthorisation({ body_id: 34 }, event);
            await generator.createVoteAuthorisation({ body_id: 50 }, event);

            const res = await call('DELETE', '/34');

            expect(res.statusCode).toEqual(200);
            expect((await VoteAuthorisation.findAll()).map((row) => row.body_id)).toEqual([50]);
        });

        test('should answer 404 when none is recorded', async () => {
            const res = await call('DELETE', '/34');

            expect(res.statusCode).toEqual(404);
        });
    });
});
