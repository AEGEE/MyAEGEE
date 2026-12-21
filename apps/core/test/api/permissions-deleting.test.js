const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');
const { Permission } = require('../../models');

describe('Permissions deleting', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        await generator.clearAll();
    });

    test('should return 404 if the permission is not found', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'delete',
            object: 'permission',
        });

        const res = await request({
            path: '/permissions/2147483647',
            method: 'DELETE',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if no permission', async () => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const permission = await generator.createPermission();

        const res = await request({
            path: '/permissions/' + permission.id,
            method: 'DELETE',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should succeed if everything is okay', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'delete',
            object: 'permission',
        });

        const permission = await generator.createPermission();

        const res = await request({
            path: '/permissions/' + permission.id,
            method: 'DELETE',
            headers: { 'X-Auth-Token': token.value },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('message');

        const permissionFromDb = await Permission.findByPk(permission.id);
        expect(permissionFromDb).toEqual(null);
    });
});
