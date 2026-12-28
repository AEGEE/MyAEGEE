const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const regularUser = require('../assets/core-valid.json').data;
const bodies = require('../assets/core-bodies.json').data;
const mails = require('../assets/core-notification-mails.json').data;

describe('Export Delegates JC', () => {
    let event;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mock.mockAll();
        event = await generator.createEvent({ applications: [], type: 'agora' });
    });

    afterEach(async () => {
        await generator.clearAll();
        mock.cleanAll();
    });

    test('should return nothing if no applications', async () => {
        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        const body = res.body.split('\n').filter((l) => l.length > 0);
        expect(body.length).toEqual(0);
    });

    test('should return nothing if only cancelled, not accepted or non-delegate applications', async () => {
        await generator.createApplication(
            { cancelled: true, status: 'accepted', user_id: 1 },
            event,
        );
        await generator.createApplication(
            { cancelled: false, status: 'rejected', user_id: 2 },
            event,
        );
        await generator.createApplication(
            { cancelled: false, status: 'accepted', participant_type: 'visitor', user_id: 3 },
            event,
        );
        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        const body = res.body.split('\n').filter((l) => l.length > 0);
        expect(body.length).toEqual(0);
    });

    test('should return the application if it is not cancelled, accepted and a delegate', async () => {
        await generator.createApplication(
            {
                user_id: regularUser.id,
                status: 'accepted',
                participant_type: 'delegate',
                body_id: 34,
            },
            event,
        );
        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        const body = res.body.split('\n').filter((l) => l.length > 0);
        expect(body.length).toEqual(1);
    });

    test('should return 403 if no permissions', async () => {
        mock.mockAll({ mainPermissions: { noPermissions: true } });
        await generator.createApplication({ user_id: regularUser.id }, event);

        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(403);
    });

    test('should replace every character of a name that is not a letter, a dash or a space', async () => {
        const application = await generator.createApplication(
            {
                user_id: regularUser.id,
                status: 'accepted',
                participant_type: 'delegate',
                body_id: regularUser.bodies[0].id,
                first_name: 'Zoë-Añna; [x]',
                last_name: "O'Neil_^`\\ Jr",
            },
            event,
        );

        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);

        const lines = res.body.split('\n').filter((l) => l.length > 0);
        expect(lines.length).toEqual(1);
        // Six fields, whatever the name holds.
        expect(lines[0].split(';')).toEqual([
            application.statutory_id,
            mails.find((mail) => mail.id === regularUser.id).notification_email,
            'Zo?-A?na? ?x?',
            'O?Neil???? Jr',
            bodies.find((body) => body.id === regularUser.bodies[0].id).code,
            'delegate',
        ]);
    });

    test('should name the file after the moment of the export', async () => {
        const res = await request({
            path: '/events/' + event.id + '/applications/export/delegates_jc',
            method: 'GET',
            responseType: 'text',
            headers: { 'X-Auth-Token': 'blablabla' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.headers['content-type']).toMatch(/^text\/csv/);
        expect(res.headers['content-disposition']).toMatch(
            /^attachment; filename=delegates_jc_\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\.csv$/,
        );
    });

    describe('who may export', () => {
        // Unlike the list and the flags of the Juridical Commission, this export is not open
        // to those who only manage the applications.
        test.each([
            ['global:manage_juridical:agora', 200],
            ['global:manage_applications:agora', 403],
            ['global:manage_incoming:agora', 403],
            ['global:update_memberslist_status:agora', 403],
            ['global:approve_members:agora', 403],
            ['global:manage_juridical:epm', 403],
        ])('%s alone answers %i on an Agora', async (permission, status) => {
            mock.mockAll({ mainPermissions: { permissions: [permission] } });

            const agora = await generator.createEvent({ type: 'agora', applications: [] });
            const application = await generator.createApplication(
                {
                    user_id: 2,
                    status: 'accepted',
                    participant_type: 'delegate',
                    body_id: 34,
                    first_name: 'Anna',
                    last_name: 'Applicant',
                },
                agora,
            );

            const res = await request({
                path: '/events/' + agora.id + '/applications/export/delegates_jc',
                method: 'GET',
                responseType: 'text',
                headers: { 'X-Auth-Token': 'blablabla' },
            });

            expect(res.statusCode).toEqual(status);

            if (status === 200) {
                expect(res.body).toEqual(
                    [
                        application.statutory_id,
                        'test@example.com',
                        'Anna',
                        'Applicant',
                        'ALC',
                        'delegate',
                    ].join(';'),
                );
            } else {
                // No delegate in the refusal.
                expect(JSON.parse(res.body).success).toEqual(false);
                expect(res.body).not.toContain('Anna');
            }
        });
    });
});
