const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const { Event } = require('../../models');
const user = require('../assets/oms-core-valid.json').data;
const callers = require('../scripts/callers');

describe('Events status change', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    const putStatus = (id, status) =>
        request({
            path: '/single/' + id + '/status',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'PUT',
            body: { status },
        });

    it('should not include deleted or published events in approvable events', async () => {
        await generator.createEvent({ status: 'draft', deleted: true });
        await generator.createEvent({ status: 'published' });

        const res = await request({
            path: '/mine/approvable',
            headers: { 'X-Auth-Token': 'foobar' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toEqual([]);
    });

    it('should include only the types the user may approve in approvable events', async () => {
        callers.asMember(['global:approve_event:nwm']);
        const nwm = await generator.createEvent({ status: 'submitted', type: 'nwm' });
        await generator.createEvent({ status: 'submitted', type: 'training' });

        const res = await request({
            path: '/mine/approvable',
            headers: { 'X-Auth-Token': 'foobar' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.map((e) => e.id)).toEqual([nwm.id]);
    });

    it('should not let an approver of another type publish an event', async () => {
        callers.asMember(['global:approve_event:training']);
        const event = await generator.createEvent({ status: 'submitted', type: 'nwm' });

        const res = await putStatus(event.id, 'published');

        expect(res.statusCode).toEqual(403);
        expect((await Event.findByPk(event.id)).status).toEqual('submitted');
    });

    it('should let an approver of the type publish an event', async () => {
        callers.asMember(['global:approve_event:nwm']);
        const event = await generator.createEvent({ status: 'submitted', type: 'nwm' });

        const res = await putStatus(event.id, 'published');

        expect(res.statusCode).toEqual(200);
        expect((await Event.findByPk(event.id)).status).toEqual('published');
    });

    it('should not allow a change to the same status', async () => {
        const event = await generator.createEvent({ status: 'submitted' });

        const res = await putStatus(event.id, 'submitted');

        expect(res.statusCode).toEqual(403);
    });

    it('should set a new publication date when an event is published again', async () => {
        const firstPublication = new Date('2020-01-01T00:00:00Z');
        const event = await generator.createEvent({
            status: 'published',
            publication_date: firstPublication,
        });

        expect((await putStatus(event.id, 'submitted')).statusCode).toEqual(200);
        expect((await Event.findByPk(event.id)).publication_date).toEqual(firstPublication);
        expect((await putStatus(event.id, 'published')).statusCode).toEqual(200);

        expect((await Event.findByPk(event.id)).publication_date.getTime()).toBeGreaterThan(
            firstPublication.getTime(),
        );
    });

    it('should mail the organizers the old status on every change', async () => {
        const mails = mock.captureMails(mock.mockAll().omsMailerStub);
        const event = await generator.createEvent({ status: 'submitted' });

        const res = await putStatus(event.id, 'draft');

        expect(res.statusCode).toEqual(200);
        expect(mails).toHaveLength(1);
        expect(mails[0].template).toEqual('events_status_changed.html');
        expect(mails[0].to).toEqual([user.notification_email]);
        expect(mails[0].parameters.old_status).toEqual('submitted');
        expect(mails[0].parameters.event.status).toEqual('draft');
    });

    it('should let an online event without a budget be submitted', async () => {
        const event = await generator.createEvent({
            status: 'draft',
            method: 'online',
            budget: null,
        });

        const res = await putStatus(event.id, 'submitted');

        expect(res.statusCode).toEqual(200);
    });

    it('should include the event that can be changed in approvable events', async () => {
        const event = await generator.createEvent({
            status: 'draft',
        });

        const res = await request({
            path: '/mine/approvable',
            headers: { 'X-Auth-Token': 'foobar' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.length).toEqual(1);
        expect(res.body.data[0].id).toEqual(event.id);
    });

    it('should not include the event that cannot be changed in approvable events', async () => {
        mock.mockAll({ mainPermissions: { noPermissions: true } });

        await generator.createEvent({
            status: 'draft',
        });

        const res = await request({
            path: '/mine/approvable',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'GET',
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.success).toEqual(true);
        expect(res.body.data.length).toEqual(0);
    });

    describe('draft -> submitted', () => {
        it('should work for LOs', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'draft',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).toEqual('submitted');
        });

        it('should work for those with permissions', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).toEqual('submitted');
        });

        it('should not work otherwise', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'draft',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('submitted');
        });

        it('should notify events approval and NetCom when an NWM is submitted', async () => {
            const { omsMailerStub } = mock.mockAll();
            const mails = mock.captureMails(omsMailerStub);
            const event = await generator.createEvent({ status: 'draft', type: 'nwm' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            const submitted = mails.filter((mail) => mail.subject === 'A new event was submitted.');
            expect(submitted.length).toEqual(1);
            expect(submitted[0].to).toEqual(['events-approval@aegee.eu', 'netcom@aegee.eu']);
        });

        it('should only notify events approval when another event type is submitted', async () => {
            const { omsMailerStub } = mock.mockAll();
            const mails = mock.captureMails(omsMailerStub);
            const event = await generator.createEvent({ status: 'draft', type: 'training' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            const submitted = mails.filter((mail) => mail.subject === 'A new event was submitted.');
            expect(submitted.length).toEqual(1);
            expect(submitted[0].to).toEqual(['events-approval@aegee.eu']);
        });

        it('should not set the publication date', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.publication_date).toBeNull();
        });
    });

    describe('draft -> published', () => {
        it('should not work whatsoever', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'published' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('published');
        });
    });

    describe('submitted -> published', () => {
        it('should not work for LOs', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'published' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('published');
        });

        it('should work for those with permissions', async () => {
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'published' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).toEqual('published');
        });

        it('should not work otherwise', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'published' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('published');
        });

        it('should set the publication date', async () => {
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'published' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.publication_date).not.toBeNull();
        });
    });

    describe('submitted -> draft', () => {
        it('should not work for LOs', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'draft' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('draft');
        });

        it('should work for those with permissions', async () => {
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'draft' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).toEqual('draft');
        });

        it('should not work otherwise', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'submitted',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'draft' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('draft');
        });
    });

    describe('published -> submitted', () => {
        it('should not work for LOs', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'published',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('submitted');
        });

        it('should work for those with permissions', async () => {
            const event = await generator.createEvent({
                status: 'published',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).toEqual('submitted');
        });

        it('should not work otherwise', async () => {
            mock.mockAll({ mainPermissions: { noPermissions: true } });
            const event = await generator.createEvent({
                status: 'published',
                organizers: [{ user_id: 1337, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('submitted');
        });
    });

    describe('published -> draft', () => {
        it('should not work whatsoever', async () => {
            const event = await generator.createEvent({
                status: 'published',
                organizers: [{ user_id: user.id, first_name: 'test', last_name: 'test' }],
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'draft' },
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');

            const eventFromDb = await Event.findByPk(event.id);
            expect(eventFromDb.status).not.toEqual('draft');
        });
    });

    describe('setting approval fields', () => {
        it('should not allow changing status from draft if budget is null', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                budget: null,
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('errors');
            expect(res.body.errors).toHaveProperty('is_budget_set');
        });

        it('should not allow changing status from draft if budget is empty', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                budget: '\t\t\t   \t \t',
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('errors');
            expect(res.body.errors).toHaveProperty('is_budget_set');
        });

        it('should not allow changing status from draft if programme is null', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                programme: null,
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('errors');
            expect(res.body.errors).toHaveProperty('is_programme_set');
        });

        it('should not allow changing status from draft if programme is empty', async () => {
            const event = await generator.createEvent({
                status: 'draft',
                programme: '\t\t\t   \t \t',
            });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('errors');
            expect(res.body.errors).toHaveProperty('is_programme_set');
        });
    });

    describe('if mailer fails', () => {
        it('should return 500 if mailer returns net error', async () => {
            mock.mockAll({ mailer: { netError: true } });

            const event = await generator.createEvent({ status: 'draft' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(500);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');
        });

        it('should return 500 if mailer returns bad response', async () => {
            mock.mockAll({ mailer: { badResponse: true } });

            const event = await generator.createEvent({ status: 'draft' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(500);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');
        });

        it('should return 500 if mailer returns unsuccessful response', async () => {
            mock.mockAll({ mailer: { unsuccessfulResponse: true } });

            const event = await generator.createEvent({ status: 'draft' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'PUT',
                body: { status: 'submitted' },
            });

            expect(res.statusCode).toEqual(500);
            expect(res.body.success).toEqual(false);
            expect(res.body).toHaveProperty('message');
        });
    });
    describe('invalid status values', () => {
        test.each([
            ['an unknown status', { status: 'foo' }],
            ['an inherited property name', { status: 'constructor' }],
            ['a status that is not a string', { status: 123 }],
            ['no status', {}],
        ])('should return 422 for %s', async (name, body) => {
            const mails = mock.captureMails(mock.mockAll().omsMailerStub);
            const event = await generator.createEvent({ status: 'submitted' });

            const res = await request({
                path: '/single/' + event.id + '/status',
                method: 'PUT',
                headers: { 'X-Auth-Token': 'foobar' },
                body,
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);

            await event.reload();
            expect(event.status).toEqual('submitted');
            expect(mails).toHaveLength(0);
        });
    });
});
