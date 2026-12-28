const schedule = require('../../lib/schedule');

const DAY = 24 * 60 * 60 * 1000;
const past = new Date(Date.now() - DAY);
const longPast = new Date(Date.now() - 10 * DAY);
const future = new Date(Date.now() + DAY);

describe('Season schedule', () => {
    describe('isSubmissionOpen', () => {
        test.each([
            ['closed without a season', null, false],
            ['closed without dates', {}, false],
            ['closed with only an end', { first_submission_ends: future }, false],
            ['closed before it starts', { first_submission_starts: future }, false],
            ['open without an end', { first_submission_starts: past }, true],
            ['open within the period', { first_submission_starts: past, first_submission_ends: future }, true],
            ['closed after it ended', { first_submission_starts: longPast, first_submission_ends: past }, false]
        ])('is %s', (name, season, expected) => {
            expect(schedule.isSubmissionOpen(season)).toEqual(expected);
        });
    });

    describe('isEditingOpen', () => {
        test.each([
            ['first draft', { first_submission_ends: past, second_submission_starts: future, second_submission_ends: past }, true],
            ['first submission', null, true],
            ['first submission', {}, true],
            ['first submission', { first_submission_ends: future }, true],
            ['first submission', { first_submission_ends: past }, false],
            ['first approval', null, true],
            ['first approval', {}, true],
            ['first approval', { second_submission_starts: future }, false],
            ['first approval', { second_submission_starts: longPast, second_submission_ends: past }, true],
            ['second draft', { first_submission_ends: past, second_submission_ends: past }, true],
            ['second submission', null, true],
            ['second submission', {}, true],
            ['second submission', { second_submission_ends: future }, true],
            ['second submission', { second_submission_ends: past }, false],
            ['second approval', {}, false]
        ])('%s with %j: %s', (status, season, expected) => {
            expect(schedule.isEditingOpen({ status }, season)).toEqual(expected);
        });
    });

    describe('currentPublication', () => {
        const MINIMAL_OUT = { minimal_publication_starts: past, full_publication_starts: future };

        test.each([
            ['none', {}, 'none'],
            ['minimal', null, 'minimal'],
            ['full', null, 'full'],
            ['full', {}, 'full'],
            ['minimal', { minimal_publication_starts: future }, 'none'],
            ['full', { minimal_publication_starts: future }, 'none'],
            ['minimal', MINIMAL_OUT, 'minimal'],
            ['full', MINIMAL_OUT, 'minimal'],
            ['full', { full_publication_starts: future }, 'minimal'],
            ['full', { minimal_publication_starts: longPast, full_publication_starts: past }, 'full']
        ])('%s with %j is shown as %s', (published, season, expected) => {
            expect(schedule.currentPublication({ published }, season)).toEqual(expected);
        });
    });

    describe('scheduledFields', () => {
        const SEASON = { application_period_starts: past, application_period_ends: future };
        const NO_PERIOD = { application_starts: null, application_ends: null, starts: new Date(Date.now() + 10 * DAY) };

        test.each([
            ['the period of the season without its own', { ...NO_PERIOD, published: 'full' }, SEASON, past, future, 'open'],
            ['its own period before that of the season', { application_starts: longPast, application_ends: past, published: 'full' }, SEASON, longPast, past, 'closed'],
            ['its own period without a season', { application_starts: past, application_ends: future, published: 'full' }, null, past, future, 'open'],
            ['no period at all', { ...NO_PERIOD, published: 'full' }, null, null, null, 'closed'],
            ['a period that has not started', { application_starts: future, application_ends: future, published: 'full' }, null, future, future, 'closed'],
            ['no applications before the full publication', { ...NO_PERIOD, published: 'full' }, { ...SEASON, full_publication_starts: future }, past, future, 'closed'],
            ['an open call outside the period', { ...NO_PERIOD, published: 'full', open_call: true }, {}, null, null, 'open'],
            ['no open call once the event has started', { ...NO_PERIOD, starts: past, published: 'full', open_call: true }, {}, null, null, 'closed'],
            ['no open call before the full publication', { ...NO_PERIOD, published: 'minimal', open_call: true }, {}, null, null, 'closed']
        ])('%s', (name, event, season, starts, ends, status) => {
            expect(schedule.scheduledFields(event, season)).toMatchObject({ application_starts: starts, application_ends: ends, application_status: status });
        });
    });
});
