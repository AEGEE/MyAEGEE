const path = require('path');

const { createContract } = require('@myaegee/backend-test-utils/openapi');
const { listOperations } = require('@myaegee/backend-test-utils/routes');
const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const table = require('../scripts/route-table');

const { spec } = createContract({ serviceRoot: path.join(__dirname, '..', '..') });
const operations = listOperations(spec);
const withNotFound = operations.filter(
    (op) => op.statuses.includes('404') && op.pathParams.length > 0,
);
const withBadRequest = operations.filter(
    (op) => op.statuses.includes('400') && op.pathParams.length > 0,
);

const notFoundRows = withNotFound.flatMap((op) =>
    (table.lookups[op.operationId] || []).map((param) => [
        `${op.method} ${op.template} with an unknown ${param}`,
        op,
        param,
    ]),
);
const badRequestRows = withBadRequest.flatMap((op) =>
    (table.badIds[op.operationId] || []).map((param) => [
        `${op.method} ${op.template} with a ${param} that is not a number`,
        op,
        param,
    ]),
);
const childRows = withNotFound
    .filter((op) => op.pathParams.includes('application_id'))
    .map((op) => [`${op.method} ${op.template}`, op]);

describe('Path parameters', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(() => {
        table.asFullPermissions();
    });

    afterEach(async () => {
        mock.cleanAll();
        await generator.clearAll();
    });

    test('every operation with a documented 404 lists its looked-up parameters in route-table.js', () => {
        expect(withNotFound.map((op) => op.operationId).filter((id) => !table.lookups[id])).toEqual(
            [],
        );
    });

    test('every operation with a documented 400 lists its numeric parameters in route-table.js', () => {
        expect(
            withBadRequest.map((op) => op.operationId).filter((id) => !table.badIds[id]),
        ).toEqual([]);
    });

    test.each(notFoundRows)('%s answers 404', async (_, op, param) => {
        const fixtures = await table.createFixtures();

        const res = await request({
            method: op.method,
            path: table.paths[op.operationId](fixtures, { [param]: table.NONEXISTENT_ID }),
            headers: { 'X-Auth-Token': 'foobar' },
            body: table.bodies[op.operationId],
        });

        // The route's own lookup answered, not the catch-all 404 of a path no route matches.
        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(table.notFoundMessages[param](table.NONEXISTENT_ID));
        expect(res.body.message).not.toMatch(table.CATCH_ALL_MESSAGE);
        if (table.unchanged[op.operationId]) {
            await table.unchanged[op.operationId](fixtures);
        }
    });

    test.each(badRequestRows)('%s answers 400', async (_, op, param) => {
        const fixtures = await table.createFixtures();

        const res = await request({
            method: op.method,
            path: table.paths[op.operationId](fixtures, { [param]: 'abc' }),
            headers: { 'X-Auth-Token': 'foobar' },
            body: table.bodies[op.operationId],
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
        if (table.unchanged[op.operationId]) {
            await table.unchanged[op.operationId](fixtures);
        }
    });

    test.each(childRows)('%s answers 404 for an application of another event', async (_, op) => {
        const fixtures = await table.createFixtures();
        const otherEvent = await generator.createEvent();

        const res = await request({
            method: op.method,
            path: table.paths[op.operationId](fixtures, { event_id: otherEvent.id }),
            headers: { 'X-Auth-Token': 'foobar' },
            body: table.bodies[op.operationId],
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(
            table.notFoundMessages.application_id(fixtures.application.id),
        );
        if (table.unchanged[op.operationId]) {
            await table.unchanged[op.operationId](fixtures);
        }
    });

    test('an unknown event url answers 404', async () => {
        const res = await request({
            path: '/single/no-such-event',
            headers: { 'X-Auth-Token': 'foobar' },
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.success).toEqual(false);
        expect(res.body.message).toEqual(table.notFoundMessages.event_id('no-such-event'));
    });

    test('a path that no route matches answers the catch-all 404, which the sweep tells apart', async () => {
        const event = await generator.createEvent();

        const res = await request({
            path: `/single/${event.id}/no-such-route`,
            headers: { 'X-Auth-Token': 'foobar' },
            skipOpenApi: 'checks the catch-all message that the not-found sweep must not accept',
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.message).toMatch(table.CATCH_ALL_MESSAGE);
    });
});
