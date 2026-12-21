const moment = require('moment');

const { Sequelize, sequelize } = require('../lib/sequelize');
const { isWebLink } = require('../lib/links');
const {
    INT4_MAX,
    isOneOf,
    isText,
    isInteger,
    isDecimal,
    dateSetter,
    dateValidator,
    plainSetter,
    isPlainObject,
    pickKeys,
} = require('../lib/validators');

function isBoolean(val) {
    if (typeof val !== 'boolean') {
        throw new TypeError('The value should be true or false.');
    }
}

const Event = sequelize.define(
    'event',
    {
        name: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event name should be set.' },
                isText: isText('Event name should be a text.'),
                len: { args: [0, 255], msg: 'Event name should be at most 255 characters long.' },
            },
        },
        url: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                len: { args: [0, 255], msg: 'Event URL should be at most 255 characters long.' },
                isText: isText('Event URL should be a text.'),
                isValid(value) {
                    if (!value || typeof value !== 'string') {
                        return;
                    }

                    if (!/^[a-zA-Z0-9-]+$/.test(value)) {
                        throw new Error(
                            'Event URL should only contain numbers, letters and dashes.',
                        );
                    }

                    if (/^[0-9-]+$/.test(value)) {
                        throw new Error('Event URL cannot contain numbers only.');
                    }
                },
            },
            unique: true,
        },
        image: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                len: {
                    args: [0, 255],
                    msg: 'Image file name should be at most 255 characters long.',
                },
            },
        },
        description: {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event description should be set.' },
                isText: isText('Event description should be a text.'),
            },
        },
        application_starts: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            set: dateSetter('application_starts'),
            validate: {
                isDateInput: dateValidator(
                    'Event application starts date should be a date (YYYY-MM-DD, with a time if needed).',
                ),
                notEmpty: { msg: 'Event application starts date should be set.' },
                isDate: { msg: 'Event application starts date should be set.' },
            },
        },
        application_ends: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            set: dateSetter('application_ends'),
            validate: {
                isDateInput: dateValidator(
                    'Event application ends date should be a date (YYYY-MM-DD, with a time if needed).',
                ),
                notEmpty: { msg: 'Event application ends date should be set.' },
                isDate: { msg: 'Event application ends date should be set.' },
                laterThanApplicationStart(val) {
                    if (this.has_applications === false) {
                        return;
                    }

                    if (moment(val).isSameOrBefore(this.application_starts)) {
                        throw new Error(
                            'Application period cannot start after or at the same time it ends.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (this.has_applications === false) {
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
            allowNull: false,
            defaultValue: '',
            set: dateSetter('starts'),
            validate: {
                isDateInput: dateValidator(
                    'Event start date should be a date (YYYY-MM-DD, with a time if needed).',
                ),
                notEmpty: { msg: 'Event start date should be set.' },
                isDate: { msg: 'Event start date should be valid.' },
            },
        },
        ends: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            set: dateSetter('ends'),
            validate: {
                isDateInput: dateValidator(
                    'Event end date should be a date (YYYY-MM-DD, with a time if needed).',
                ),
                notEmpty: { msg: 'Event end date should be set.' },
                isDate: { msg: 'Event end date should be valid.' },
                laterThanStart(val) {
                    if (moment(val).isSameOrBefore(this.starts)) {
                        throw new Error('Event cannot start after or at the same time it ends.');
                    }
                },
            },
        },
        fee: {
            type: Sequelize.DECIMAL,
            allowNull: true,
            defaultValue: 0,
            validate: {
                isDecimal: isDecimal('Fee should be valid.'),
                min: { args: [0], msg: 'Fee cannot be negative' },
            },
        },
        optional_fee: {
            type: Sequelize.DECIMAL,
            allowNull: true,
            defaultValue: 0,
            validate: {
                isDecimal: isDecimal('Optional fee should be valid.'),
                min: { args: [0], msg: 'Optional fee cannot be negative' },
            },
        },
        organizing_bodies: {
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
        locations: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            // Only the documented keys are stored.
            set(value) {
                this.setDataValue(
                    'locations',
                    Array.isArray(value)
                        ? value.map((location) => {
                              const picked = pickKeys(location, ['name', 'position']);
                              return isPlainObject(picked) && 'position' in picked
                                  ? {
                                        ...picked,
                                        position: pickKeys(picked.position, ['lat', 'lng']),
                                    }
                                  : picked;
                          })
                        : value,
                );
            },
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Locations should be an array.');
                    }

                    for (const position of value) {
                        if (!isPlainObject(position)) {
                            throw new Error('Position is malformed.');
                        }

                        if (typeof position.name !== 'string') {
                            throw new TypeError('Name is invalid.');
                        }

                        if (position.name.trim().length === 0) {
                            throw new Error('Name should be presented.');
                        }

                        if (!isPlainObject(position.position)) {
                            throw new Error('Position.position is malformed.');
                        }

                        if (typeof position.position.lat !== 'number') {
                            throw new TypeError('Latitude is malformed.');
                        }

                        if (typeof position.position.lng !== 'number') {
                            throw new TypeError('Longitude is malformed.');
                        }
                    }
                },
            },
        },
        type: {
            type: Sequelize.ENUM('training', 'nwm', 'conference', 'cultural', 'thematic'),
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event type should be set.' },
                isOneOf: isOneOf(
                    ['training', 'nwm', 'conference', 'cultural', 'thematic'],
                    'Event type should be one of these: training, nwm, conference, cultural, thematic.',
                ),
            },
        },
        status: {
            type: Sequelize.ENUM('draft', 'submitted', 'published'),
            allowNull: false,
            defaultValue: 'draft',
            validate: {
                isOneOf: isOneOf(
                    ['draft', 'submitted', 'published'],
                    'Event status should be one of these: "draft", "submitted", "published".',
                ),
            },
        },
        publication_date: {
            type: Sequelize.DATE,
            allowNull: true,
            set: dateSetter('publication_date'),
            validate: {
                isDateInput: dateValidator('Event publication date should be valid.'),
                isDate: { msg: 'Event publication date should be valid.' },
            },
        },
        deleted: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            set: plainSetter('deleted'),
            validate: {
                isBoolean,
            },
        },
        organizers: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Organizers should be an array.');
                    }

                    if (value.length === 0) {
                        throw new Error('At least 1 organizer should be presented.');
                    }

                    for (const organizer of value) {
                        if (typeof organizer !== 'object' || organizer === null) {
                            throw new Error('Organizer is malformed.');
                        }

                        if (!organizer.user_id || typeof organizer.user_id !== 'number') {
                            throw new Error('user_id is malformed.');
                        }

                        if (!organizer.first_name || typeof organizer.first_name !== 'string') {
                            throw new Error('first_name is malformed.');
                        }

                        if (!organizer.last_name || typeof organizer.last_name !== 'string') {
                            throw new Error('last_name is malformed.');
                        }

                        if (
                            organizer.comment !== undefined &&
                            typeof organizer.comment !== 'string'
                        ) {
                            throw new TypeError('comment is malformed.');
                        }
                    }
                },
            },
        },
        questions: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            // Only the documented keys are stored (the edit form adds a `name` of its own).
            set(value) {
                this.setDataValue(
                    'questions',
                    Array.isArray(value)
                        ? value.map((question) =>
                              pickKeys(question, ['type', 'description', 'required', 'values']),
                          )
                        : value,
                );
            },
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Event questions should be an array of strings.');
                    }

                    for (let index = 0; index < value.length; index++) {
                        const question = value[index];
                        /* Question structure
                    {
                        type: 'string|text|number|checkbox|select',
                        description: 'a line that will appear as a label',
                        required: 'boolean',
                        values: ['an array of strings, required for select']
                    }
                    */

                        if (!isPlainObject(question)) {
                            throw new Error(`Question ${index + 1}: should be an object.`);
                        }

                        if (
                            typeof question.description !== 'string' ||
                            question.description.trim().length === 0
                        ) {
                            throw new Error(`Question ${index + 1}: description should be set.`);
                        }

                        if (typeof question.type !== 'string') {
                            throw new TypeError(`Question ${index + 1}: type should be set.`);
                        }

                        if (typeof question.required !== 'boolean') {
                            throw new TypeError(
                                `Question ${index + 1}: required is not a boolean.`,
                            );
                        }

                        switch (question.type) {
                            case 'string':
                            case 'text':
                            case 'checkbox':
                            case 'number': {
                                break;
                            }
                            case 'select': {
                                if (!Array.isArray(question.values)) {
                                    throw new TypeError(
                                        `Question ${index + 1}: values is not an array.`,
                                    );
                                }

                                for (const val of question.values) {
                                    if (typeof val !== 'string' || val.trim().length === 0) {
                                        throw new Error(
                                            `Question ${index + 1}: some of the values are empty.`,
                                        );
                                    }
                                }
                                break;
                            }
                            default: {
                                throw new Error(
                                    `Question ${index + 1}: invalid question type: "${question.type}"`,
                                );
                            }
                        }
                    }
                },
            },
        },
        max_participants: {
            type: Sequelize.INTEGER,
            allowNull: true,
            defaultValue: null,
            validate: {
                isInteger: isInteger(
                    -INT4_MAX - 1,
                    INT4_MAX,
                    'Max amount of participants should be valid.',
                ),
                max: {
                    args: [INT4_MAX],
                    msg: `Max amount of participants cannot be more than ${INT4_MAX}.`,
                },
                min: { args: [0], msg: 'Max amount of participants cannot be negative' },
            },
        },
        application_status: {
            type: Sequelize.VIRTUAL,
            get() {
                // An event without applications is never open for them, whatever dates it holds.
                if (this.has_applications === false) {
                    return 'closed';
                }

                return moment().isBetween(
                    this.application_starts,
                    this.application_ends,
                    null,
                    '[]',
                )
                    ? 'open'
                    : 'closed'; // inclusive
            },
        },
        budget: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: { isWebLink },
        },
        programme: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: { isWebLink },
        },
        optional_programme: {
            type: Sequelize.TEXT,
            allowNull: true,
            validate: {
                isText: isText('Optional programme should be a text.'),
            },
        },
        link_info_travel_country: {
            type: Sequelize.TEXT, // some links can reach 255 chars
            allowNull: true,
            validate: { isWebLink },
        },
        meals_per_day: {
            type: Sequelize.INTEGER,
            allowNull: true,
            defaultValue: 0,
            validate: {
                isInteger: isInteger(
                    -INT4_MAX - 1,
                    INT4_MAX,
                    'Number of meals per day should be valid.',
                ),
                min: { args: [0], msg: 'Number of meals per day cannot be negative.' },
                max: { args: [4], msg: 'You cannot offer more than 4 meals per day.' },
            },
        },
        vegetarian: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            set: plainSetter('vegetarian'),
            validate: {
                isBoolean,
            },
        },
        accommodation_type: {
            type: Sequelize.STRING,
            allowNull: true,
            defaultValue: '',
            validate: {
                len: {
                    args: [0, 255],
                    msg: 'Accommodation type should be at most 255 characters long.',
                },
                isText: isText('Accommodation type should be a text.'),
            },
        },
        method: {
            type: Sequelize.ENUM('in person', 'online'),
            allowNull: false,
            defaultValue: 'in person',
            validate: {
                isOneOf: isOneOf(
                    ['in person', 'online'],
                    'Event method should be one of these: "in person", "online".',
                ),
            },
        },
        is_european_event: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
            set: plainSetter('is_european_event'),
            validate: {
                isBoolean,
            },
        },
        has_applications: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: true,
            set: plainSetter('has_applications'),
            validate: {
                isBoolean,
            },
        },
    },
    {
        underscored: true,
        tableName: 'events',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        validate: {
            everything_set_for_in_person_events() {
                if (this.method === 'online') {
                    return;
                }

                if (typeof this.accommodation_type !== 'string') {
                    throw new TypeError('Accommodation type should be a string.');
                }

                if (this.accommodation_type.trim().length === 0) {
                    throw new Error(
                        'The type of accommodation should be set. Use "none" if you do not provide any.',
                    );
                }
            },
            is_budget_set() {
                if (this.status === 'draft' || this.method === 'online') {
                    return;
                }

                if (typeof this.budget !== 'string') {
                    throw new TypeError(
                        'Budget should be a string when the event status is not "draft".',
                    );
                }

                if (this.budget.trim().length === 0) {
                    throw new Error('Budget cannot be empty when the event status is not "draft".');
                }
            },
            is_programme_set() {
                if (this.status === 'draft') {
                    return;
                }

                if (typeof this.programme !== 'string') {
                    throw new TypeError(
                        'Programme should be a string when the event status is not "draft".',
                    );
                }

                if (this.programme.trim().length === 0) {
                    throw new Error(
                        'Programme cannot be empty when the event status is not "draft".',
                    );
                }
            },
        },
    },
);

// The date validators compare dates with each other, but on update Sequelize only validates
// the attributes that changed. When one of the dates changes, validate all of them, so a
// partial edit cannot put them out of order. The application dates of an event without
// applications mean nothing (the edit form rewrites them on every save), so their checks
// skip such an event; when it starts to take applications, the dates are checked again.
const DATE_FIELDS = ['application_starts', 'application_ends', 'starts', 'ends'];
const DATE_TRIGGERS = [...DATE_FIELDS, 'has_applications'];
Event.beforeValidate((event, options) => {
    if (
        !Array.isArray(options.skip) ||
        DATE_TRIGGERS.every((field) => options.skip.includes(field))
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

    if (event.method === 'in person') {
        if (event.fee === null || event.fee === undefined) {
            event.fee = 0;
        }
        if (event.meals_per_day === null || event.meals_per_day === undefined) {
            event.meals_per_day = 0;
        }
        if (event.accommodation_type === null || event.accommodation_type === undefined) {
            event.accommodation_type = '';
        }
        // In-person events always take applications; a value that is not a boolean is
        // left for the validator.
        if (
            typeof event.has_applications === 'boolean' ||
            event.has_applications === null ||
            event.has_applications === undefined
        ) {
            event.has_applications = true;
        }
    }
});

Event.beforeCreate(async (event) => {
    if (event.method === 'online') {
        event.is_european_event = false;
    }
});

module.exports = Event;
