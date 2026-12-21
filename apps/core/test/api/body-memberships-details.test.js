const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');

describe('Body membership details', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        await generator.clearAll();
    });

    test('should return 404 if the membership is not found', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        const body = await generator.createBody();

        await generator.createPermission({
            scope: 'global',
            action: 'view_members',
            object: 'body',
        });

        const res = await request({
            path: '/bodies/' + body.id + '/members/2147483647',
            method: 'GET',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should return 400 if id is not a number', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);
        const body = await generator.createBody();

        await generator.createPermission({
            scope: 'global',
            action: 'view_members',
            object: 'body',
        });

        const res = await request({
            path: '/bodies/' + body.id + '/members/nan',
            method: 'GET',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
        expect(res.body).not.toHaveProperty('data');
    });

    test('should fail if no permission', async () => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const body = await generator.createBody();
        const membership = await generator.createBodyMembership(body, user);

        const res = await request({
            path: '/bodies/' + body.id + '/members/' + membership.id,
            method: 'GET',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should find the membership by id', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'view_members',
            object: 'body',
        });

        const body = await generator.createBody();
        const membership = await generator.createBodyMembership(body, user);

        const res = await request({
            path: '/bodies/' + body.id + '/members/' + membership.id,
            method: 'GET',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body.data.id).toEqual(membership.id);
    });
});
