const moment = require('moment');
const tk = require('timekeeper');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');

describe('Statistics testing', () => {
    let event;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mock.mockAll();

        event = await generator.createEvent();
    });

    afterEach(async () => {
        tk.reset();
        mock.cleanAll();
        await generator.clearAll();
    });

    test('should return nothing if no applications', async () => {
        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_date).length).toEqual(0);
        expect(Object.keys(res.body.data.by_date_cumulative).length).toEqual(0);
        expect(Object.keys(res.body.data.by_body).length).toEqual(0);
        expect(Object.keys(res.body.data.by_type).length).toEqual(0);
    });

    test('should return nothing if all applications are cancelled', async () => {
        await generator.createApplication({ cancelled: true }, event);
        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_date).length).toEqual(0);
        expect(Object.keys(res.body.data.by_date_cumulative).length).toEqual(0);
        expect(Object.keys(res.body.data.by_body).length).toEqual(0);
        expect(Object.keys(res.body.data.by_type).length).toEqual(0);
    });

    test('should work in a proper way by date', async () => {
        tk.travel(moment(event.application_period_starts).add(1, 'day').toDate());
        const firstPax = await generator.createApplication(
            { user_id: 1, participant_order: 1 },
            event,
        );

        tk.travel(moment(event.application_period_starts).add(2, 'days').toDate());
        const secondPax = await generator.createApplication(
            { user_id: 2, participant_order: 2 },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_date).length).toEqual(2);
        expect(
            res.body.data.by_date.find(
                (d) => d.date === moment(firstPax.created_at).format('YYYY-MM-DD'),
            ).value,
        ).toEqual(1);
        expect(
            res.body.data.by_date.find(
                (d) => d.date === moment(secondPax.created_at).format('YYYY-MM-DD'),
            ).value,
        ).toEqual(1);
    });

    test('should work in a proper way by date cumulative', async () => {
        tk.travel(moment(event.application_period_starts).add(1, 'day').toDate());
        const firstPax = await generator.createApplication(
            { user_id: 1, participant_order: 1 },
            event,
        );

        tk.travel(moment(event.application_period_starts).add(2, 'days').toDate());
        const secondPax = await generator.createApplication(
            { user_id: 2, participant_order: 2 },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_date_cumulative).length).toEqual(2);
        expect(
            res.body.data.by_date_cumulative.find(
                (d) => d.date === moment(firstPax.created_at).format('YYYY-MM-DD'),
            ).value,
        ).toEqual(1);
        expect(
            res.body.data.by_date_cumulative.find(
                (d) => d.date === moment(secondPax.created_at).format('YYYY-MM-DD'),
            ).value,
        ).toEqual(2);
    });

    test('should work in a proper way by body', async () => {
        await generator.createApplication({ user_id: 1, body_id: 1 }, event);
        await generator.createApplication({ user_id: 2, body_id: 2, participant_order: 1 }, event);
        await generator.createApplication({ user_id: 3, body_id: 2, participant_order: 2 }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_body).length).toEqual(2);
        expect(res.body.data.by_body.find((t) => t.type === 1).value).toEqual(1);
        expect(res.body.data.by_body.find((t) => t.type === 2).value).toEqual(2);
    });

    test('should work in a proper way by type', async () => {
        await generator.createApplication(
            { user_id: 1, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 2, participant_type: 'visitor', participant_order: 1 },
            event,
        );
        await generator.createApplication(
            { user_id: 3, participant_type: 'visitor', participant_order: 2 },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_type).length).toEqual(2);
        expect(res.body.data.by_type.find((t) => t.type === null).value).toEqual(1);
        expect(res.body.data.by_type.find((t) => t.type === 'visitor').value).toEqual(2);
    });

    test('should work in a proper way by gender', async () => {
        await generator.createApplication({ user_id: 1, gender: 'male' }, event);
        await generator.createApplication({ user_id: 2, gender: 'male' }, event);
        await generator.createApplication({ user_id: 3, gender: 'female' }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_gender).length).toEqual(2);
        expect(res.body.data.by_gender.find((t) => t.type === 'male').value).toEqual(2);
        expect(res.body.data.by_gender.find((t) => t.type === 'female').value).toEqual(1);
    });

    test('should work in a proper way by meal preference', async () => {
        await generator.createApplication({ user_id: 1, meals: 'Vegetarian' }, event);
        await generator.createApplication({ user_id: 2, meals: 'Meat-eater' }, event);
        await generator.createApplication({ user_id: 3, meals: 'Vegetarian' }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_meal).length).toEqual(2);
        expect(res.body.data.by_meal[0].type).toEqual('Vegetarian');
        expect(res.body.data.by_meal[0].value).toEqual(2);
        expect(res.body.data.by_meal[1].type).toEqual('Meat-eater');
        expect(res.body.data.by_meal[1].value).toEqual(1);
    });

    test('should work in a proper way by number of events visited', async () => {
        await generator.createApplication({ user_id: 1, number_of_events_visited: 0 }, event);
        await generator.createApplication({ user_id: 2, number_of_events_visited: 0 }, event);
        await generator.createApplication({ user_id: 3, number_of_events_visited: 1 }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_number_of_events_visited).length).toEqual(2);
        expect(res.body.data.by_number_of_events_visited.find((t) => t.type === 0).value).toEqual(
            2,
        );
        expect(res.body.data.by_number_of_events_visited.find((t) => t.type === 1).value).toEqual(
            1,
        );
    });

    test('should sort properly by body', async () => {
        await generator.createApplication(
            { user_id: 1, body_id: 1, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 2, body_id: 3, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 3, body_id: 2, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 4, body_id: 2, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 5, body_id: 3, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 6, body_id: 3, participant_type: null, participant_order: null },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(Object.keys(res.body.data.by_body).length).toEqual(3);
        expect(res.body.data.by_body[0].type).toEqual(3); // body_id 3, 3 persons applied
        expect(res.body.data.by_body[1].type).toEqual(2); // body_id 2, 2 persons applied
        expect(res.body.data.by_body[2].type).toEqual(1); // body_id 1, 1 person applied
    });

    test('should sort properly by gender', async () => {
        await generator.createApplication({ user_id: 1, gender: 'male' }, event);
        await generator.createApplication({ user_id: 2, gender: 'other' }, event);
        await generator.createApplication({ user_id: 3, gender: 'male' }, event);
        await generator.createApplication({ user_id: 4, gender: 'female' }, event);
        await generator.createApplication({ user_id: 5, gender: 'female' }, event);
        await generator.createApplication({ user_id: 6, gender: 'female' }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(Object.keys(res.body.data.by_gender).length).toEqual(3);
        expect(res.body.data.by_gender[0].type).toEqual('female'); // female, 3 persons applied
        expect(res.body.data.by_gender[1].type).toEqual('male'); // male, 2 persons applied
        expect(res.body.data.by_gender[2].type).toEqual('other'); // other, 1 person applied
    });

    test('should sort properly by participant type', async () => {
        await generator.createApplication(
            { user_id: 1, participant_type: 'envoy', participant_order: 1 },
            event,
        );
        await generator.createApplication(
            { user_id: 2, participant_type: null, participant_order: null },
            event,
        );
        await generator.createApplication(
            { user_id: 3, participant_type: 'envoy', participant_order: 2 },
            event,
        );
        await generator.createApplication(
            { user_id: 4, participant_type: 'visitor', participant_order: 3 },
            event,
        );
        await generator.createApplication(
            { user_id: 5, participant_type: 'visitor', participant_order: 4 },
            event,
        );
        await generator.createApplication(
            { user_id: 6, participant_type: 'visitor', participant_order: 5 },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(Object.keys(res.body.data.by_type).length).toEqual(3);
        expect(res.body.data.by_type[0].type).toEqual('visitor'); // visitor, 3 persons applied
        expect(res.body.data.by_type[1].type).toEqual('envoy'); // envoy, 2 persons applied
        expect(res.body.data.by_type[2].type).toEqual(null); // no pax type set, 1 person applied
    });

    test('should sort properly by number of events visited', async () => {
        await generator.createApplication({ user_id: 1, number_of_events_visited: 3 }, event);
        await generator.createApplication({ user_id: 2, number_of_events_visited: 1 }, event);
        await generator.createApplication({ user_id: 3, number_of_events_visited: 2 }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');
        expect(Object.keys(res.body.data.by_number_of_events_visited).length).toEqual(3);
        expect(res.body.data.by_number_of_events_visited[0].type).toEqual(1);
        expect(res.body.data.by_number_of_events_visited[1].type).toEqual(2);
        expect(res.body.data.by_number_of_events_visited[2].type).toEqual(3);
    });

    test('should calculate numbers properly if participant list publication is in the past', async () => {
        event = await generator.createEvent({
            application_period_starts: moment().subtract(7, 'months').toDate(),
            application_period_ends: moment().subtract(6, 'months').toDate(),
            board_approve_deadline: moment().subtract(5, 'months').toDate(),
            participants_list_publish_deadline: moment().subtract(4, 'months').toDate(),
        });

        await generator.createApplication({ user_id: 1, status: 'pending' }, event);
        await generator.createApplication({ user_id: 2, status: 'rejected' }, event);
        await generator.createApplication({ user_id: 3, status: 'accepted' }, event);
        await generator.createApplication(
            { user_id: 4, status: 'accepted', confirmed: true },
            event,
        );
        await generator.createApplication(
            { user_id: 5, status: 'accepted', confirmed: true, incoming: true, attended: true },
            event,
        );
        await generator.createApplication(
            {
                user_id: 6,
                status: 'accepted',
                confirmed: true,
                incoming: true,
                attended: true,
                registered: true,
            },
            event,
        );
        await generator.createApplication(
            {
                user_id: 7,
                status: 'accepted',
                confirmed: true,
                incoming: true,
                attended: true,
                registered: true,
                departed: true,
            },
            event,
        );

        // cancelled aplications shouldn't count
        await generator.createApplication(
            { user_id: 8, status: 'pending', cancelled: true },
            event,
        );
        await generator.createApplication(
            { user_id: 9, status: 'rejected', cancelled: true },
            event,
        );
        await generator.createApplication(
            { user_id: 10, status: 'accepted', cancelled: true },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.numbers.total).toEqual(10);
        expect(res.body.data.numbers.rejected).toEqual(1);
        expect(res.body.data.numbers.pending).toEqual(1);
        expect(res.body.data.numbers.accepted).toEqual(5);
        expect(res.body.data.numbers.confirmed).toEqual(4);
        expect(res.body.data.numbers.attended).toEqual(3);
        expect(res.body.data.numbers.registered).toEqual(2);
        expect(res.body.data.numbers.departed).toEqual(1);
        expect(res.body.data.numbers.cancelled).toEqual(3);
    });

    test('should calculate numbers properly if participant list publication is in the future', async () => {
        // For a member: those who manage applications get the statuses.
        mock.mockAll({ mainPermissions: { noPermissions: true } });
        await generator.createApplication({ user_id: 1, status: 'pending' }, event);
        await generator.createApplication({ user_id: 2, status: 'rejected' }, event);
        await generator.createApplication({ user_id: 3, status: 'accepted' }, event);
        await generator.createApplication({ user_id: 4, status: 'accepted' }, event);

        // cancelled aplications shouldn't count
        await generator.createApplication(
            { user_id: 8, status: 'pending', cancelled: true },
            event,
        );
        await generator.createApplication(
            { user_id: 9, status: 'rejected', cancelled: true },
            event,
        );
        await generator.createApplication(
            { user_id: 10, status: 'accepted', cancelled: true },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).not.toHaveProperty('errors');
        expect(res.body).toHaveProperty('data');

        expect(res.body.data.numbers.total).toEqual(7);
        expect(res.body.data.numbers.rejected).toEqual(0);
        expect(res.body.data.numbers.pending).toEqual(4);
        expect(res.body.data.numbers.accepted).toEqual(0);
        expect(res.body.data.numbers.confirmed).toEqual(0);
        expect(res.body.data.numbers.attended).toEqual(0);
        expect(res.body.data.numbers.registered).toEqual(0);
        expect(res.body.data.numbers.departed).toEqual(0);
        expect(res.body.data.numbers.cancelled).toEqual(3);
    });

    test('should calculate real numbers if status was revealed already', async () => {
        await generator.createApplication({ user_id: 1, status: 'pending' }, event);
        await generator.createApplication({ user_id: 2, status: 'rejected' }, event);
        await generator.createApplication({ user_id: 3, status: 'accepted' }, event);
        await generator.createApplication({ user_id: 4, status: 'accepted' }, event);

        await event.update({ application_status_revealed_at: new Date() });

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body.data.numbers.total).toEqual(4);
        expect(res.body.data.numbers.rejected).toEqual(1);
        expect(res.body.data.numbers.pending).toEqual(1);
        expect(res.body.data.numbers.accepted).toEqual(2);
    });

    // The statistics are for every member: there is no permission behind them.
    test('should answer a member without permissions, with numbers only', async () => {
        mock.mockAll({
            mainPermissions: { noPermissions: true },
            approvePermissions: { noPermissions: true },
        });

        await generator.createApplication(
            {
                user_id: 2,
                body_id: 1337,
                gender: 'female',
                meals: 'Vegan',
                participant_type: 'visitor',
                number_of_events_visited: 3,
                first_name: 'Anna',
                last_name: 'Applicant',
            },
            event,
        );
        await generator.createApplication({ user_id: 3, body_id: 1337, cancelled: true }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(Object.keys(res.body.data).sort()).toEqual([
            'by_body',
            'by_date',
            'by_date_cumulative',
            'by_gender',
            'by_meal',
            'by_number_of_events_visited',
            'by_type',
            'numbers',
            'quorum',
        ]);

        expect(res.body.data.numbers).toMatchObject({ total: 2, pending: 1, cancelled: 1 });
        expect(res.body.data.by_body).toEqual([{ type: 1337, value: 1 }]);
        expect(res.body.data.by_gender).toEqual([{ type: 'female', value: 1 }]);
        expect(res.body.data.by_meal).toEqual([{ type: 'Vegan', value: 1 }]);
        expect(res.body.data.by_type).toEqual([{ type: 'visitor', value: 1 }]);
        expect(res.body.data.by_number_of_events_visited).toEqual([{ type: 3, value: 1 }]);
        expect(res.body.data.quorum.body_ids).toEqual([1337]);

        // No names of the applicants.
        expect(JSON.stringify(res.body)).not.toContain('Anna');
        expect(JSON.stringify(res.body)).not.toContain('Applicant');
    });

    test.each([
        'global:manage_incoming:agora',
        'global:manage_juridical:agora',
        'global:manage_applications:epm',
    ])('should answer a holder of %s alone', async (permission) => {
        mock.mockAll({ mainPermissions: { permissions: [permission] } });

        const res = await request({
            path: '/events/' + event.id + '/applications/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.numbers.total).toEqual(0);
    });
});
