const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock');
const generator = require('../scripts/generator');

describe('Integrations displaying', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    test('should succeed if everything is okay', async () => {
        const integration = await generator.createIntegration({ code: 'first' });
        const res = await request({
            path: '/integrations/' + integration.id,
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.id).toEqual(integration.id);
    });

    test('should return 404 if the integration is not found', async () => {
        const res = await request({
            path: '/integrations/random',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body).toHaveProperty('message');
    });

    test('should find integration by code', async () => {
        const integration = await generator.createIntegration({ code: 'first' });
        const res = await request({
            path: '/integrations/first',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.id).toEqual(integration.id);
    });

    test('should look up an all-digit value as an id, not as a code', async () => {
        // An integration whose code is all digits can only be found by its id.
        const integration = await generator.createIntegration({ code: '2024' });

        const byCode = await request({
            path: '/integrations/2024',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(byCode.statusCode).toEqual(404);

        const byId = await request({
            path: '/integrations/' + integration.id,
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(byId.statusCode).toEqual(200);
        expect(byId.body.data.code).toEqual('2024');
    });
});
