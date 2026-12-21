const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const callers = require('../scripts/callers');

describe('API requests', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    it('should list and show published events without a token while core is down', async () => {
        mock.mockAll({
            core: { netError: true },
            mainPermissions: { netError: true },
            approvePermissions: { netError: true },
        });
        const event = await generator.createEvent({ status: 'published' });

        const list = await request({ path: '/' });
        const single = await request({ path: '/single/' + event.id });

        expect(list.statusCode).toEqual(200);
        expect(list.body.data.map((e) => e.id)).toEqual([event.id]);
        expect(single.statusCode).toEqual(200);
        expect(single.body.permissions.edit_event).toEqual(false);
    });

    it('should answer 401 without asking core when there is no token', async () => {
        const { omscoreStub } = mock.mockAll({
            core: { netError: true },
            mainPermissions: { netError: true },
            approvePermissions: { netError: true },
        });
        let coreCalls = 0;
        omscoreStub.on('request', () => {
            coreCalls += 1;
        });

        const res = await request({ path: '/mine/organizing' });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
        expect(coreCalls).toEqual(0);
    });

    it('should answer the health check without a session', async () => {
        mock.cleanAll();

        const res = await request({ path: '/healthcheck' });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.name).toEqual('events');
        expect(res.body.data).toHaveProperty('description');
        expect(res.body.data).toHaveProperty('version');
    });

    it('should answer 404 before 401 for an unknown event without a valid session', async () => {
        callers.asAnonymous();
        const event = await generator.createEvent();

        const unknown = await request({
            path: '/single/2147483647',
            method: 'DELETE',
            headers: { 'X-Auth-Token': 'foobar' },
        });
        const known = await request({
            path: '/single/' + event.id,
            method: 'DELETE',
            headers: { 'X-Auth-Token': 'foobar' },
        });

        expect(unknown.statusCode).toEqual(404);
        expect(known.statusCode).toEqual(401);
    });

    it('should fail if the user is unauthorized for autnorized-only endpoint', async () => {
        mock.mockAll({ core: { unauthorized: true } });

        const event = await generator.createEvent({
            questions: [
                { type: 'checkbox', description: 'test', required: true },
                { type: 'string', description: 'test', required: true },
            ],
        });
        const res = await request({
            path: '/single/' + event.id + '/applications',
            method: 'GET',
        });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core is unaccessible for user', async () => {
        mock.mockAll({ core: { netError: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns non-JSON data for user', async () => {
        mock.mockAll({ core: { badResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns unsuccessful response for user', async () => {
        mock.mockAll({ core: { unsuccessfulResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core is unaccessible for permissions', async () => {
        mock.mockAll({ mainPermissions: { netError: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns non-JSON data for permissions', async () => {
        mock.mockAll({ mainPermissions: { badResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns unsuccessful response for permissions', async () => {
        mock.mockAll({ mainPermissions: { unsuccessfulResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core is unaccessible for approve permissions', async () => {
        mock.mockAll({ approvePermissions: { netError: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns non-JSON data for approve permissions', async () => {
        mock.mockAll({ approvePermissions: { badResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the oms-core returns unsuccessful response for approve permissions', async () => {
        mock.mockAll({ approvePermissions: { unsuccessfulResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if body is not JSON', async () => {
        const res = await request({
            path: '/',
            method: 'POST',
            headers: { 'X-Auth-Token': 'blablabla' },
            body: 'Some random string',
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
    });

    it('should fail on accessing non-existant endpoint', async () => {
        const res = await request({
            path: '/nonexistant',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
            skipOpenApi: 'tests the handler for unknown routes',
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
    });
});
