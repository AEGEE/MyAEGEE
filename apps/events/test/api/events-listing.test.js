const moment = require('moment');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const callers = require('../scripts/callers');
const constants = require('../../lib/constants');

describe('Events listing', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    it('should not list deleted events on / GET', async () => {
        await generator.createEvent({ status: 'published', deleted: true });
        const event = await generator.createEvent({ status: 'published' });

        const res = await request({ path: '/', headers: { 'X-Auth-Token': 'foobar' } });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.map((e) => e.id)).toEqual([event.id]);
    });

    it('should list only the public fields of events on / GET', async () => {
        callers.asMember();
        await generator.createEvent({ status: 'published' });

        const res = await request({ path: '/', headers: { 'X-Auth-Token': 'foobar' } });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toHaveLength(1);
        expect(Object.keys(res.body.data[0]).sort()).toEqual(
            [...constants.EVENT_PUBLIC_FIELDS].sort(),
        );
    });

    it('should not list deleted, unpublished or non-European events as most recent events', async () => {
        const past = {
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(10, 'days').toDate(),
            application_ends: moment().subtract(9, 'days').toDate(),
            starts: moment().subtract(8, 'days').toDate(),
            ends: moment().subtract(7, 'days').toDate(),
        };
        await generator.createEvent({
            ...past,
            status: 'published',
            is_european_event: true,
            deleted: true,
        });
        await generator.createEvent({ ...past, status: 'submitted', is_european_event: true });
        await generator.createEvent({ ...past, status: 'published', is_european_event: false });

        const res = await request({ path: '/recents', headers: { 'X-Auth-Token': 'foobar' } });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toEqual([]);
    });

    it('should count co-organized events as their own group of bodies in the most recent events', async () => {
        const past = {
            application_starts: moment().subtract(10, 'days').toDate(),
            application_ends: moment().subtract(9, 'days').toDate(),
            starts: moment().subtract(8, 'days').toDate(),
            status: 'published',
            is_european_event: true,
        };
        const alone = await generator.createEvent({
            ...past,
            ends: moment().subtract(7, 'days').toDate(),
            organizing_bodies: [{ body_id: 1, body_name: 'One' }],
        });
        const together = await generator.createEvent({
            ...past,
            ends: moment().subtract(6, 'days').toDate(),
            organizing_bodies: [
                { body_id: 1, body_name: 'One' },
                { body_id: 2, body_name: 'Two' },
            ],
        });

        const res = await request({ path: '/recents', headers: { 'X-Auth-Token': 'foobar' } });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toHaveLength(2);
        const byBodies = Object.fromEntries(
            res.body.data.map((row) => [
                row.organizing_bodies.map((b) => b.body_id).join(','),
                row.latest_event,
            ]),
        );
        expect(byBodies).toEqual({
            1: alone.ends.toISOString(),
            '1,2': together.ends.toISOString(),
        });
    });

    it('should work without authorization on / GET', async () => {
        mock.mockAll({
            core: { unauthorized: true },
            mainPermissions: { unauthorized: true },
            approvePermissions: { unauthorized: true },
        });

        const event = await generator.createEvent({ status: 'published', vegetarian: true });
        await generator.createEvent({ status: 'draft' });

        const res = await request({
            path: '/',
            method: 'GET',
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(1);

        expect(res.body.data[0]).toHaveProperty('id');
        expect(res.body.data[0]).toHaveProperty('name');
        expect(res.body.data[0]).toHaveProperty('starts');
        expect(res.body.data[0]).toHaveProperty('ends');
        expect(res.body.data[0]).toHaveProperty('application_status');
        expect(res.body.data[0]).toHaveProperty('status');
        expect(res.body.data[0]).toHaveProperty('type');
        expect(res.body.data[0]).toHaveProperty('description');
        expect(res.body.data[0]).toHaveProperty('meals_per_day');
        expect(res.body.data[0]).toHaveProperty('accommodation_type');
        expect(res.body.data[0]).toHaveProperty('optional_programme');
        expect(res.body.data[0]).toHaveProperty('optional_fee');
        expect(res.body.data[0]).toHaveProperty('link_info_travel_country');
        expect(res.body.data[0].vegetarian).toEqual(true);

        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should list all published on / GET', async () => {
        const event = await generator.createEvent({ status: 'published' });
        await generator.createEvent({ status: 'draft' });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(1);

        expect(res.body.data[0]).toHaveProperty('id');
        expect(res.body.data[0]).toHaveProperty('name');
        expect(res.body.data[0]).toHaveProperty('starts');
        expect(res.body.data[0]).toHaveProperty('ends');
        expect(res.body.data[0]).toHaveProperty('application_status');
        expect(res.body.data[0]).toHaveProperty('status');
        expect(res.body.data[0]).toHaveProperty('type');
        expect(res.body.data[0]).toHaveProperty('description');
        expect(res.body.data[0]).toHaveProperty('meals_per_day');
        expect(res.body.data[0]).toHaveProperty('accommodation_type');
        expect(res.body.data[0]).toHaveProperty('optional_programme');
        expect(res.body.data[0]).toHaveProperty('optional_fee');
        expect(res.body.data[0]).toHaveProperty('link_info_travel_country');

        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should use the default limit if limit is NaN', async () => {
        const res = await request({
            path: '/?limit=nan',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).not.toEqual(1);
        expect(res.body.meta.limit).not.toEqual('nan');
    });

    it('should use the default limit if limit is < 0', async () => {
        await generator.createEvent({ status: 'published' });

        const res = await request({
            path: '/?limit=-1',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).not.toEqual(-1);
        expect(res.body.meta.limit).not.toEqual(-1);
    });

    it('should work with limit if limit is > 0', async () => {
        await generator.createEvent({ status: 'published' });
        await generator.createEvent({ status: 'published' });

        const res = await request({
            path: '/?limit=1',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(1);
        expect(res.body.meta.limit).toEqual(1);
    });

    // Postgres refused them with a 500 ("bigint out of range").
    test.each([
        '/?offset=99999999999999999999',
        '/?limit=99999999999999999999',
        '/?offset=2147483648&limit=2147483648',
        '/mine/organizing?offset=99999999999999999999',
        '/mine/participating?limit=99999999999999999999',
    ])('should ignore an offset or limit beyond 2147483647 in %s', async (path) => {
        const event = await generator.createEvent({ status: 'published' });

        const res = await request({
            path,
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        if (path.startsWith('/?')) {
            expect(res.body.data.map((one) => one.id)).toEqual([event.id]);
        }
    });

    it('should use the default offset if offset is NaN', async () => {
        const res = await request({
            path: '/?offset=nan',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).not.toEqual(1);
        expect(res.body.meta.offset).not.toEqual('nan');
    });

    it('should use the default offset if offset is < 0', async () => {
        const res = await request({
            path: '/?offset=-1',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).not.toEqual(1);
        expect(res.body.meta.offset).not.toEqual(-1);
    });

    it('should work with offset if offset is > 0', async () => {
        await generator.createEvent({ status: 'published' });
        await generator.createEvent({ status: 'published' });

        const res = await request({
            path: '/?offset=100',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(0);
        expect(res.body.meta.offset).toEqual(100);
    });

    it('should display only specified event types if specified and if multiple types are specified', async () => {
        await generator.createEvent({ status: 'published', type: 'cultural' });
        const event = await generator.createEvent({ status: 'published', type: 'training' });

        const res = await request({
            path: '/?type[]=training',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should display only specified event types if specified and if single type is specified', async () => {
        await generator.createEvent({ status: 'published', type: 'cultural' });
        const event = await generator.createEvent({ status: 'published', type: 'training' });

        const res = await request({
            path: '/?type=training',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should filter by start date', async () => {
        await generator.createEvent({
            status: 'published',
            application_starts: moment().subtract(5, 'week').toDate(),
            application_ends: moment().subtract(4, 'week').toDate(),
            starts: moment().subtract(3, 'week').toDate(),
            ends: moment().subtract(2, 'week').toDate(),
        });

        const event = await generator.createEvent({
            status: 'published',
            application_starts: moment().add(1, 'week').toDate(),
            application_ends: moment().add(2, 'week').toDate(),
            starts: moment().add(3, 'week').toDate(),
            ends: moment().add(4, 'week').toDate(),
        });

        const res = await request({
            path: '/?starts=' + moment().format('YYYY-MM-DD'),
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should filter by end date', async () => {
        await generator.createEvent({
            status: 'published',
            application_starts: moment().add(1, 'week').toDate(),
            application_ends: moment().add(2, 'week').toDate(),
            starts: moment().add(3, 'week').toDate(),
            ends: moment().add(4, 'week').toDate(),
        });

        const event = await generator.createEvent({
            status: 'published',
            application_starts: moment().subtract(5, 'week').toDate(),
            application_ends: moment().subtract(4, 'week').toDate(),
            starts: moment().subtract(3, 'week').toDate(),
            ends: moment().subtract(2, 'week').toDate(),
        });

        const res = await request({
            path: '/?ends=' + moment().format('YYYY-MM-DD'),
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should filter by name case-insensitive', async () => {
        await generator.createEvent({
            status: 'published',
            name: 'NWM Voronezh',
        });

        const res = await request({
            path: '/?search=nwm',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);

        expect(res.body.data[0].name.toLowerCase()).toContain('nwm');
    });

    it('should filter by description case-insensitive', async () => {
        await generator.createEvent({
            status: 'published',
            description: 'Drafting Action Agenda',
        });

        const res = await request({
            path: '/?search=action agenda',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);

        expect(res.body.data[0].description.toLowerCase()).toContain('action agenda');
    });

    it('should sort events properly', async () => {
        const first = await generator.createEvent({
            status: 'published',
            application_starts: moment().add(1, 'day').toDate(),
            application_ends: moment().add(2, 'days').toDate(),
            starts: moment().add(3, 'days').toDate(),
            ends: moment().add(4, 'days').toDate(),
        });
        const third = await generator.createEvent({
            status: 'published',
            application_starts: moment().add(9, 'day').toDate(),
            application_ends: moment().add(10, 'days').toDate(),
            starts: moment().add(11, 'days').toDate(),
            ends: moment().add(12, 'days').toDate(),
        });
        const second = await generator.createEvent({
            status: 'published',
            application_starts: moment().add(5, 'day').toDate(),
            application_ends: moment().add(6, 'days').toDate(),
            starts: moment().add(7, 'days').toDate(),
            ends: moment().add(8, 'days').toDate(),
        });

        const res = await request({
            path: '/',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.length).toEqual(3);
        expect(res.body.data[0].id).toEqual(first.id);
        expect(res.body.data[1].id).toEqual(second.id);
        expect(res.body.data[2].id).toEqual(third.id);
    });

    it('should list most recent events per body', async () => {
        await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(10, 'days').toDate(),
            application_ends: moment().subtract(9, 'days').toDate(),
            starts: moment().subtract(8, 'days').toDate(),
            ends: moment().subtract(7, 'days').toDate(),
            is_european_event: true,
        });
        const mostRecentEvent = await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(5, 'days').toDate(),
            application_ends: moment().subtract(4, 'days').toDate(),
            starts: moment().subtract(3, 'days').toDate(),
            ends: moment().subtract(2, 'days').toDate(),
            is_european_event: true,
        });

        const res = await request({
            path: '/recents',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].latest_event).toEqual(mostRecentEvent.ends.toISOString());
    });

    it('should not list most recent events in the future', async () => {
        const previousEvent = await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(20, 'days').toDate(),
            application_ends: moment().subtract(19, 'days').toDate(),
            starts: moment().subtract(18, 'days').toDate(),
            ends: moment().subtract(17, 'days').toDate(),
            is_european_event: true,
        });
        await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(5, 'days').toDate(),
            application_ends: moment().subtract(4, 'days').toDate(),
            starts: moment().subtract(3, 'days').toDate(),
            ends: moment().subtract(2, 'days').toDate(),
            is_european_event: true,
        });

        const ends = moment().subtract(10, 'days').toISOString();

        const res = await request({
            path: '/recents?ends=' + ends,
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].latest_event).toEqual(previousEvent.ends.toISOString());
    });

    it('should only list most recent events that are set as European events', async () => {
        const mostRecentEuropeanEvent = await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(10, 'days').toDate(),
            application_ends: moment().subtract(9, 'days').toDate(),
            starts: moment().subtract(8, 'days').toDate(),
            ends: moment().subtract(7, 'days').toDate(),
            is_european_event: true,
        });
        await generator.createEvent({
            status: 'published',
            organizing_bodies: [{ body_id: 1, body_name: 'blabla' }],
            application_starts: moment().subtract(5, 'days').toDate(),
            application_ends: moment().subtract(4, 'days').toDate(),
            starts: moment().subtract(3, 'days').toDate(),
            ends: moment().subtract(2, 'days').toDate(),
            is_european_event: false,
        });

        const res = await request({
            path: '/recents',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].latest_event).toEqual(mostRecentEuropeanEvent.ends.toISOString());
    });
    describe('invalid filters', () => {
        const get = (path) =>
            request({ path, method: 'GET', headers: { 'X-Auth-Token': 'foobar' } });

        test.each([
            '/?type=foo',
            '/?type[a]=training',
            '/?type[]=training&type[]=foo',
            '/?starts=garbage',
            '/?ends=2020-13-45',
            '/mine/organizing?type=foo',
            '/mine/participating?starts=garbage',
            '/recents?ends=garbage',
            // A year outside 1000-9999 reached Postgres, which refused the date with a 500.
            '/?starts=0001-01-01',
            '/?ends=0999-12-31',
            '/mine/organizing?starts=0001-01-01',
            '/mine/participating?ends=0001-01-01',
            // Read strictly: nothing after the date but an ISO 8601 time, and four digits of year.
            '/?starts=2027-03-01junk',
            '/?ends=10000-01-01',
            '/?starts=2027-3-1',
        ])('should return 422 for %s', async (path) => {
            await generator.createEvent({ status: 'published' });

            const res = await get(path);

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');
        });

        test.each([
            '/?type=training',
            '/?type[]=training&type[]=nwm',
            '/?starts=2020-01-01&ends=2040-12-31',
            '/?starts=1000-01-01&ends=9999-12-31',
            '/?starts=2027-03-01T10:00:00.000Z&ends=2027-03-31T10:00:00%2B0200',
            '/recents?ends=2040-12-31',
        ])('should accept %s', async (path) => {
            const res = await get(path);

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
        });

        // Other sites call the lists with empty filters; an empty value is no filter.
        test.each([
            '/?type=',
            '/?starts=&ends=',
            '/mine/organizing?type=',
            '/mine/participating?starts=',
            '/recents?ends=',
        ])('should treat the empty filters of %s as absent', async (path) => {
            await generator.createEvent({ status: 'published' });

            const res = await get(path);
            const unfiltered = await get(path.split('?')[0]);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual(unfiltered.body.data);
        });
    });
});
