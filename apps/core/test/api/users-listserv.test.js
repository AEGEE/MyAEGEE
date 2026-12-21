const { default: nock } = require('nock');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');
const mock = require('../scripts/mock');
const config = require('../../config');

describe('User subscribe listserv', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        await mock.mockAll();
    });

    afterEach(async () => {
        await generator.clearAll();
        await mock.cleanAll();
    });

    test('should return 404 if the user is not found', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'subscribe',
            object: 'listserv',
        });

        const res = await request({
            path: '/members/2147483647/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if mailinglists is not provided', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'subscribe',
            object: 'listserv',
        });

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: {},
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if mailinglists is not an array', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'subscribe',
            object: 'listserv',
        });

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: 'not-valid' },
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if mailinglists is an empty array', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'subscribe',
            object: 'listserv',
        });

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: [] },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if mailinglists includes invalid mailing lists', async () => {
        const user = await generator.createUser({ superadmin: true });
        const token = await generator.createAccessToken(user);

        await generator.createPermission({
            scope: 'global',
            action: 'subscribe',
            object: 'listserv',
        });

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L', 'BOARDINF-L'] },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body.message).toEqual(
            'Mailinglists must be one of the following: AEGEE-L, AEGEENEWS-L, ANNOUNCE-L, AEGEE-EVENT-L.',
        );
    });

    // test('should fail if mailer fails', async () => {
    //     mock.mockAll({ mailer: { netError: true } });

    //     const user = await generator.createUser({ superadmin: true });
    //     const token = await generator.createAccessToken(user);

    //     await generator.createPermission({ scope: 'global', action: 'subscribe', object: 'listserv' });

    //     const res = await request({
    //         path: '/members/' + user.id + '/listserv',
    //         method: 'POST',
    //         headers: { 'X-Auth-Token': token.value },
    //         body: { mailinglists: ['ANNOUNCE-L'] }
    //     });

    //     expect(res.statusCode).toEqual(500);
    //     expect(res.body.success).toEqual(false);
    //     expect(res.body).not.toHaveProperty('data');
    //     expect(res.body).toHaveProperty('message');
    // });

    // test('should succeed for one mailinglist if everything is okay', async () => {
    //     const user = await generator.createUser({ superadmin: true });
    //     const token = await generator.createAccessToken(user);

    //     await generator.createPermission({ scope: 'global', action: 'subscribe', object: 'listserv' });

    //     const res = await request({
    //         path: '/members/' + user.id + '/listserv',
    //         method: 'POST',
    //         headers: { 'X-Auth-Token': token.value },
    //         body: { mailinglists: ['ANNOUNCE-L'] }
    //     });

    //     expect(res.statusCode).toEqual(200);
    //     expect(res.body.success).toEqual(true);
    //     expect(res.body).not.toHaveProperty('errors');
    //     expect(res.body).toHaveProperty('message');
    //     expect(res.body.message).toEqual('Request for subscribing to ANNOUNCE-L has been sent.');
    // });

    // test('should succeed for multiple mailinglists if everything is okay', async () => {
    //     const user = await generator.createUser({ superadmin: true });
    //     const token = await generator.createAccessToken(user);

    //     await generator.createPermission({ scope: 'global', action: 'subscribe', object: 'listserv' });

    //     const res = await request({
    //         path: '/members/' + user.id + '/listserv',
    //         method: 'POST',
    //         headers: { 'X-Auth-Token': token.value },
    //         body: { mailinglists: ['announce-l, AEGEE-L, AeGeEnEwS-l'] }
    //     });

    //     expect(res.statusCode).toEqual(200);
    //     expect(res.body.success).toEqual(true);
    //     expect(res.body).not.toHaveProperty('errors');
    //     expect(res.body).toHaveProperty('message');
    //     expect(res.body.message).toEqual('Request for subscribing to ANNOUNCE-L, AEGEE-L, AEGEENEWS-L has been sent.');
    // });

    // test('should work for current user for /me without permission', async () => {
    //     const user = await generator.createUser();
    //     const token = await generator.createAccessToken(user);

    //     const res = await request({
    //         path: '/members/' + user.id + '/listserv',
    //         method: 'POST',
    //         headers: { 'X-Auth-Token': token.value },
    //         body: { mailinglists: ['ANNOUNCE-L'] }
    //     });

    //     expect(res.statusCode).toEqual(200);
    //     expect(res.body.success).toEqual(true);
    //     expect(res.body).not.toHaveProperty('errors');
    //     expect(res.body).toHaveProperty('message');
    // });

    // test('should work for current user for /:user_id without permission', async () => {
    //     const user = await generator.createUser();
    //     const token = await generator.createAccessToken(user);

    //     const res = await request({
    //         path: '/members/' + user.id + '/listserv',
    //         method: 'POST',
    //         headers: { 'X-Auth-Token': token.value },
    //         body: { mailinglists: ['ANNOUNCE-L'] }
    //     });

    //     expect(res.statusCode).toEqual(200);
    //     expect(res.body.success).toEqual(true);
    //     expect(res.body).not.toHaveProperty('errors');
    //     expect(res.body).toHaveProperty('message');
    // });

    test('should not work with local permission', async () => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const otherUser = await generator.createUser();
        const permission = await generator.createPermission({
            scope: 'local',
            action: 'suscribe',
            object: 'listserv',
        });
        const body = await generator.createBody();
        const circle = await generator.createCircle({ body_id: body.id });
        await generator.createCircleMembership(circle, user);
        await generator.createCirclePermission(circle, permission);
        await generator.createBodyMembership(body, otherUser);

        const res = await request({
            path: '/members/' + otherUser.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should fail if no permission', async () => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const otherUser = await generator.createUser();

        const res = await request({
            path: '/members/' + otherUser.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should succeed if listserv responds with a successful status', async () => {
        nock(config.listserv_endpoint).post('').reply(200, 'OK');

        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.message).toEqual('Request for subscribing to ANNOUNCE-L has been sent.');
    });

    test('should fail if listserv responds with a non-successful status', async () => {
        nock(config.listserv_endpoint).post('').reply(500, 'Some error happened.');

        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const res = await request({
            path: '/members/' + user.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    describe('for another member', () => {
        const subscribeOther = async () => {
            const user = await generator.createUser({
                first_name: 'Board',
                last_name: 'Member',
                email: 'board@example.com',
            });
            const token = await generator.createAccessToken(user);

            const permission = await generator.createPermission({
                scope: 'global',
                action: 'subscribe',
                object: 'listserv',
            });
            const circle = await generator.createCircle();
            await generator.createCircleMembership(circle, user);
            await generator.createCirclePermission(circle, permission);

            const otherUser = await generator.createUser({
                first_name: 'Some',
                last_name: 'One',
                email: 'someone@example.com',
            });

            return request({
                path: '/members/' + otherUser.id + '/listserv',
                method: 'POST',
                headers: { 'X-Auth-Token': token.value },
                body: { mailinglists: ['ANNOUNCE-L', 'aegee-l'] },
            });
        };

        test('should subscribe that member, not the one who asks', async () => {
            let sent;
            nock(config.listserv_endpoint)
                .post('', (body) => {
                    sent = body;
                    return true;
                })
                .reply(200, 'OK');

            const res = await subscribeOther();

            expect(res.statusCode).toEqual(200);
            expect(sent).toEqual({
                token: config.listserv_token,
                email: 'someone@example.com',
                name: 'Some One',
                lists: 'ANNOUNCE-L,AEGEE-L',
            });
        });
    });

    test('should send the own address and name when subscribing oneself', async () => {
        let sent;
        nock(config.listserv_endpoint)
            .post('', (body) => {
                sent = body;
                return true;
            })
            .reply(200, 'OK');

        const user = await generator.createUser({
            first_name: 'Some',
            last_name: 'One',
            email: 'someone@example.com',
        });
        const token = await generator.createAccessToken(user);

        const res = await request({
            path: '/members/me/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(200);
        expect(sent.email).toEqual('someone@example.com');
        expect(sent.name).toEqual('Some One');
    });

    test('should name the permission that is needed for another member', async () => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);
        const otherUser = await generator.createUser();

        const res = await request({
            path: '/members/' + otherUser.id + '/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L'] },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.message).toEqual(
            'Permission global:subscribe:listserv is required, but not present.',
        );
    });

    test.each([
        ['a number', 1],
        ['an object', { a: 1 }],
        ['a list', ['ANNOUNCE-L']],
        ['null', null],
    ])('should fail if a mailing list is %s', async (name, value) => {
        const user = await generator.createUser();
        const token = await generator.createAccessToken(user);

        const res = await request({
            path: '/members/me/listserv',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { mailinglists: ['ANNOUNCE-L', value] },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toContain('Mailinglists must be one of the following');
    });
});
