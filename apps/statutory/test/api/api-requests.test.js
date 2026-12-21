const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');
const mock = require('../scripts/mock-core-registry');

describe('API requests', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();
        // Other files count rows, so nothing is left behind.
        await generator.clearAll();
    });

    test('should fail if core returns net error while fetching user', async () => {
        mock.mockAll({ core: { netError: true } });

        const res = await request({
            path: '/',
            method: 'POST',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if core returns garbage while fetching user', async () => {
        mock.mockAll({ core: { badResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if core returns net error while fetching permissions', async () => {
        mock.mockAll({ mainPermissions: { netError: true } });

        const res = await request({
            path: '/',
            method: 'POST',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if core returns garbage while fetching permissions', async () => {
        mock.mockAll({ mainPermissions: { badResponse: true } });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 500 if core returned unsuccessful response', async () => {
        mock.mockAll({ core: { unsuccessfulResponse: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 500 if core returned unsuccessful response for permissions', async () => {
        mock.mockAll({ mainPermissions: { unsuccessfulResponse: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 500 if core returned unsuccessful response for approve permissions', async () => {
        mock.mockAll({ approvePermissions: { unsuccessfulResponse: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 401 if the user request returned 401 for auth-only endpoint', async () => {
        mock.mockAll({ core: { unauthorized: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
    });

    test('should return 401 if the permission request returned 401 for auth-only endpoint', async () => {
        mock.mockAll({ mainPermissions: { unauthorized: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
    });

    test('should return 401 if the approve permissions request returned 401 for auth-only endpoint', async () => {
        mock.mockAll({ approvePermissions: { unauthorized: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if core returns garbage while fetching approve permissions', async () => {
        mock.mockAll({ approvePermissions: { badResponse: true } });
        const event = await generator.createEvent({});

        const res = await request({
            path: '/events/' + event.id,
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 500 if core returned unsuccessful response for memberslist permissions', async () => {
        mock.mockAll({ memberslistPermissions: { unsuccessfulResponse: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should return 401 if the memberslist permissions request returned 401 for auth-only endpoint', async () => {
        mock.mockAll({ memberslistPermissions: { unauthorized: true } });

        const event = await generator.createEvent({ type: 'agora' });

        const res = await request({
            path: '/events/' + event.id + '/positions',
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(401);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if core returns garbage while fetching memberslist permissions', async () => {
        mock.mockAll({ memberslistPermissions: { badResponse: true } });
        const event = await generator.createEvent({});

        const res = await request({
            path: '/events/' + event.id,
            method: 'GET',
            headers: {
                'X-Auth-Token': 'blablabla',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test('should fail if body is not JSON', async () => {
        const res = await request({
            path: '/',
            method: 'POST',
            headers: {
                'X-Auth-Token': 'blablabla',
                'Content-Type': 'application/json',
            },
            body: 'Totally not JSON',
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
    });

    test('should fail on accessing non-existant endpoint', async () => {
        const res = await request({
            path: '/nonexistant',
            headers: { 'X-Auth-Token': 'blablabla' },
            skipOpenApi: 'the not-found handler',
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
    });
});
