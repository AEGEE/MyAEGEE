const Joi = require('joi');
const moment = require('moment');

const { Sequelize, sequelize } = require('../lib/sequelize');
const { isWebLink } = require('../lib/links');
const {
    isOneOf,
    isInteger,
    plainSetter,
    isBoolean,
    isText,
    isDecimal,
    isList,
    isPlainObject,
    listOfKeysSetter,
    dateSetter,
    isDate,
    areDates,
} = require('../lib/validators');

// Every STRING column is a varchar(255): longer values are a validation error, not a database error.
const STRING_LENGTH = {
    len: { args: [0, 255], msg: 'This text should be at most 255 characters long.' },
};

// TODO: require body_id if role is main_coordinator
// TODO: validate that role is in enum ['main_coordinator', 'content_manager', 'treasurer', 'incoming_responsible', 'general_organizer']
const organizersSchema = Joi.array()
    .min(4)
    .items(
        Joi.object().keys({
            user_id: Joi.number().integer().required(),
            body_id: Joi.number().integer(),
            role: Joi.string().required(), // TODO: validate that there is 1 main_coordinator per organizing body, 1 content_manager, 1 treasurer and 1 incoming_responsible
        }),
    );

const locationsSchema = Joi.array()
    .min(1)
    .items(
        Joi.object().keys({
            name: Joi.string().required(),
            position: Joi.object().keys({
                lat: Joi.number().required(),
                lng: Joi.number().required(),
            }),
            description: Joi.string().allow(''), // TODO: check that description is filled in for the second submission
            // Unlike the BOOLEAN columns, start and end also take the text 'true' or 'false' (Joi reads
            // them as booleans; the location is stored as sent). The edit forms sent the starting and
            // ending city as the text 'true', stored Summer Universities hold it, and the second edit
            // form sends the stored locations back as they are.
            start: Joi.boolean(), // TODO: validate that there is 1 starting city
            end: Joi.boolean(), // TODO: validate that there is 1 ending city
        }),
    );

const Event = sequelize.define(
    'event',
    {
        name: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                ...STRING_LENGTH,
                notEmpty: { msg: 'Event name should be set.' },
            },
        },
        url: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                isText,
                ...STRING_LENGTH,
                isValid(value) {
                    // Not a text: isText answers.
                    if (!value || typeof value !== 'string') {
                        return;
                    }

                    if (!/^[a-zA-Z0-9-]+$/.test(value)) {
                        throw new Error(
                            'Event URL should only contain numbers, letters and dashes.',
                        );
                    }

                    if (/^[0-9-]+$/.test(value)) {
                        throw new Error('Event URL should have at least 1 letter.');
                    }
                },
            },
            unique: true,
        },
        season: {
            // The year of the season (see the Season model) this event belongs to.
            type: Sequelize.INTEGER,
            allowNull: true,
            validate: {
                isInteger: isInteger('Season should be a year.'),
            },
        },
        image: {
            type: Sequelize.STRING,
            allowNull: true,
        },
        photos: {
            // TODO: check if JSONB is the type that we want, maybe an array of ids/location is enough?
            type: Sequelize.JSONB,
            allowNull: true,
            validate: {
                isList: isList('Photos should be a list.'),
            },
            // TODO: max 6 photos
        },
        video: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                isText,
                ...STRING_LENGTH,
            },
        },
        description: {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                notEmpty: { msg: 'Event description should be set.' },
            },
        },
        email: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                ...STRING_LENGTH,
                notEmpty: { msg: 'Email should be given.' },
                isEmail: { msg: 'Given email is not valid.' },
            },
        },
        website: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                isText,
                ...STRING_LENGTH,
                isWebLink,
            },
        },
        social_media: {
            // TODO: change this to an array of strings since we do not store anything else than the URL itself
            type: Sequelize.JSONB,
            allowNull: true,
            // The frontend sends a name (left empty) next to the link; other keys are dropped.
            set: listOfKeysSetter('social_media', ['name', 'description']),
            validate: {
                isValid(socialMedia) {
                    if (socialMedia === null || socialMedia === undefined) {
                        return;
                    }

                    if (!Array.isArray(socialMedia)) {
                        throw new TypeError('Social media should be a list of links.');
                    }

                    if (socialMedia.length > 3) {
                        throw new Error('At most 3 social media links can be set.');
                    }

                    socialMedia.forEach((medium, index) => {
                        const entry = `Social media entry ${index + 1}`;
                        if (
                            !isPlainObject(medium) ||
                            medium.description === undefined ||
                            (typeof medium.description === 'string' &&
                                medium.description.trim() === '')
                        ) {
                            throw new Error('Every social media entry should have a link.');
                        }

                        if (typeof medium.description !== 'string') {
                            throw new TypeError(`${entry}: the link should be a text.`);
                        }

                        if (medium.name !== undefined && typeof medium.name !== 'string') {
                            throw new Error(`${entry}: the name should be a text.`);
                        }

                        isWebLink(medium.description);
                    });
                },
            },
        },
        application_starts: {
            type: Sequelize.DATE,
            set: dateSetter('application_starts'),
            allowNull: true,
            validate: {
                isDate: isDate('Event application starts date should be valid.'),
                beforeApplicationEnd(val) {
                    if (!areDates(val, this.application_ends)) {
                        return;
                    }

                    if (moment(val).isSameOrAfter(this.application_ends)) {
                        throw new Error(
                            'Application period cannot start after or at the same time it ends.',
                        );
                    }
                },
            },
        },
        application_ends: {
            type: Sequelize.DATE,
            set: dateSetter('application_ends'),
            allowNull: true,
            validate: {
                isDate: isDate('Event application end date should be valid.'),
                laterThanApplicationStart(val) {
                    if (!areDates(val, this.application_starts)) {
                        return;
                    }

                    if (moment(val).isSameOrBefore(this.application_starts)) {
                        throw new Error(
                            'Application period cannot end before or at the same time it starts.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (!areDates(val, this.starts)) {
                        return;
                    }

                    if (moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Application period cannot end before or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        starts: {
            type: Sequelize.DATE,
            set: dateSetter('starts'),
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event start date should be set.' },
                isDate: isDate('Event start date should be valid.'),
                // TODO: check if within timeframe set by CIA/SUCT
            },
        },
        ends: {
            type: Sequelize.DATE,
            set: dateSetter('ends'),
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event end date should be set.' },
                isDate: isDate('Event end date should be valid.'),
                laterThanStart(val) {
                    if (!areDates(val, this.starts)) {
                        return;
                    }

                    if (moment(val).isSameOrBefore(this.starts)) {
                        throw new Error('Event cannot start after or at the same time it ends.');
                    }
                },
                // TODO: check if within timeframe set by CIA/SUCT
                // TODO: check for duration, not too short (min 6 days) nor too long (max 28 days)
            },
        },
        fee: {
            // TODO: validate that it is max 20 euros per night for normal people but no max for SUCT/people with proper permission
            type: Sequelize.DECIMAL,
            allowNull: false,
            defaultValue: 0,
            validate: {
                notEmpty: { msg: 'Event fee should be set.' },
                isDecimal: isDecimal('Event fee should be valid.'),
                min: { args: [0], msg: 'Event fee cannot be negative' },
            },
        },
        optional_fee: {
            type: Sequelize.DECIMAL,
            allowNull: true,
            validate: {
                isDecimal: isDecimal('Optional fee should be valid.'),
                min: { args: [0], msg: 'Optional fee cannot be negative' },
                max: { args: [50], msg: 'Optional fee cannot be more than 50 euros.' },
            },
        },
        organizing_bodies: {
            // TODO: check if JSONB is the type that we want, maybe an array of ids is enough?
            // TODO: check that the body is a local
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Organizing bodies should be an array.');
                    }

                    if (value.length === 0) {
                        throw new Error('At least 1 organizing body should be presented.');
                    }

                    for (const body of value) {
                        if (typeof body !== 'object' || body === null) {
                            throw new Error('Body is malformed.');
                        }

                        if (typeof body.body_id !== 'number') {
                            throw new TypeError('body_id should be an integer.');
                        }

                        if (typeof body.body_name !== 'string') {
                            throw new TypeError('body_name should be a string.');
                        }

                        if (body.body_name.trim().length === 0) {
                            throw new Error('body_name should not be empty.');
                        }
                    }
                },
            },
        },
        cooperation: {
            // TODO: check if JSONB is the type that we want, maybe an array of ids is enough?
            // TODO: validate for non-locals (or whatever EBs are allowed to do this)
            // TODO: max 2
            // TODO: do proper validation, either with Joi if JSONB is being used or just in here if an array of IDs is used
            type: Sequelize.JSONB,
            allowNull: true,
            defaultValue: [],
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Cooperation should be an array.');
                    }

                    for (const body of value) {
                        if (typeof body !== 'object' || body === null) {
                            throw new Error('Body is malformed.');
                        }

                        if (typeof body.body_id !== 'number') {
                            throw new TypeError('body_id should be an integer.');
                        }

                        if (typeof body.body_name !== 'string') {
                            throw new TypeError('body_name should be a string.');
                        }

                        if (body.body_name.trim().length === 0) {
                            throw new Error('body_name should not be empty.');
                        }
                    }
                },
            },
        },
        locations: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            validate: {
                isValid(locationsValue) {
                    const { error, value } = locationsSchema.validate(locationsValue);
                    if (error) {
                        throw error;
                    }

                    // oxlint-disable-next-line no-param-reassign
                    locationsValue = value;
                },
            },
        },
        type: {
            type: Sequelize.ENUM('regular', 'pilot'),
            allowNull: false,
            defaultValue: 'regular',
            validate: {
                notEmpty: { msg: 'SU type should be set.' },
                isOneOf: isOneOf(
                    ['regular', 'pilot'],
                    'SU type should be one of these: regular, pilot.',
                ),
            },
        },
        theme_category: {
            type: Sequelize.ENUM(
                'arts_creativity',
                'sustainability',
                'local_culture',
                'sports',
                'social_equity',
                'political_activism',
                'mental_health',
                'leisure',
                'personal_development',
                'volunteering',
            ),
            allowNull: false,
            defaultValue: 'leisure',
            validate: {
                notEmpty: { msg: 'Theme should be set.' },
                isOneOf: isOneOf(
                    [
                        'arts_creativity',
                        'sustainability',
                        'local_culture',
                        'sports',
                        'social_equity',
                        'political_activism',
                        'mental_health',
                        'leisure',
                        'personal_development',
                        'volunteering',
                    ],
                    'Theme should be one of these: arts_creativity, sustainability, local_culture, sports, social_equity, political_activism, mental_health, leisure, personal_development, volunteering.',
                ),
            },
        },
        theme: {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                notEmpty: { msg: 'Theme explanation should be set.' },
            },
        },
        theme_implementation: {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                notEmpty: { msg: 'Explanation of theme implementation should be set.' },
            },
        },
        learning_objectives: {
            // TODO: change this to an array of strings since we do not store anything else than the learning objective itself
            type: Sequelize.JSONB,
            validate: {
                isList: isList('Learning objectives should be a list.'),
                notEmpty: { msg: 'Learning objectives should be set.' },
                // TODO: min 2 and max 5 learning objectives
            },
        },
        status: {
            type: Sequelize.ENUM(
                'first draft',
                'first submission',
                'first approval',
                'second draft',
                'second submission',
                'second approval',
            ),
            allowNull: false,
            defaultValue: 'first draft',
            validate: {
                isOneOf: isOneOf(
                    [
                        'first draft',
                        'first submission',
                        'first approval',
                        'second draft',
                        'second submission',
                        'second approval',
                    ],
                    'Event status is not valid.',
                ),
            },
        },
        published: {
            type: Sequelize.ENUM('none', 'minimal', 'full'),
            allowNull: false,
            defaultValue: 'none',
            validate: {
                isOneOf: isOneOf(
                    ['none', 'minimal', 'full'],
                    'Event publication must be none, minimal, or full.',
                ),
            },
        },
        deleted: {
            type: Sequelize.BOOLEAN,
            set: plainSetter('deleted'),
            allowNull: false,
            defaultValue: false,
            validate: {
                isBoolean,
            },
        },
        organizers: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            validate: {
                isValid(organizersValue) {
                    const { error, value } = organizersSchema.validate(organizersValue);
                    if (error) {
                        throw error;
                    }

                    // oxlint-disable-next-line no-param-reassign
                    organizersValue = value;
                },
            },
        },
        trainers: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        questions: {
            // TODO: change this to an array of strings since we do not store anything else than the question itself
            type: Sequelize.JSONB,
            allowNull: true,
            defaultValue: [],
            // The frontend sends a name (left empty) and whether an answer is required; other keys
            // (older Summer Universities hold a type) are dropped.
            set: listOfKeysSetter('questions', ['name', 'description', 'required']),
            validate: {
                // TODO: validate for maximum of 3 questions
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Event questions should be a list.');
                    }

                    value.forEach((question, index) => {
                        const entry = `Question ${index + 1}`;
                        // The applications export reads the description of every question.
                        if (!isPlainObject(question) || question.description === undefined) {
                            throw new Error('Every question should have a description.');
                        }

                        if (typeof question.description !== 'string') {
                            throw new TypeError(`${entry}: the description should be a text.`);
                        }

                        if (question.name !== undefined && typeof question.name !== 'string') {
                            throw new Error(`${entry}: the name should be a text.`);
                        }

                        if (
                            question.required !== undefined &&
                            typeof question.required !== 'boolean'
                        ) {
                            throw new Error(`${entry}: required should be true or false.`);
                        }
                    });
                },
            },
        },
        pax_description: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        pax_confirmation: {
            type: Sequelize.ENUM(
                'no_confirmation',
                'payment',
                'ticket',
                'payment_or_ticket',
                'payment_and_ticket',
            ),
            validate: {
                isOneOf: isOneOf(
                    [
                        'no_confirmation',
                        'payment',
                        'ticket',
                        'payment_or_ticket',
                        'payment_and_ticket',
                    ],
                    'Pax confirmation should be one of these: no_confirmation, payment, ticket, payment_or_ticket, payment_and_ticket.',
                ),
            },
        },
        max_participants: {
            type: Sequelize.INTEGER,
            allowNull: true,
            defaultValue: null,
            validate: {
                isInteger: isInteger('Max amount of participants should be valid.'),
                // TODO: min 15 participants
                min: { args: [0], msg: 'Max amount of participants cannot be negative' },
            },
        },
        accepted_participants: {
            type: Sequelize.INTEGER,
            allowNull: true,
        },
        available_spots: {
            type: Sequelize.VIRTUAL,
            get() {
                return this.max_participants - this.accepted_participants;
            },
        },
        application_status: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isBetween(
                    this.application_starts,
                    this.application_ends,
                    null,
                    '[]',
                ) || this.open_call === true
                    ? 'open'
                    : 'closed'; // inclusive
            },
        },
        open_call: {
            type: Sequelize.BOOLEAN,
            set: plainSetter('open_call'),
            allowNull: true,
            defaultValue: false,
            validate: {
                isBoolean,
            },
        },
        budget: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                isText,
                ...STRING_LENGTH,
                isWebLink,
            },
        },
        programme_suct: {
            type: Sequelize.STRING,
            allowNull: false,
            validate: {
                isText,
                ...STRING_LENGTH,
                notEmpty: { msg: 'The programme for SUCT should be set.' },
                isWebLink,
            },
        },
        programme: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        activities_list: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        optional_programme: {
            // TODO: if optional_fee is given, then optional_programme is required
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        course_level: {
            type: Sequelize.ENUM('beginner', 'intermediate', 'advanced'),
            allowNull: true,
            validate: {
                isOneOf: isOneOf(
                    ['beginner', 'intermediate', 'advanced'],
                    'SU course level should be one of these: beginner, intermediate, advanced.',
                ),
            },
        },
        courses: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        accommodation_type: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                ...STRING_LENGTH,
                notEmpty: { msg: 'The type of accommodation should be set.' },
            },
        },
        special_equipment: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        university_support: {
            type: Sequelize.BOOLEAN,
            set: plainSetter('university_support'),
            allowNull: true,
            defaultValue: false,
            validate: {
                isBoolean,
            },
        },
        cancellation_rules: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        additional_regulation: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText,
            },
        },
        agreed_to_su_terms: {
            type: Sequelize.BOOLEAN,
            set: plainSetter('agreed_to_su_terms'),
            allowNull: false,
            defaultValue: false,
            validate: {
                isValid(value) {
                    if (value !== true) {
                        throw new Error('You should agree to the SU terms.');
                    }
                },
            },
        },
    },
    {
        underscored: true,
        tableName: 'events',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        validate: {
            // TODO: validate that the following fields are filled in properly;
            // firstSubmissionComplete() {
            // },
            // TODO: validate that the following fields are filled in properly;
            // secondSubmissionComplete() {
            //     if (!['first_draft', 'first_submission', 'first_approval'].includes(this.status)) {
            //         return;
            //     }
            // }
        },
    },
);

// The date validators compare dates with each other, but on update Sequelize only validates
// the attributes that changed. When one of the dates changes, validate all of them, so a
// partial edit cannot put them out of order.
const DATE_FIELDS = ['application_starts', 'application_ends', 'starts', 'ends'];
Event.beforeValidate((event, options) => {
    if (
        !Array.isArray(options.skip) ||
        DATE_FIELDS.every((field) => options.skip.includes(field))
    ) {
        return;
    }

    options.skip = options.skip.filter((field) => !DATE_FIELDS.includes(field));
});

Event.beforeValidate(async (event) => {
    // skipping these fields if they are unset, will catch it later.
    if (typeof event.url === 'string') {
        event.url = event.url.toLowerCase().trim();
    }
});

Event.afterSave(async (event, options) => {
    // Without max_participants there's no limit, even though available_spots computes to 0.
    // An event can be over capacity (max_participants lowered below the accepted count).
    if (event.max_participants !== null && event.available_spots <= 0 && event.open_call === true) {
        await event.update(
            { open_call: false },
            { hooks: false, transaction: options.transaction },
        );
    }
});

module.exports = Event;
