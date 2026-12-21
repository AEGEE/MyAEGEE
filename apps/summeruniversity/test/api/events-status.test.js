const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const { Event, Season } = require('../../models');
const { sequelize } = require('../../lib/sequelize');
const config = require('../../config');

const unauthorizedMocks = {
    core: { unauthorized: true },
    mainPermissions: { unauthorized: true },
    approvePermissions: { unauthorized: true },
};

// The organizer (user #1) without any global permissions.
const organizerMocks = { mainPermissions: { noPermissions: true } };

// User #5, not an organizer, without any permissions.
const strangerMocks = { core: { notSuperadmin: true }, mainPermissions: { noPermissions: true } };

// User #5, not an organizer, who can approve regular events.
const approverMocks = {
    core: { notSuperadmin: true },
    mainPermissions: { permissions: ['global:approve_summeruniversity:regular'] },
};

describe('Events status, publication, periods and deletion', () => {
    let mails;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mails = mock.captureMails(mock.mockAll().omsMailerStub);
    });

    afterEach(async () => {
        mock.cleanAll();
        await generator.clearAll();
    });

    const mockAndCapture = (options) => {
        mails = mock.captureMails(mock.mockAll(options).omsMailerStub);
    };

    const put = (event, subpath, body) =>
        request({
            path: '/single/' + event.id + subpath,
            method: 'PUT',
            headers: { 'X-Auth-Token': 'foobar' },
            body,
        });

    describe('PUT /single/:id/status', () => {
        test('should return 401 if the user is not authenticated', async () => {
            mock.mockAll(unauthorizedMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(401);
        });

        test('should return 404 if the event does not exist', async () => {
            const res = await request({
                path: '/single/1337/status',
                method: 'PUT',
                headers: { 'X-Auth-Token': 'foobar' },
                body: { status: 'first approval' },
            });

            expect(res.statusCode).toEqual(404);
        });

        test('should return 403 for a user who cannot change the status', async () => {
            mockAndCapture(strangerMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not allowed to change status.');
            await event.reload();
            expect(event.status).toEqual('first submission');
            expect(mails.length).toEqual(0);
        });

        test('should not allow an organizer to approve their own event', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(403);
        });

        test('should allow an approver to approve a first submission and notify the organizers', async () => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.message).toEqual('Successfully changed approval status');
            await event.reload();
            expect(event.status).toEqual('first approval');
            expect(mails.map((mail) => mail.template)).toEqual([
                'summeruniversity_status_changed.html',
            ]);
            expect(mails[0].parameters.old_status).toEqual('first submission');
        });

        test('should allow an approver to reject a first submission back to first draft', async () => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first draft' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('first draft');
        });

        test('should allow an organizer to submit a first draft and notify SUCT', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({ status: 'first draft', published: 'none' });

            const res = await put(event, '/status', { status: 'first submission' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('first submission');
            expect(mails.map((mail) => mail.template)).toEqual([
                'summeruniversity_status_changed.html',
                'summeruniversity_submitted.html',
            ]);
        });

        test.each([
            ['second submission', 'second approval'],
            ['second submission', 'second draft'],
            ['second approval', 'second submission'],
            ['first approval', 'first submission'],
            ['first approval', 'second submission'],
        ])('should allow an approver to move the event from %s to %s', async (from, to) => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({ status: from, published: 'none' });

            const res = await put(event, '/status', { status: to });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual(to);
        });

        test.each([
            ['first approval', 'first submission', 'minimal'],
            ['second approval', 'second submission', 'full'],
        ])(
            'should unpublish the event when an approver moves it back from %s to %s',
            async (from, to, published) => {
                mockAndCapture(approverMocks);
                const event = await generator.createEvent({ status: from, published });

                const res = await put(event, '/status', { status: to });

                expect(res.statusCode).toEqual(200);
                await event.reload();
                expect(event.status).toEqual(to);
                expect(event.published).toEqual('none');

                const list = await request({
                    path: '/',
                    method: 'GET',
                    headers: { 'X-Auth-Token': 'foobar' },
                });
                expect(list.statusCode).toEqual(200);
                expect(list.body.data.map((e) => e.id)).not.toContain(event.id);
            },
        );

        test('should keep the publication when the event moves forward', async () => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({
                status: 'first approval',
                published: 'minimal',
            });

            const res = await put(event, '/status', { status: 'second submission' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('second submission');
            expect(event.published).toEqual('minimal');
        });

        test('should allow an approver who organizes the event to approve it', async () => {
            mockAndCapture({
                mainPermissions: { permissions: ['global:approve_summeruniversity:regular'] },
            });
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('first approval');
        });

        test('should not allow an invalid transition', async () => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({ status: 'second approval' });

            const res = await put(event, '/status', { status: 'first draft' });

            expect(res.statusCode).toEqual(403);
        });

        test.each([
            ['an unknown status', { status: 'totally approved' }],
            ['an inherited property name', { status: 'constructor' }],
            ['a status that is not a string', { status: 42 }],
            ['no status', {}],
        ])('should return 422 for %s', async (name, body) => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', body);

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            await event.reload();
            expect(event.status).toEqual('first submission');
            expect(mails).toHaveLength(0);
        });

        test('should return 500 and roll back if the mailer fails', async () => {
            mockAndCapture({ ...approverMocks, mailer: { unsuccessfulResponse: true } });
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(500);
            await event.reload();
            expect(event.status).toEqual('first submission');
        });

        test('should return 403 for an approver of another type', async () => {
            mockAndCapture({
                core: { notSuperadmin: true },
                mainPermissions: { permissions: ['global:approve_summeruniversity:pilot'] },
            });
            const event = await generator.createEvent({
                type: 'regular',
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first approval' });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not allowed to change status.');
            await event.reload();
            expect(event.status).toEqual('first submission');
        });

        test('should not allow an organizer to reject their own first submission', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'first submission',
                published: 'none',
            });

            const res = await put(event, '/status', { status: 'first draft' });

            expect(res.statusCode).toEqual(403);
            await event.reload();
            expect(event.status).toEqual('first submission');
        });

        test('should allow an organizer to submit a first approval for the second round and notify SUCT', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'first approval',
                published: 'minimal',
            });

            const res = await put(event, '/status', { status: 'second submission' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('second submission');
            expect(event.published).toEqual('minimal');
            expect(mails.map((mail) => mail.template)).toEqual([
                'summeruniversity_status_changed.html',
                'summeruniversity_submitted.html',
            ]);
        });

        test('should allow an organizer to submit a second draft', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'second draft',
                published: 'minimal',
            });

            const res = await put(event, '/status', { status: 'second submission' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('second submission');
        });

        test('should allow an approver who is not an organizer to submit a first draft', async () => {
            mockAndCapture(approverMocks);
            const event = await generator.createEvent({ status: 'first draft', published: 'none' });

            const res = await put(event, '/status', { status: 'first submission' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.status).toEqual('first submission');
        });

        test('should return 403 for a stranger submitting a first draft', async () => {
            mockAndCapture(strangerMocks);
            const event = await generator.createEvent({ status: 'first draft', published: 'none' });

            const res = await put(event, '/status', { status: 'first submission' });

            expect(res.statusCode).toEqual(403);
            await event.reload();
            expect(event.status).toEqual('first draft');
        });
    });

    describe('PUT /single/:id/published', () => {
        test('should return 401 if the user is not authenticated', async () => {
            mock.mockAll(unauthorizedMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/published', { published: 'none' });

            expect(res.statusCode).toEqual(401);
        });

        test('should return 403 for an organizer without manage permissions', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/published', { published: 'none' });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not allowed to set the publication.');
        });

        test('should return 403 if the user can only manage other types', async () => {
            mockAndCapture({
                core: { notSuperadmin: true },
                mainPermissions: { permissions: ['global:manage_summeruniversity:pilot'] },
            });
            const event = await generator.createEvent({ type: 'regular' });

            const res = await put(event, '/published', { published: 'none' });

            expect(res.statusCode).toEqual(403);
        });

        test('should return 400 on an invalid publication value', async () => {
            const event = await generator.createEvent();

            const res = await put(event, '/published', { published: 'everywhere' });

            expect(res.statusCode).toEqual(400);
            expect(res.body.message).toEqual('The wanted event publication status is not valid.');
        });

        test.each(['first draft', 'first submission'])(
            'should not allow a minimal publication for %s',
            async (status) => {
                const event = await generator.createEvent({ status, published: 'none' });

                const res = await put(event, '/published', { published: 'minimal' });

                expect(res.statusCode).toEqual(403);
                expect(res.body.message).toEqual(
                    'This event status does not allow a minimal publication',
                );
            },
        );

        test('should not allow a full publication before second approval', async () => {
            const event = await generator.createEvent({
                status: 'second submission',
                published: 'minimal',
            });

            const res = await put(event, '/published', { published: 'full' });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('This event status does not allow a full publication');
        });

        test('should allow a minimal publication after first approval', async () => {
            const event = await generator.createEvent({
                status: 'first approval',
                published: 'none',
            });

            const res = await put(event, '/published', { published: 'minimal' });

            expect(res.statusCode).toEqual(200);
            expect(res.body.message).toEqual('Successfully changed publication status');
            await event.reload();
            expect(event.published).toEqual('minimal');
        });

        test('should allow a full publication in second approval', async () => {
            const event = await generator.createEvent({
                status: 'second approval',
                published: 'minimal',
            });

            const res = await put(event, '/published', { published: 'full' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.published).toEqual('full');
        });

        test('should always allow unpublishing', async () => {
            const event = await generator.createEvent({
                status: 'first draft',
                published: 'minimal',
            });

            const res = await put(event, '/published', { published: 'none' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.published).toEqual('none');
        });

        test.each(['second draft', 'second submission'])(
            'should allow a minimal publication for %s',
            async (status) => {
                const event = await generator.createEvent({ status, published: 'none' });

                const res = await put(event, '/published', { published: 'minimal' });

                expect(res.statusCode).toEqual(200);
                await event.reload();
                expect(event.published).toEqual('minimal');
            },
        );

        test('should allow publishing a deleted event (the deleted flag is not checked)', async () => {
            const event = await generator.createEvent({
                status: 'second approval',
                published: 'none',
                deleted: true,
            });

            const res = await put(event, '/published', { published: 'full' });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.published).toEqual('full');
            expect(event.deleted).toEqual(true);
        });
    });

    describe('PUT /single/:id/application_period', () => {
        test('should return 401 if the user is not authenticated', async () => {
            mock.mockAll(unauthorizedMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/application_period', {});

            expect(res.statusCode).toEqual(401);
        });

        test('should return 403 for an organizer without manage permissions', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(10),
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not allowed to set the application period.');
        });

        test('should return 403 if the event is not fully published', async () => {
            const event = await generator.createEvent({
                status: 'first approval',
                published: 'minimal',
            });

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(10),
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual(
                'This event status does not allow changing the application period',
            );
        });

        test('should set the application period', async () => {
            const event = await generator.createEvent();
            const applicationStarts = generator.daysFromNow(2);
            const applicationEnds = generator.daysFromNow(12);

            const res = await put(event, '/application_period', {
                application_starts: applicationStarts,
                application_ends: applicationEnds,
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.message).toEqual('Successfully changed application period');
            expect(new Date(res.body.data.application_starts).toISOString()).toEqual(
                applicationStarts.toISOString(),
            );
            expect(new Date(res.body.data.application_ends).toISOString()).toEqual(
                applicationEnds.toISOString(),
            );
            expect(res.body.data.application_status).toEqual('closed');
        });

        test('should default the application start to now', async () => {
            const event = await generator.createEvent({
                application_starts: generator.daysFromNow(5),
                application_ends: generator.daysFromNow(10),
            });
            const before = Date.now();

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(20),
            });

            expect(res.statusCode).toEqual(200);
            expect(new Date(res.body.data.application_starts).getTime()).toBeGreaterThanOrEqual(
                before - 1000,
            );
            expect(new Date(res.body.data.application_starts).getTime()).toBeLessThanOrEqual(
                Date.now() + 1000,
            );
            expect(res.body.data.application_status).toEqual('open');
        });

        test('should return 422 if the application period ends after the event starts', async () => {
            const event = await generator.createEvent({ starts: generator.daysFromNow(60) });

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(70),
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.application_ends).toEqual([
                'Application period cannot end before or at the same time the event starts.',
            ]);
        });

        test.each([
            ['application_starts', 'Event application starts date should be valid.'],
            ['application_ends', 'Event application end date should be valid.'],
        ])('should return 422 if %s is not a date', async (field, message) => {
            const event = await generator.createEvent();

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(10),
                [field]: 'garbage',
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors[field]).toEqual([message]);
        });

        test('should return 422 if the application period ends before it starts', async () => {
            const event = await generator.createEvent();

            const res = await put(event, '/application_period', {
                application_starts: generator.daysFromNow(10),
                application_ends: generator.daysFromNow(5),
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('application_starts');
        });

        test('should keep the application end if only the start is given', async () => {
            const applicationEnds = generator.daysFromNow(30);
            const event = await generator.createEvent({
                application_starts: generator.daysFromNow(-1),
                application_ends: applicationEnds,
            });

            const res = await put(event, '/application_period', {
                application_starts: generator.daysFromNow(1),
            });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.application_ends.toISOString()).toEqual(applicationEnds.toISOString());
        });

        test('should return 422 if the application end is not a date', async () => {
            const event = await generator.createEvent();

            const res = await put(event, '/application_period', { application_ends: 'not-a-date' });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('application_ends');
        });

        test('should return 403 if the user can only manage other types', async () => {
            mockAndCapture({
                core: { notSuperadmin: true },
                mainPermissions: { permissions: ['global:manage_summeruniversity:pilot'] },
            });
            const event = await generator.createEvent({ type: 'regular' });

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(10),
            });

            expect(res.statusCode).toEqual(403);
        });

        test('should not check the application period against the season', async () => {
            const event = await generator.createEvent({ season: 2026 });
            await Season.update(
                {
                    application_period_starts: generator.daysFromNow(-10),
                    application_period_ends: generator.daysFromNow(1),
                },
                { where: { year: 2026 } },
            );

            const res = await put(event, '/application_period', {
                application_ends: generator.daysFromNow(20),
            });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.application_ends.getTime()).toBeGreaterThan(
                generator.daysFromNow(19).getTime(),
            );
        });
    });

    describe('PUT /single/:id/open_call', () => {
        test('should return 401 if the user is not authenticated', async () => {
            mock.mockAll(unauthorizedMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(401);
        });

        test('should return 403 for a stranger', async () => {
            mockAndCapture(strangerMocks);
            const event = await generator.createEvent();

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not allowed to change the open call period.');
        });

        test('should return 403 if the event is not fully published', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'first approval',
                published: 'minimal',
            });

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual(
                'This event publication does not allow changing the open call period',
            );
        });

        test('should allow an organizer to open the call', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({ max_participants: 20 });

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(200);
            expect(res.body.message).toEqual('Successfully changed open call period');
            await event.reload();
            expect(event.open_call).toEqual(true);
            expect(event.max_participants).toEqual(20);
        });

        test('should let an organizer change max_participants and open the call after second approval', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                status: 'second approval',
                published: 'full',
                max_participants: 20,
            });

            const res = await put(event, '/open_call', { open_call: true, max_participants: 30 });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(true);
            expect(event.max_participants).toEqual(30);
        });

        test('should only update open_call if max_participants is not given', async () => {
            const event = await generator.createEvent({ max_participants: 20 });

            const res = await put(event, '/open_call', {
                open_call: true,
                name: 'Should be ignored',
            });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.name).not.toEqual('Should be ignored');
        });

        test('should update max_participants and recount the accepted participants', async () => {
            const event = await generator.createEvent({
                max_participants: 20,
                accepted_participants: 0,
            });
            await generator.createApplication(event, { user_id: 10, status: 'accepted' });
            await generator.createApplication(event, { user_id: 11, status: 'accepted' });
            await generator.createApplication(event, {
                user_id: 12,
                status: 'accepted',
                cancelled: true,
            });
            await generator.createApplication(event, { user_id: 13, status: 'pending' });

            const res = await put(event, '/open_call', { open_call: true, max_participants: 30 });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.max_participants).toEqual(30);
            expect(event.accepted_participants).toEqual(2);
            expect(event.available_spots).toEqual(28);
            expect(event.open_call).toEqual(true);
        });

        test('should not open the call if no spots would be left', async () => {
            const event = await generator.createEvent({ max_participants: 5, open_call: false });
            await generator.createApplication(event, { user_id: 10, status: 'accepted' });

            const res = await put(event, '/open_call', { open_call: true, max_participants: 1 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.open_call).toEqual([
                'The open call needs a free spot: max_participants should be more than the 1 accepted participants.',
            ]);
            await event.reload();
            expect(event.max_participants).toEqual(5);
            expect(event.open_call).toEqual(false);
        });

        test('should not open the call with the stored maximum if no spots are left', async () => {
            const event = await generator.createEvent({ max_participants: 1, open_call: false });
            await generator.createApplication(event, { user_id: 10, status: 'accepted' });

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('open_call');
            await event.reload();
            expect(event.open_call).toEqual(false);
        });

        test('should leave a negative max_participants to the model validation', async () => {
            const event = await generator.createEvent({ max_participants: 5, open_call: false });

            const res = await put(event, '/open_call', { open_call: true, max_participants: -1 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('max_participants');
            expect(res.body.errors).not.toHaveProperty('open_call');
        });

        test('should lower max_participants under the accepted count when closing the call', async () => {
            const event = await generator.createEvent({ max_participants: 5, open_call: true });
            await generator.createApplication(event, { user_id: 10, status: 'accepted' });
            await generator.createApplication(event, { user_id: 11, status: 'accepted' });

            const res = await put(event, '/open_call', { open_call: false, max_participants: 1 });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.max_participants).toEqual(1);
            expect(event.open_call).toEqual(false);
        });

        test('should keep the open call if there is no max_participants', async () => {
            const event = await generator.createEvent({
                max_participants: null,
                accepted_participants: null,
            });

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(true);
        });

        test('should allow closing the call', async () => {
            const event = await generator.createEvent({ open_call: true });

            const res = await put(event, '/open_call', { open_call: false });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(false);
        });

        // Sequelize would read "true" and 1 as true, past the free-spot check.
        test.each([
            ['the text "true"', 'true'],
            ['the number 1', 1],
            ['the text "false"', 'false'],
            ['the number 0', 0],
            ['null', null],
        ])('should return 422 and change nothing for open_call as %s', async (_name, value) => {
            const event = await generator.createEvent({ max_participants: 1, open_call: false });
            await generator.createApplication(event, { user_id: 10, status: 'accepted' });

            const res = await put(event, '/open_call', { open_call: value, max_participants: 3 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.open_call).toEqual(['The value should be true or false.']);
            expect(res.body.message).toEqual('The value should be true or false.');
            await event.reload();
            expect(event.open_call).toEqual(false);
            expect(event.max_participants).toEqual(1);
        });

        test('should answer 503 and change nothing while another change holds the event', async () => {
            const event = await generator.createEvent({ open_call: false });
            const lockTimeout = config.lock_timeout;
            config.lock_timeout = 100;

            const t = await sequelize.transaction();
            try {
                await Event.findByPk(event.id, { transaction: t, lock: t.LOCK.UPDATE });

                const res = await put(event, '/open_call', { open_call: true });

                expect(res.statusCode).toEqual(503);
                expect(res.body.message).toEqual(
                    'Another change to this event is in progress. Please try again.',
                );
            } finally {
                await t.rollback();
                config.lock_timeout = lockTimeout;
            }

            await event.reload();
            expect(event.open_call).toEqual(false);
        });

        test('should return 422 if max_participants is negative', async () => {
            const event = await generator.createEvent({ max_participants: 20 });

            const res = await put(event, '/open_call', { open_call: true, max_participants: -1 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.max_participants).toEqual([
                'Max amount of participants cannot be negative',
            ]);
            await event.reload();
            expect(event.max_participants).toEqual(20);
            expect(event.open_call).toEqual(false);
        });

        test('should ignore max_participants 0 and only change open_call', async () => {
            const event = await generator.createEvent({ max_participants: 20 });

            const res = await put(event, '/open_call', { open_call: true, max_participants: 0 });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.max_participants).toEqual(20);
            expect(event.open_call).toEqual(true);
        });

        test('should return 422 and change nothing without open_call', async () => {
            const event = await generator.createEvent({ max_participants: 1, open_call: false });

            const res = await put(event, '/open_call', { max_participants: 3 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.open_call).toEqual(['The value should be true or false.']);
            await event.reload();
            expect(event.max_participants).toEqual(1);
        });

        test('should let an organizer open the call after the event started', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent({
                starts: generator.daysFromNow(-2),
                ends: generator.daysFromNow(5),
                application_starts: generator.daysFromNow(-20),
                application_ends: generator.daysFromNow(-10),
            });

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(true);
            expect(event.application_status).toEqual('open');
        });

        test('should allow a manager who is not an organizer', async () => {
            mockAndCapture({
                core: { notSuperadmin: true },
                mainPermissions: { permissions: ['global:manage_summeruniversity:regular'] },
            });
            const event = await generator.createEvent();

            const res = await put(event, '/open_call', { open_call: true });

            expect(res.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(true);
        });
    });

    describe('DELETE /single/:id', () => {
        test('should return 401 if the user is not authenticated', async () => {
            mock.mockAll(unauthorizedMocks);
            const event = await generator.createEvent();

            const res = await request({
                path: '/single/' + event.id,
                method: 'DELETE',
                headers: { 'X-Auth-Token': 'foobar' },
            });

            expect(res.statusCode).toEqual(401);
        });

        test('should return 404 if the event does not exist', async () => {
            const res = await request({
                path: '/single/1337',
                method: 'DELETE',
                headers: { 'X-Auth-Token': 'foobar' },
            });

            expect(res.statusCode).toEqual(404);
        });

        test('should return 403 for an organizer without manage permissions', async () => {
            mockAndCapture(organizerMocks);
            const event = await generator.createEvent();

            const res = await request({
                path: '/single/' + event.id,
                method: 'DELETE',
                headers: { 'X-Auth-Token': 'foobar' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('You are not permitted to delete this event.');
            await event.reload();
            expect(event.deleted).toEqual(false);
        });

        test('should soft-delete the event for a manager', async () => {
            const event = await generator.createEvent();

            const res = await request({
                path: '/single/' + event.id,
                method: 'DELETE',
                headers: { 'X-Auth-Token': 'foobar' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.message).toEqual('Event successfully deleted');

            const dbEvent = await Event.findByPk(event.id);
            expect(dbEvent).not.toEqual(null);
            expect(dbEvent.deleted).toEqual(true);

            const listRes = await request({
                path: '/',
                method: 'GET',
                headers: { 'X-Auth-Token': 'foobar' },
            });
            expect(listRes.body.data).toEqual([]);
        });
    });
});
