const moment = require('moment');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const { Event } = require('../../models');
const user = require('../assets/oms-core-valid.json').data;
const callers = require('../scripts/callers');

describe('Events creation', () => {
    beforeEach(async () => {
        mock.mockAll();
        await startServer();
    });

    afterEach(async () => {
        await stopServer();
        mock.cleanAll();

        await generator.clearAll();
    });

    // A valid in-person event created by the superadmin of mockAll().
    const validEvent = (fields = {}) => ({
        name: 'Develop Yourself 4',
        description: 'Test',
        application_starts: '2017-12-03 15:00',
        application_ends: '2017-12-05 15:00',
        starts: '2017-12-11 15:00',
        ends: '2017-12-14 12:00',
        type: 'cultural',
        organizing_bodies: [{ body_id: user.bodies[0].id }],
        organizers: [{ user_id: user.id }],
        accommodation_type: 'ritz hotel',
        ...fields,
    });
    const createEvent = (body) =>
        request({ path: '/', headers: { 'X-Auth-Token': 'foobar' }, method: 'POST', body });

    // Without a list of organizing bodies the organizers are not rebuilt from core, so the
    // model checks the organizers as sent.
    test.each([
        ['an organizer that is not an object', ['someone'], 'Organizer is malformed.'],
        ['a user_id that is not a number', [{ user_id: 'someone' }], 'user_id is malformed.'],
        [
            'a comment that is not a text',
            [{ user_id: 2, first_name: 'A', last_name: 'B', comment: 5 }],
            'comment is malformed.',
        ],
    ])(
        'should return 422 for %s when the organizing bodies are not a list',
        async (_name, others, message) => {
            const before = await Event.count();
            const self = {
                user_id: user.id,
                first_name: user.first_name,
                last_name: user.last_name,
            };

            const res = await createEvent(
                validEvent({ organizing_bodies: 'garbage', organizers: [self, ...others] }),
            );

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors.organizers).toEqual([message]);
            expect(await Event.count()).toEqual(before);
        },
    );

    it('should return 422 if the creator is the only organizer and not a member of an organizing body', async () => {
        callers.asMember(['global:create:event'], {
            member: { bodies: [{ id: 9, name: 'Another body' }] },
        });
        const before = await Event.count();

        const res = await createEvent(validEvent({ organizers: [{ user_id: callers.member.id }] }));

        expect(res.statusCode).toEqual(422);
        expect(res.body.errors).toHaveProperty('organizers');
        expect(await Event.count()).toEqual(before);
    });

    it('should let a member with create:event create an event of a body they belong to', async () => {
        callers.asMember(['global:create:event'], {
            member: { bodies: [{ id: user.bodies[0].id, name: 'Organizing body' }] },
        });

        const res = await createEvent(validEvent({ organizers: [{ user_id: callers.member.id }] }));

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.organizers.map((o) => o.user_id)).toEqual([callers.member.id]);
    });

    it('should ignore id, image, status, deleted and is_european_event on / POST', async () => {
        const res = await createEvent(
            validEvent({
                id: 999,
                image: 'image.png',
                status: 'published',
                deleted: true,
                is_european_event: false,
            }),
        );

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.id).not.toEqual(999);
        expect(res.body.data.image).toEqual(null);
        expect(res.body.data.status).toEqual('draft');
        expect(res.body.data.deleted).toEqual(false);
        expect(res.body.data.is_european_event).toEqual(true);
    });

    it('should not keep the event if a mail cannot be sent', async () => {
        mock.mockAll({ mailer: { netError: true } });
        const before = await Event.count();

        const res = await createEvent(validEvent());

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(await Event.count()).toEqual(before);
    });

    it('should mail the organizers the creation notice and the safe space information', async () => {
        const mails = mock.captureMails(mock.mockAll().omsMailerStub);

        const res = await createEvent(validEvent());

        expect(res.statusCode).toEqual(201);
        expect(mails.map((mail) => mail.template)).toEqual([
            'events_event_created.html',
            'events_spc_info.html',
        ]);
        expect(mails[0].to).toEqual([user.notification_email]);
        expect(mails[0].parameters.event.id).toEqual(res.body.data.id);
        expect(mails[1].to).toEqual([user.notification_email]);
        expect(mails[1].cc).toEqual('safe.person@aegee.eu');
        expect(mails[1].reply_to).toEqual('safe.person@aegee.eu');
    });

    it('should never make an online event European', async () => {
        const res = await createEvent(
            validEvent({ method: 'online', accommodation_type: undefined }),
        );

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.is_european_event).toEqual(false);
    });

    it('should store 0 for an unset fee and meals per day of an in-person event', async () => {
        const res = await createEvent(validEvent({ fee: null, meals_per_day: null }));

        expect(res.statusCode).toEqual(201);
        expect(Number(res.body.data.fee)).toEqual(0);
        expect(res.body.data.meals_per_day).toEqual(0);
    });

    test.each(['name', 'url', 'accommodation_type'])(
        'should return 422 if %s is longer than its column',
        async (field) => {
            const res = await createEvent(validEvent({ [field]: 'a'.repeat(256) }));

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty(field);
        },
    );

    it('should accept a name of 255 characters', async () => {
        const res = await createEvent(validEvent({ name: 'a'.repeat(255) }));

        expect(res.statusCode).toEqual(201);
    });

    it('should answer with the stored values, not the ones sent', async () => {
        const res = await createEvent(validEvent({ max_participants: '7', meals_per_day: '2' }));

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.max_participants).toEqual(7);
        expect(res.body.data.meals_per_day).toEqual(2);
    });

    test.each(['first_name', 'last_name'])(
        'should return 422 if core has no %s for an organizer',
        async (field) => {
            callers.withMember(mock.mockAll(), { [field]: '' });
            const before = await Event.count();

            const res = await createEvent(validEvent());

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('organizers');
            expect(await Event.count()).toEqual(before);
        },
    );

    it('should store the URL in lower case without spaces', async () => {
        const res = await createEvent(validEvent({ url: ' My-Event ' }));

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.url).toEqual('my-event');
    });

    test.each([
        ['starts', 'not a date'],
        ['optional_fee', -1],
        ['max_participants', -1],
        ['vegetarian', 'yes'],
        ['method', 'hybrid'],
        ['type', 'statutory'],
    ])('should return 422 if %s is %p', async (field, value) => {
        const res = await createEvent(validEvent({ [field]: value }));

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body.errors).toHaveProperty(field);
    });

    it('should create a new event on minimal sane / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Develop Yourself 4',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(201);

        expect(res.body.success).toEqual(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('name');
        expect(res.body.data).toHaveProperty('application_starts');
        expect(res.body.data).toHaveProperty('application_ends');
        expect(res.body.data).toHaveProperty('starts');
        expect(res.body.data).toHaveProperty('ends');
        expect(res.body.data).toHaveProperty('application_status');
        expect(res.body.data).toHaveProperty('status');
        expect(res.body.data).toHaveProperty('type');
        expect(res.body.data).toHaveProperty('organizing_bodies');
        expect(res.body.data).toHaveProperty('description');
        expect(res.body.data).toHaveProperty('questions');
        expect(res.body.data).toHaveProperty('organizers');
        expect(res.body.data).toHaveProperty('meals_per_day');
        expect(res.body.data).toHaveProperty('accommodation_type');
        expect(res.body.data).toHaveProperty('optional_programme');
        expect(res.body.data).toHaveProperty('optional_fee');
        expect(res.body.data).toHaveProperty('link_info_travel_country');

        // Check auto-filled fields
        expect(res.body.data.status).toEqual('draft');
        expect(res.body.data.application_status).toEqual('closed');
        expect(res.body.data.questions.length).toEqual(0);
    });

    it('should create a new online event on minimal sane / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Develop Yourself 4',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                method: 'online',
            },
        });

        expect(res.statusCode).toEqual(201);

        expect(res.body.success).toEqual(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('name');
        expect(res.body.data).toHaveProperty('application_starts');
        expect(res.body.data).toHaveProperty('application_ends');
        expect(res.body.data).toHaveProperty('starts');
        expect(res.body.data).toHaveProperty('ends');
        expect(res.body.data).toHaveProperty('application_status');
        expect(res.body.data).toHaveProperty('status');
        expect(res.body.data).toHaveProperty('type');
        expect(res.body.data).toHaveProperty('organizing_bodies');
        expect(res.body.data).toHaveProperty('description');
        expect(res.body.data).toHaveProperty('questions');
        expect(res.body.data).toHaveProperty('organizers');
        expect(res.body.data).toHaveProperty('method');
        expect(res.body.data).toHaveProperty('has_applications');

        // Check auto-filled fields
        expect(res.body.data.status).toEqual('draft');
        expect(res.body.data.application_status).toEqual('closed');
        expect(res.body.data.questions.length).toEqual(0);
        expect(res.body.data.is_european_event).toEqual(false);
        expect(res.body.data.has_applications).toEqual(true);
    });

    it('should create a new online event without application process on minimal sane / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Develop Yourself 4',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                method: 'online',
                has_applications: false,
            },
        });

        expect(res.statusCode).toEqual(201);

        expect(res.body.success).toEqual(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('name');
        expect(res.body.data).toHaveProperty('application_starts');
        expect(res.body.data).toHaveProperty('application_ends');
        expect(res.body.data).toHaveProperty('starts');
        expect(res.body.data).toHaveProperty('ends');
        expect(res.body.data).toHaveProperty('application_status');
        expect(res.body.data).toHaveProperty('status');
        expect(res.body.data).toHaveProperty('type');
        expect(res.body.data).toHaveProperty('organizing_bodies');
        expect(res.body.data).toHaveProperty('description');
        expect(res.body.data).toHaveProperty('questions');
        expect(res.body.data).toHaveProperty('organizers');
        expect(res.body.data).toHaveProperty('method');
        expect(res.body.data).toHaveProperty('has_applications');

        // Check auto-filled fields
        expect(res.body.data.status).toEqual('draft');
        expect(res.body.data.application_status).toEqual('closed');
        expect(res.body.data.questions.length).toEqual(0);
        expect(res.body.data.is_european_event).toEqual(false);
    });

    it('should create a new event on exhaustive sane / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Develop Yourself 4',
                application_starts: '2017-12-05 13:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                description:
                    'A training event to boost your self-confidence and teamworking skills',
                max_participants: 22,
                questions: [
                    {
                        description: 'Really',
                        type: 'string',
                        required: false,
                    },
                    {
                        description: '42?',
                        type: 'string',
                        required: false,
                    },
                ],
                organizers: [{ user_id: user.id }],
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                meals_per_day: 0,
                accommodation_type: 'ritz hotel',
                optional_programme: 'visit of the joke factory',
                optional_fee: 21.45,
                link_info_travel_country: 'https://en.wikipedia.org/wiki/Human_mission_to_Mars',
            },
        });

        expect(res.statusCode).toEqual(201);

        expect(res.body.success).toEqual(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('name');
        expect(res.body.data).toHaveProperty('starts');
        expect(res.body.data).toHaveProperty('ends');
        expect(res.body.data).toHaveProperty('application_status');
        expect(res.body.data).toHaveProperty('status');
        expect(res.body.data).toHaveProperty('type');
        expect(res.body.data).toHaveProperty('organizing_bodies');
        expect(res.body.data).toHaveProperty('max_participants');
        expect(res.body.data).toHaveProperty('description');
        expect(res.body.data).toHaveProperty('questions');
        expect(res.body.data).toHaveProperty('organizers');
        expect(res.body.data).toHaveProperty('meals_per_day');
        expect(res.body.data).toHaveProperty('accommodation_type');
        expect(res.body.data).toHaveProperty('optional_programme');
        expect(res.body.data).toHaveProperty('optional_fee');
        expect(res.body.data).toHaveProperty('link_info_travel_country');

        expect(res.body.data.questions.length).toEqual(2);

        expect(res.body.data.organizers.length).toEqual(1);
        expect(res.body.data.organizing_bodies.length).toEqual(1);
    });

    it('should discart superflous fields on overly detailed / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Develop Yourself 4',
                description:
                    'A training event to boost your self-confidence and teamworking skills',
                application_starts: '2017-12-05 13:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizers: [{ user_id: user.id }],
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                accommodation_type: 'camping',
                meals_per_day: 2,
                status: 'published',
                has_applications: false,
            },
        });

        expect(res.statusCode).toEqual(201);

        expect(res.body.data.status).not.toEqual('published');
        expect(res.body.data.has_applications).toEqual(true);
    });

    it('should return validation errors on malformed / POST', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                starts: '2015-12-11 15:00',
                ends: 'sometime, dunno yet',
                type: 'non-statutory',
                organizers: [{ user_id: user.id }],
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                fee: -150,
                meals_per_day: 5,
                optional_fee: 'string',
                accommodation_type: 3,
            },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('ends');
        expect(res.body.errors).toHaveProperty('name');
        expect(res.body.errors).toHaveProperty('fee');
        expect(res.body.errors).toHaveProperty('type');
        expect(res.body.errors).toHaveProperty('description');
        expect(res.body.errors).toHaveProperty('application_ends');
        expect(res.body.errors).toHaveProperty('application_starts');
        expect(res.body.errors).toHaveProperty('optional_fee');
        expect(res.body.errors).toHaveProperty('meals_per_day');
        expect(res.body.errors).toHaveProperty('everything_set_for_in_person_events');
    });

    it('should return 422 if the locations is not an array', async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it('should fail is the event creator is not an organizer', async () => {
        const event = generator.generateEvent({ organizers: [{ user_id: 1337 }] });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    it('should fail is core request returns net error', async () => {
        mock.mockAll({ member: { netError: true } });
        const event = generator.generateEvent({ organizers: [{ user_id: user.id }] });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    it('should fail is core request returns garbage', async () => {
        mock.mockAll({ member: { badResponse: true } });
        const event = generator.generateEvent({ organizers: [{ user_id: user.id }] });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    it('should fail is core request returns unsuccessful response', async () => {
        mock.mockAll({ member: { unsuccessfulResponse: true } });
        const event = generator.generateEvent({ organizers: [{ user_id: user.id }] });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    it('should return 422 if the location is not an object', async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [false];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it('should return 422 if the location is null', async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [null];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's name is not set or invalid", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: null, position: { lat: 1, lng: 1 } }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's name is empty", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: '', position: { lat: 1, lng: 1 } }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's object is not an object", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: 'test', position: false }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's object is null", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: 'test', position: null }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's latitude is not set", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: 'test', position: { lat: false, lng: 1 } }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it("should return 422 if the location's longitude is not set", async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: 'test', position: { lat: 1, lng: false } }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('locations');
    });

    it('should return 200 if the location is ok', async () => {
        const event = generator.generateEvent({ body_id: user.bodies[0].id });
        event.locations = [{ name: 'test', position: { lat: 1, lng: 1 } }];

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
    });

    it('should return 422 if application period ends after it starts', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            application_starts: moment().subtract(1, 'week').toDate(),
            application_ends: moment().subtract(2, 'week').toDate(),
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('application_ends');
    });

    it('should return 422 if the event ends after it starts', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            application_starts: moment().subtract(4, 'week').toDate(),
            application_ends: moment().subtract(3, 'week').toDate(),
            starts: moment().subtract(1, 'week').toDate(),
            ends: moment().subtract(2, 'week').toDate(),
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('ends');
    });

    it('should return 422 if the event starts before application period ends', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            application_starts: moment().subtract(4, 'week').toDate(),
            application_ends: moment().subtract(2, 'week').toDate(),
            starts: moment().subtract(3, 'week').toDate(),
            ends: moment().subtract(1, 'week').toDate(),
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('application_ends');
    });

    it('should return 422 if questions is not an array', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: false,
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question is not an object', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [false],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.description is not a string', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: false }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.description is empty', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: '' }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.type is not a string', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: false }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.required is not a boolean', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'checkbox', required: 'test' }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.type = select and values is not an array', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'select', required: true, values: false }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.type = select and values has value that is not a string', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'select', required: true, values: [false] }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 422 if question.type = select and values has value that is empty', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'select', required: true, values: [''] }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 200 if question.type = select and values are okay', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'select', required: true, values: ['test'] }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
    });

    it('should return 422 if question.type is invalid', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            questions: [{ description: 'test', type: 'nonexistant', required: true }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('questions');
    });

    it('should return 200 if the fee is float', async () => {
        const event = generator.generateEvent({ fee: 50.45 });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
    });

    it('should return 200 if the optional fee is int', async () => {
        const event = generator.generateEvent({ optional_fee: 12 });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
    });

    it.each([
        ['type', 'training'],
        ['method', 'online'],
    ])('should answer 422 for a %s that is not a string', async (field, value) => {
        for (const sent of [[value], { [field]: value }, 1]) {
            const res = await request({
                path: '/',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'POST',
                body: generator.generateEvent({ [field]: sent }),
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty(field);
        }
        expect(await Event.count()).toEqual(0);
    });

    it('should return 422 if fee is not a number', async () => {
        const event = generator.generateEvent({ fee: 'blabla' });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if fee is negative', async () => {
        const event = generator.generateEvent({ fee: -5 });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if meals per day is not a number', async () => {
        const event = generator.generateEvent({ meals_per_day: 'blabla' });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if meals per day is negative', async () => {
        const event = generator.generateEvent({ meals_per_day: -1 });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if meals per day is more than 4', async () => {
        const event = generator.generateEvent({ meals_per_day: 5 });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if accommodation type is not set', async () => {
        const event = generator.generateEvent({ accommodation_type: null });
        event.body_id = user.bodies[0].id;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
    });

    it('should return 422 if URL is invalid', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            url: 'http://test.eu hello',
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('url');
    });

    it('should return 422 if URL contains numbers only', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            url: '12345',
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('url');
    });

    it('should return 422 if URL is not unique', async () => {
        await generator.createEvent({ url: 'non-unique-url' });

        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            url: 'non-unique-URL',
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('url');
    });

    it('should return 200 if URL is valid', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: user.bodies[0].id }],
            url: 'some-valid-url',
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.success).toEqual(true);
        expect(res.body).toHaveProperty('data');
        expect(res.body).not.toHaveProperty('errors');
    });

    it('should return 422 if organizing_bodies is not an array', async () => {
        const event = generator.generateEvent({
            organizing_bodies: false,
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('organizing_bodies');
    });

    it('should return 422 if organizing_bodies is empty', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('organizing_bodies');
    });

    it('should return 422 if organizing_bodies.body is not an object', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [false],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('organizing_bodies');
    });

    it('should return 422 if organizing_bodies[].body_id is not a number', async () => {
        const event = generator.generateEvent({
            organizing_bodies: [{ body_id: false }],
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('errors');
        expect(res.body.errors).toHaveProperty('organizing_bodies');
    });

    it('should fail if body request returns net error', async () => {
        mock.mockAll({ body: { netError: true } });
        const event = generator.generateEvent();

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if body request returns bad response', async () => {
        mock.mockAll({ body: { badResponse: true } });
        const event = generator.generateEvent();

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if body request returns unsuccessful response', async () => {
        mock.mockAll({ body: { unsuccessfulResponse: true } });
        const event = generator.generateEvent();

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    test.each(['notFound', 'forbidden'])(
        'should return 422 if an organizing body cannot be fetched (%s)',
        async (failure) => {
            mock.mockAll({ body: { [failure]: true } });
            const event = generator.generateEvent();

            const res = await request({
                path: '/',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'POST',
                body: event,
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
            expect(res.body.errors).toHaveProperty('organizing_bodies');
            expect(res.body.message).toEqual(Object.values(res.body.errors).flat().join(' '));
            expect(await Event.count()).toEqual(0);
        },
    );

    it('should return an error if organizers is not an array', async () => {
        const event = generator.generateEvent({ organizers: false });
        event.locations = false;

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: event,
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body.errors).toHaveProperty('organizers');
    });

    it('should return an error if body name is not a string', async () => {
        await expect(
            generator.createEvent({
                organizing_bodies: [{ body_id: 3, body_name: false }],
            }),
        ).rejects.toThrow('Validation error');
    });

    it('should return an error if body name is empty', async () => {
        await expect(
            generator.createEvent({
                organizing_bodies: [{ body_id: 3, body_name: '\t\t  \t' }],
            }),
        ).rejects.toThrow('Validation error');
    });

    it('should return 403 if the user does not have create:event', async () => {
        mock.mockAll({ mainPermissions: { noPermissions: true } });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
    });

    it('should return 422 if an organizer is not a member of an organizing body', async () => {
        mock.mockAll({
            mainPermissions: { combined: ['global:create:event'] },
            member: { bodies: [{ id: 999, name: 'Other body' }] },
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body.errors).toHaveProperty('organizers');
    });

    it('should allow event managers to add organizers from other bodies', async () => {
        mock.mockAll({
            mainPermissions: { combined: ['global:create:event', 'global:manage_event:cultural'] },
            member: { bodies: [{ id: 999, name: 'Other body' }] },
        });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.organizers.map((organizer) => organizer.user_id)).toEqual([user.id]);
        expect(res.body.data.organizers[0]).not.toHaveProperty('body_ids');
    });

    it('should fail if the core service login returns garbage', async () => {
        mock.mockAll({ login: { badResponse: true } });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Login test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should fail if the core service login is unsuccessful', async () => {
        mock.mockAll({ login: { unsuccessfulResponse: true } });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Login test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
    });

    it('should only store ids, names and comments of organizers', async () => {
        mock.mockAll({ member: { bodies: user.bodies } });

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers storage test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id, comment: 'Creator' }, { user_id: 4242 }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(201);
        expect(res.body.data.organizers).toEqual([
            {
                user_id: user.id,
                first_name: 'Member' + user.id,
                last_name: 'Mocked',
                comment: 'Creator',
            },
            { user_id: 4242, first_name: 'Member4242', last_name: 'Mocked' },
        ]);
    });

    it('should return 422 for organizers without a valid user_id', async () => {
        const invalidOrganizerLists = [
            [{ user_id: user.id }, { user_id: 'admin' }],
            [{ user_id: user.id }, { user_id: -1 }],
            [{ user_id: user.id }, null],
        ];

        for (const organizers of invalidOrganizerLists) {
            const res = await request({
                path: '/',
                headers: { 'X-Auth-Token': 'foobar' },
                method: 'POST',
                body: {
                    name: 'Invalid organizers test',
                    description: 'Test',
                    application_starts: '2017-12-03 15:00',
                    application_ends: '2017-12-05 15:00',
                    starts: '2017-12-11 15:00',
                    ends: '2017-12-14 12:00',
                    type: 'cultural',
                    organizing_bodies: [{ body_id: user.bodies[0].id }],
                    organizers,
                    meals_per_day: 2,
                    accommodation_type: 'ritz hotel',
                },
            });

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('organizers');
        }
    });

    it('should return 422 for more than 50 organizers', async () => {
        const organizers = [{ user_id: user.id }];
        for (let id = 1000; organizers.length < 51; id++) {
            organizers.push({ user_id: id });
        }

        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers limit test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers,
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.errors.organizers[0]).toEqual('An event can have at most 50 organizers.');
    });

    it('should return 422 for duplicated organizers', async () => {
        const res = await request({
            path: '/',
            headers: { 'X-Auth-Token': 'foobar' },
            method: 'POST',
            body: {
                name: 'Organizers storage test',
                description: 'Test',
                application_starts: '2017-12-03 15:00',
                application_ends: '2017-12-05 15:00',
                starts: '2017-12-11 15:00',
                ends: '2017-12-14 12:00',
                type: 'cultural',
                organizing_bodies: [{ body_id: user.bodies[0].id }],
                organizers: [{ user_id: user.id }, { user_id: user.id }],
                meals_per_day: 2,
                accommodation_type: 'ritz hotel',
            },
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.errors).toHaveProperty('organizers');
    });
});
