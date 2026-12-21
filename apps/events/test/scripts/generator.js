const { faker } = require('@faker-js/faker');

const { Event, Application } = require('../../models');
const firstUser = require('../assets/oms-core-valid.json').data;

const notSet = (field) => field === undefined;

// Applicants get user ids no other generated application has, so two applications of one
// test never collide on the one-application-per-user rule. They start above the ids the
// fixtures and tests use by hand.
let lastUserId = 100_000;
const nextUserId = () => {
    lastUserId += 1;
    return lastUserId;
};

exports.generateEvent = (options = {}) => {
    if (notSet(options.name)) {
        options.name = faker.lorem.sentence();
    }
    if (notSet(options.description)) {
        options.description = faker.lorem.paragraph();
    }
    if (notSet(options.application_starts)) {
        options.application_starts = faker.date.future();
    }
    if (notSet(options.application_ends)) {
        options.application_ends = faker.date.future({ refDate: options.application_starts });
    }
    if (notSet(options.starts)) {
        options.starts = faker.date.future({ refDate: options.application_ends });
    }
    if (notSet(options.ends)) {
        options.ends = faker.date.future({ refDate: options.starts });
    }
    if (notSet(options.type)) {
        options.type = faker.helpers.arrayElement([
            'training',
            'nwm',
            'conference',
            'cultural',
            'thematic',
        ]);
    }
    if (notSet(options.fee)) {
        options.fee = faker.number.int({ min: 0, max: 100 });
    }
    if (notSet(options.optional_fee)) {
        options.optional_fee = faker.number.int({ min: 0, max: 20 });
    }
    if (notSet(options.organizing_bodies)) {
        options.organizing_bodies = [
            {
                body_id: faker.number.int({ min: 0, max: 100 }),
                body_name: faker.lorem.sentence(),
            },
        ];
    }
    if (notSet(options.organizers)) {
        options.organizers = [
            {
                user_id: firstUser.id,
                first_name: faker.lorem.sentence(),
                last_name: faker.lorem.sentence(),
            },
        ];
    }
    if (notSet(options.max_participants)) {
        options.max_participants = faker.number.int({ min: 5, max: 100 });
    }

    if (notSet(options.budget)) {
        options.budget = faker.internet.url();
    }
    if (notSet(options.programme)) {
        options.programme = faker.internet.url();
    }

    if (notSet(options.accommodation_type)) {
        options.accommodation_type = faker.lorem.sentence();
    }
    if (notSet(options.optional_programme)) {
        options.optional_programme = faker.lorem.sentence();
    }
    if (notSet(options.meals_per_day)) {
        options.meals_per_day = faker.number.int({ min: 0, max: 3 });
    }
    if (notSet(options.link_info_travel_country)) {
        options.link_info_travel_country = faker.internet.url();
    }

    if (notSet(options.method)) {
        options.method = 'in person';
    }
    if (notSet(options.is_european_event)) {
        options.is_european_event = true;
    }
    if (notSet(options.has_applications)) {
        options.has_applications = true;
    }

    return options;
};

exports.createEvent = (options = {}) => {
    return Event.create(exports.generateEvent(options));
};

exports.generateApplication = (event, options = {}) => {
    if (notSet(options.user_id)) {
        options.user_id = nextUserId();
    }
    if (notSet(options.body_id)) {
        options.body_id = faker.number.int(100);
    }
    if (notSet(options.first_name)) {
        options.first_name = faker.lorem.sentence();
    }
    if (notSet(options.last_name)) {
        options.last_name = faker.lorem.sentence();
    }
    if (notSet(options.body_name)) {
        options.body_name = faker.lorem.sentence();
    }
    if (notSet(options.email)) {
        options.email = faker.internet.email();
    }
    if (notSet(options.agreed_to_privacy_policy)) {
        options.agreed_to_privacy_policy = true;
    }

    if (notSet(options.answers)) {
        const answersCount = event ? event.questions.length : Math.round(Math.random() * 5) + 1; // from 1 to 6
        options.answers = Array.from({ length: answersCount }, () => faker.lorem.sentence());
    }

    if (event && event.id) {
        options.event_id = event.id;
    }

    return options;
};

exports.createApplication = (event, options = {}) => {
    return Application.create(exports.generateApplication(event, options));
};

exports.clearAll = async () => {
    await Application.destroy({ where: {}, truncate: { cascade: true } });
    await Event.destroy({ where: {}, truncate: { cascade: true } });
};
