const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock');
const generator = require('../scripts/generator');
const user = require('../assets/oms-core-valid.json').data;
const { Code } = require('../../models');

const past = new Date('2020-07-01T10:00:00.000Z');
const future = new Date('2099-07-01T10:00:00.000Z');

describe('Integration code management', () => {
    let integration;

    const call = (method, body, suffix = '', id = integration.id) =>
        request({
            method,
            path: `/integrations/${id}/codes${suffix}`,
            headers: { 'X-Auth-Token': 'blablabla' },
            body,
        });

    beforeEach(async () => {
        mock.mockAll();
        await startServer();
        integration = await generator.createIntegration();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();
        await generator.clearAll();
    });

    test('stores one UTC expiry for the batch, and permits null and a legacy array', async () => {
        expect(
            (
                await call('POST', {
                    codes: ['FIRST', 'SECOND'],
                    expires_at: '2099-07-01T12:00:00+02:00',
                })
            ).statusCode,
        ).toBe(200);
        expect((await call('POST', { codes: ['THIRD'], expires_at: null })).statusCode).toBe(200);
        expect((await call('POST', ['FOURTH'])).statusCode).toBe(200);
        expect((await call('POST', { codes: ['FIFTH'] })).statusCode).toBe(200);

        const codes = await Code.findAll({
            where: { integration_id: integration.id },
            order: [['id', 'ASC']],
        });
        expect(codes.map((code) => code.expires_at)).toEqual([future, future, null, null, null]);
    });

    test('requires a body when adding codes', async () => {
        expect((await call('POST')).statusCode).toBe(400);
    });

    test('refuses a duplicate even after it was archived, without adding the rest of the batch', async () => {
        await generator.createCode({ value: 'USED', archived_at: past }, integration);
        const duplicate = await call('POST', {
            codes: ['NEW', 'USED'],
            expires_at: future.toISOString(),
        });
        expect(duplicate.statusCode).toBe(422);
        expect(duplicate.body.message).toBe(
            'These codes are stored for this integration already: USED.',
        );
        expect(await Code.count()).toBe(1);
    });

    test.each([
        '2099-07-01T12:00:00',
        '2099-02-30T12:00:00Z',
        '2099-07-01T12:00:00+24:00',
        '2020-07-01T10:00:00Z',
        123,
    ])('refuses invalid expiry %s with a field message', async (expiry) => {
        const response = await call('POST', { codes: ['FIRST'], expires_at: expiry });
        expect(response.statusCode).toBe(422);
        expect(response.body.errors.expires_at).toEqual([expect.any(String)]);
        expect(await Code.count()).toBe(0);
    });

    test.each(['GET', 'PATCH'])('refuses %s without the management permission', async (method) => {
        mock.mockAll({ mainPermissions: { noPermissions: true } });
        const response = await call(method);
        expect(response.statusCode).toBe(403);
        expect(response.body.message).toBe('You are not allowed to manage codes.');
    });

    test.each(['GET', 'PATCH'])('returns 404 for %s on a missing integration', async (method) => {
        expect((await call(method, undefined, '', 0)).statusCode).toBe(404);
    });

    test('counts each state, sorts and paginates without identifying members', async () => {
        const plain = await generator.createCode({ value: 'PLAIN' }, integration);
        await generator.createCode({ value: 'Z-SOON', expires_at: future }, integration);
        await generator.createCode({ value: 'USED', claimed_by: user.id }, integration);
        const expired = await generator.createCode(
            { value: 'EXPIRED', expires_at: past },
            integration,
        );
        const legacy = await generator.createCode(
            {
                value: 'LEGACY',
                expires_at: past,
                claimed_by: user.id,
                claimed_at: null,
            },
            integration,
        );
        await generator.createCode(
            { value: 'ARCHIVED', archived_at: past, expires_at: past },
            integration,
        );
        await generator.createCode({ value: 'OTHER' }, await generator.createIntegration());

        const all = await call('GET', undefined, '?sort=value&direction=desc&limit=1&page=2');
        expect(all.statusCode).toBe(200);
        expect(all.body.meta).toEqual({
            counts: { free: 2, claimed: 2, expired: 1, archived: 1 },
            page: 2,
            total_pages: 6,
        });
        expect(all.body.data.map((code) => code.value)).toEqual(['USED']);

        const filtered = await call('GET', undefined, '?state=free&sort=expires_at&limit=1&page=2');
        expect(filtered.body.meta).toEqual({ ...all.body.meta, total_pages: 2 });
        expect(filtered.body.data).toEqual([
            {
                id: plain.id,
                value: 'PLAIN',
                state: 'free',
                claimed: false,
                expires_at: null,
                archived_at: null,
                claimed_at: null,
            },
        ]);

        const expiredList = await call('GET', undefined, '?state=expired');
        expect(expiredList.body.data).toEqual([
            {
                id: expired.id,
                value: 'EXPIRED',
                state: 'expired',
                claimed: false,
                expires_at: past.toISOString(),
                archived_at: null,
                claimed_at: null,
            },
        ]);
        const claimedList = await call('GET', undefined, '?state=claimed');
        expect(claimedList.body.data).toContainEqual({
            id: legacy.id,
            value: 'LEGACY',
            state: 'claimed',
            claimed: true,
            expires_at: past.toISOString(),
            archived_at: null,
            claimed_at: null,
        });

        const empty = await call('GET', undefined, '?state=free&limit=1&page=3');
        expect(empty.body.data).toEqual([]);
        expect(empty.body.meta.counts).toEqual(all.body.meta.counts);
    });

    test('rejects unsupported sort and pagination parameters', async () => {
        expect((await call('GET', undefined, '?sort=claimed_by')).statusCode).toBe(422);
        expect((await call('GET', undefined, '?limit=101')).statusCode).toBe(422);
    });

    test('archives and restores a single code idempotently without changing its expiry', async () => {
        const code = await generator.createCode({ expires_at: past }, integration);
        const archive = await call('PATCH', { id: code.id, archived: true });
        expect(archive.body.data.count).toBe(1);
        await code.reload();
        const archivedAt = code.archived_at;
        expect(archivedAt).toBeInstanceOf(Date);
        expect((await call('PATCH', { id: code.id, archived: true })).body.data.count).toBe(0);
        await code.reload();
        expect(code.archived_at).toEqual(archivedAt);
        expect((await call('PATCH', { id: code.id, archived: false })).body.data.count).toBe(1);
        const list = await call('GET');
        expect(list.body.data[0]).toMatchObject({
            state: 'expired',
            archived_at: null,
            expires_at: past.toISOString(),
        });
    });

    test('changes every legacy duplicate by value, only within the integration', async () => {
        const first = await generator.createCode({ value: 'DUPLICATE' }, integration);
        const second = await generator.createCode({ value: 'DUPLICATE' }, integration);
        const other = await generator.createCode(
            { value: 'DUPLICATE' },
            await generator.createIntegration(),
        );
        expect(
            (await call('PATCH', { values: [' DUPLICATE ', 'DUPLICATE'], archived: true })).body
                .data.count,
        ).toBe(2);
        expect((await other.reload()).archived_at).toBeNull();
        expect((await first.reload()).archived_at).toBeInstanceOf(Date);
        expect((await second.reload()).archived_at).toBeInstanceOf(Date);
        expect(
            (await call('PATCH', { values: ['DUPLICATE'], archived: false })).body.data.count,
        ).toBe(2);
        expect((await first.reload()).archived_at).toBeNull();
        expect((await second.reload()).archived_at).toBeNull();
    });

    test('changes nothing if any value is missing or any matching duplicate is claimed', async () => {
        const free = await generator.createCode({ value: 'READY' }, integration);
        await generator.createCode({ value: 'USED' }, integration);
        const used = await generator.createCode(
            { value: 'USED', claimed_by: user.id },
            integration,
        );
        const archived = await generator.createCode(
            { value: 'ARCHIVED', archived_at: past },
            integration,
        );
        const archive = await call('PATCH', {
            values: ['READY', 'USED', 'UNKNOWN'],
            archived: true,
        });
        expect(archive.statusCode).toBe(422);
        expect(archive.body.message).toBe('Codes not found: UNKNOWN. Codes already claimed: USED.');
        expect((await free.reload()).archived_at).toBeNull();

        const restore = await call('PATCH', { values: ['ARCHIVED', 'UNKNOWN'], archived: false });
        expect(restore.body.message).toBe('Codes not found: UNKNOWN.');
        expect((await archived.reload()).archived_at).toEqual(past);

        const single = await call('PATCH', { id: used.id, archived: true });
        expect(single.statusCode).toBe(422);
        expect(single.body.message).toBe(`Codes already claimed: ${used.id}.`);
    });

    test('archives every free or expired unclaimed code and returns the number changed', async () => {
        const free = await generator.createCode({}, integration);
        const expired = await generator.createCode({ expires_at: past }, integration);
        const used = await generator.createCode(
            { claimed_by: user.id, expires_at: past },
            integration,
        );
        const archived = await generator.createCode({ archived_at: past }, integration);
        const response = await call('PATCH', { all_unclaimed: true, archived: true });
        expect(response.statusCode).toBe(200);
        expect(response.body.data.count).toBe(2);
        expect((await free.reload()).archived_at).toBeInstanceOf(Date);
        expect((await expired.reload()).archived_at).toBeInstanceOf(Date);
        expect((await used.reload()).archived_at).toBeNull();
        expect((await archived.reload()).archived_at).toEqual(past);
    });

    test('refuses ambiguous or unsafe selectors', async () => {
        expect((await call('PATCH', { all_unclaimed: true, archived: false })).statusCode).toBe(
            422,
        );
        expect((await call('PATCH', { id: 1, values: ['FIRST'], archived: true })).statusCode).toBe(
            422,
        );
        expect((await call('PATCH', { id: '1', archived: true })).statusCode).toBe(422);
    });
});
