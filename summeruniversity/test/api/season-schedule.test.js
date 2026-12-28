const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const { Event } = require('../../models');

const { daysFromNow } = generator;

const anonymousMocks = { core: { unauthorized: true }, mainPermissions: { unauthorized: true }, approvePermissions: { unauthorized: true } };
// User #1, who organizes the events of the generator.
const organizerMocks = { mainPermissions: { permissions: ['global:create:summeruniversity', 'global:apply:summeruniversity'] } };
const suctMocks = { mainPermissions: { permissions: ['global:create:summeruniversity', 'global:approve_summeruniversity:regular', 'global:manage_summeruniversity:regular'] } };

// What the dates of a season open and close (see lib/schedule.js).
describe('Season schedule', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        mock.cleanAll();
        await generator.clearAll();
    });

    const call = (method, path, body, query) => request({ path, method, headers: { 'X-Auth-Token': 'foobar' }, body, query });
    const otherOrganizers = generator.generateOrganizers(999);

    describe('submitting', () => {
        test.each([
            ['without dates', {}],
            ['before the first submission starts', { first_submission_starts: daysFromNow(1) }],
            ['after the first submission ended', { first_submission_starts: daysFromNow(-10), first_submission_ends: daysFromNow(-1) }]
        ])('should return 403 for a member %s', async (name, dates) => {
            await generator.updateSeason(dates);
            mock.mockAll(organizerMocks);

            const res = await call('POST', '/', generator.generateEventBody());

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toEqual('Summer Universities cannot be submitted at the moment: the submission is not open.');
            expect(await Event.count()).toEqual(0);
        });

        test('should return 403 for a member without an active season', async () => {
            await generator.openSubmission();
            await generator.deactivateSeasons();
            mock.mockAll(organizerMocks);

            const res = await call('POST', '/', generator.generateEventBody());

            expect(res.statusCode).toEqual(403);
        });

        test('should let a member submit during the first submission', async () => {
            await generator.updateSeason({ first_submission_starts: daysFromNow(-1), first_submission_ends: daysFromNow(1) });
            mock.mockAll(organizerMocks);

            const res = await call('POST', '/', generator.generateEventBody());

            expect(res.statusCode).toEqual(201);
            expect(res.body.data.current_publication).toEqual('none');
        });

        test('should let SUCT submit at any time', async () => {
            mock.mockAll(suctMocks);

            const res = await call('POST', '/', generator.generateEventBody());

            expect(res.statusCode).toEqual(201);
        });

        test('should tell in the list of seasons whether members can submit', async () => {
            await generator.openSubmission();
            mock.mockAll(anonymousMocks);

            const res = await call('GET', '/seasons');

            expect(res.body.data.filter((season) => season.submission_open).map((season) => season.year)).toEqual([2026]);
        });
    });

    describe('editing', () => {
        const LOCKED = [
            ['first submission', 'the first submission ended', { first_submission_ends: daysFromNow(-1) }],
            ['first approval', 'the second submission has not started', { second_submission_starts: daysFromNow(1) }],
            ['second submission', 'the second submission ended', { second_submission_ends: daysFromNow(-1) }]
        ];

        test.each(LOCKED)('should lock organizers out of a %s when %s', async (status, when, dates) => {
            await generator.updateSeason(dates);
            const event = await generator.createEvent({ status, published: 'none', name: 'Before' });
            mock.mockAll(organizerMocks);

            const details = await call('GET', `/single/${event.id}`);
            const res = await call('PUT', `/single/${event.id}`, { name: 'After' });

            expect(details.body.permissions.edit_summeruniversity).toEqual(false);
            expect(res.statusCode).toEqual(403);
            await event.reload();
            expect(event.name).toEqual('Before');
        });

        test.each(LOCKED)('should let SUCT edit a %s when %s', async (status, when, dates) => {
            await generator.updateSeason(dates);
            const event = await generator.createEvent({ status, published: 'none', organizers: otherOrganizers });
            mock.mockAll(suctMocks);

            const res = await call('PUT', `/single/${event.id}`, { name: 'After' });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toMatchObject({ name: 'After', status });
        });

        test('should let organizers change what SUCT sent back after the deadline', async () => {
            await generator.updateSeason({ first_submission_ends: daysFromNow(-1) });
            const event = await generator.createEvent({ status: 'first draft', published: 'none' });
            mock.mockAll(organizerMocks);

            const res = await call('PUT', `/single/${event.id}`, { name: 'After' });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.status).toEqual('first submission');
        });

        // SUCT has to be an organizer to submit for a late local.
        test.each(['first draft', 'first approval', 'second draft'])('should not submit a %s when SUCT edits it as organizer', async (status) => {
            const event = await generator.createEvent({ status, published: 'none' });
            mock.mockAll(suctMocks);

            const res = await call('PUT', `/single/${event.id}`, { name: 'After' });

            expect(res.body.data).toMatchObject({ name: 'After', status });
        });

        test('should not let organizers start the second submission early, but should let SUCT', async () => {
            await generator.updateSeason({ second_submission_starts: daysFromNow(1) });
            const event = await generator.createEvent({ status: 'first approval', published: 'none' });

            mock.mockAll(organizerMocks);
            const refused = await call('PUT', `/single/${event.id}/status`, { status: 'second submission' });
            expect(refused.statusCode).toEqual(403);

            mock.cleanAll();
            mock.mockAll(suctMocks);
            const accepted = await call('PUT', `/single/${event.id}/status`, { status: 'second submission' });
            expect(accepted.statusCode).toEqual(200);
        });
    });

    describe('publication', () => {
        const createEvents = async () => ({
            minimal: await generator.createEvent({ status: 'first approval', published: 'minimal', organizers: otherOrganizers }),
            full: await generator.createEvent({ published: 'full', organizers: otherOrganizers })
        });

        test('should not show others what is prepared before the minimal publication', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(1), full_publication_starts: daysFromNow(2) });
            const { minimal, full } = await createEvents();
            mock.mockAll({ ...organizerMocks });

            const list = await call('GET', '/');
            const recents = await call('GET', '/recents');

            expect(list.body.data).toEqual([]);
            expect(recents.body.data).toEqual([]);
            for (const event of [minimal, full]) {
                const details = await call('GET', `/single/${event.id}`);
                expect(details.statusCode).toEqual(403);
            }
        });

        test('should show the minimal fields between the two publications, without applications', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(-1), full_publication_starts: daysFromNow(1) });
            const { minimal, full } = await createEvents();
            mock.mockAll(organizerMocks);

            const list = await call('GET', '/');
            const recents = await call('GET', '/recents');
            const details = await call('GET', `/single/${full.id}`);

            expect(list.body.data.map((event) => event.id).sort()).toEqual([minimal.id, full.id].sort());
            for (const event of [...list.body.data, details.body.data]) {
                expect(event).toMatchObject({ published: 'minimal', application_status: 'closed' });
                expect(event).not.toHaveProperty('questions');
                expect(event).not.toHaveProperty('current_publication');
            }
            expect(recents.body.data).toEqual([]);
            expect(details.body.permissions.apply).toEqual(false);
        });

        test('should show everything after the full publication', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(-2), full_publication_starts: daysFromNow(-1) });
            const { full } = await createEvents();
            mock.mockAll(organizerMocks);

            const details = await call('GET', `/single/${full.id}`);
            const recents = await call('GET', '/recents');

            expect(details.body.data).toMatchObject({ published: 'full', application_status: 'open' });
            expect(details.body.data).toHaveProperty('questions');
            expect(details.body.permissions.apply).toEqual(true);
            expect(recents.body.data).toHaveLength(1);
        });

        test('should still list events of other seasons and without a season', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(1) });
            await createEvents();
            const older = await generator.createEvent({ season: 2025, organizers: otherOrganizers });
            const without = await generator.createEvent({ season: null, organizers: otherOrganizers });
            mock.mockAll(anonymousMocks);

            const res = await call('GET', '/');

            expect(res.body.data.map((event) => event.id).sort()).toEqual([older.id, without.id].sort());
        });

        test('should tell organizers and SUCT what is prepared and what others see', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(-1), full_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent({ published: 'full' });
            mock.mockAll(suctMocks);

            for (const path of ['/mine/organizing', '/mine/approvable']) {
                const list = await call('GET', path);
                expect(list.body.data).toHaveLength(1);
                expect(list.body.data[0]).toMatchObject({ published: 'full', current_publication: 'minimal' });
            }
            const details = await call('GET', `/single/${event.id}`);
            expect(details.body.data).toMatchObject({ published: 'full', current_publication: 'minimal' });
        });

        test('should not open an open call before the full publication, but close one', async () => {
            await generator.updateSeason({ full_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent({ open_call: true });
            mock.mockAll(organizerMocks);

            const opening = await call('PUT', `/single/${event.id}/open_call`, { open_call: true });
            const closing = await call('PUT', `/single/${event.id}/open_call`, { open_call: false });

            expect(opening.statusCode).toEqual(403);
            expect(closing.statusCode).toEqual(200);
            await event.reload();
            expect(event.open_call).toEqual(false);
        });

        test('should end an open call when the event starts', async () => {
            const event = await generator.createEvent({ open_call: true, starts: daysFromNow(-1), application_starts: daysFromNow(-10), application_ends: daysFromNow(-5) });
            mock.mockAll(organizerMocks);

            const details = await call('GET', `/single/${event.id}`);
            const opening = await call('PUT', `/single/${event.id}/open_call`, { open_call: true });

            expect(details.body.data).toMatchObject({ open_call: false, application_status: 'closed' });
            expect(opening.statusCode).toEqual(422);
            expect(opening.body.errors.open_call).toEqual(['The Summer University has started, so there cannot be an open call any more.']);
        });

        test('should show what is prepared to managers who cannot approve', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent({ organizers: otherOrganizers });
            mock.mockAll({ mainPermissions: { permissions: ['global:manage_summeruniversity:regular'] } });

            const res = await call('GET', `/single/${event.id}`);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.published).toEqual('full');
        });

        test('should give boards the current publication', async () => {
            await generator.updateSeason({ minimal_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent();
            await generator.createApplication(event);
            mock.mockAll();

            const res = await call('GET', '/boardview/34');

            expect(res.body.data).toHaveLength(1);
            expect(res.body.data[0].event.published).toEqual('none');
        });
    });

    describe('application period', () => {
        const NO_PERIOD = { application_starts: null, application_ends: null };
        const starts = daysFromNow(-1);
        const ends = daysFromNow(1);

        test('should use the period of the season for events without their own', async () => {
            await generator.updateSeason({ application_period_starts: starts, application_period_ends: ends });
            const event = await generator.createEvent({ ...NO_PERIOD, organizers: otherOrganizers });
            mock.mockAll(organizerMocks);

            const details = await call('GET', `/single/${event.id}`);
            const open = await call('GET', '/', undefined, { application_status: 'open' });

            expect(details.body.data).toMatchObject({ application_starts: starts.toISOString(), application_ends: ends.toISOString(), application_status: 'open' });
            expect(details.body.permissions.apply).toEqual(true);
            expect(open.body.data.map((listed) => listed.id)).toEqual([event.id]);
        });

        test('should end the period of the season before the event starts', async () => {
            await generator.updateSeason({ application_period_starts: daysFromNow(-10), application_period_ends: daysFromNow(10) });
            const started = await generator.createEvent({ ...NO_PERIOD, starts: daysFromNow(-1), organizers: otherOrganizers });
            mock.mockAll(organizerMocks);

            const details = await call('GET', `/single/${started.id}`);
            const res = await call('POST', `/single/${started.id}/applications`, generator.generateApplicationBody(started));

            expect(details.body.data).toMatchObject({ application_status: 'closed', application_ends: new Date(started.starts.getTime() - 60000).toISOString() });
            expect(res.statusCode).toEqual(403);
        });

        test('should give no period when the event starts before that of the season', async () => {
            await generator.updateSeason({ application_period_starts: daysFromNow(5), application_period_ends: daysFromNow(10) });
            const event = await generator.createEvent({ ...NO_PERIOD, starts: daysFromNow(3) });
            mock.mockAll(organizerMocks);

            const res = await call('GET', `/single/${event.id}`);

            expect(res.body.data).toMatchObject({ application_status: 'closed', application_starts: null, application_ends: null });
        });

        test('should let SUCT go back to the period of the season', async () => {
            await generator.updateSeason({ application_period_starts: starts, application_period_ends: ends });
            const event = await generator.createEvent({ application_starts: daysFromNow(-10), application_ends: daysFromNow(-5) });
            mock.mockAll(suctMocks);

            const res = await call('PUT', `/single/${event.id}/application_period`, NO_PERIOD);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toMatchObject({
                application_starts: starts.toISOString(), application_ends: ends.toISOString(), application_status: 'open', has_own_application_period: false
            });
            await event.reload();
            expect(event.application_starts).toEqual(null);
        });

        test('should let SUCT set a period before the full publication', async () => {
            await generator.updateSeason({ full_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent();
            mock.mockAll(suctMocks);

            const res = await call('PUT', `/single/${event.id}/application_period`, { application_starts: daysFromNow(2), application_ends: daysFromNow(3) });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.application_status).toEqual('closed');
        });

        test('should give the application status in the list of the events the user applied to', async () => {
            const event = await generator.createEvent({ application_starts: starts, application_ends: ends });
            await generator.createApplication(event, { user_id: 1 });
            mock.mockAll(organizerMocks);

            const res = await call('GET', '/mine/participating');

            expect(res.body.data).toHaveLength(1);
            expect(res.body.data[0]).toMatchObject({ application_status: 'open', published: 'full' });
            expect(res.body.data[0]).not.toHaveProperty('open_call');
        });

        test('should give applicants the current publication', async () => {
            await generator.updateSeason({ full_publication_starts: daysFromNow(1) });
            const event = await generator.createEvent();
            await generator.createApplication(event, { user_id: 1 });
            mock.mockAll(organizerMocks);

            const res = await call('GET', '/mine/participating');

            expect(res.body.data[0]).toMatchObject({ application_status: 'closed', published: 'minimal' });
        });
    });

    test.each([
        ['firstSubmissionOrder', { first_submission_starts: daysFromNow(2), first_submission_ends: daysFromNow(1) }, 'The first submission cannot end before or at the same time it starts.'],
        ['secondSubmissionOrder', { second_submission_starts: daysFromNow(2), second_submission_ends: daysFromNow(1) }, 'The second submission cannot end before or at the same time it starts.'],
        ['applicationPeriodComplete', { application_period_starts: daysFromNow(1) }, 'The application period needs both a start and an end.'],
        ['applicationPeriodComplete', { application_period_ends: daysFromNow(1) }, 'The application period needs both a start and an end.'],
        ['applicationAfterPublication', { full_publication_starts: daysFromNow(3), application_period_starts: daysFromNow(1), application_period_ends: daysFromNow(2) }, 'The application period cannot end before or at the same time as the publication: nobody could apply.'],
        ['applicationAfterPublication', { minimal_publication_starts: daysFromNow(3), application_period_starts: daysFromNow(1), application_period_ends: daysFromNow(2) }, 'The application period cannot end before or at the same time as the publication: nobody could apply.'],
        ['publicationOrder', { minimal_publication_starts: daysFromNow(2), full_publication_starts: daysFromNow(1) }, 'The full publication cannot be before the minimal publication.']
    ])('should refuse a season with dates out of order (%s)', async (name, dates, message) => {
        mock.mockAll({ mainPermissions: { permissions: ['global:manage_seasons:summeruniversity'] } });

        const res = await call('PUT', '/seasons/2026', dates);

        expect(res.statusCode).toEqual(422);
        expect(res.body.errors).toEqual({ [name]: [message] });
    });
});
