const moment = require('moment-timezone');

moment.tz.setDefault('CET');

const { Sequelize, sequelize } = require('../lib/sequelize');
const { isWebLink } = require('../lib/links');

// A lot of workarounds here like this one:
// allowNull: false,
// defaultValue: '',
// validate: { notEmpty: 'some-validation' }
// This is an unresolved bug in Sequelize, here is more info on that:
// https://github.com/sequelize/sequelize/issues/1500#issuecomment-347843945
// TODO: Refactor this after this bug will be resolved.

const Event = sequelize.define(
    'event',
    {
        name: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event name should be set.' },
            },
        },
        starts: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event start date should be set.' },
                isDate: { msg: 'Event start date should be valid.' },
            },
        },
        ends: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event end date should be set.' },
                isDate: { msg: 'Event end date should be valid.' },
                laterThanStart(val) {
                    if (moment(val).isSameOrBefore(this.starts)) {
                        throw new Error('Event cannot start after or at the same time it ends.');
                    }
                },
            },
        },
        description: {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event description should be set.' },
            },
        },
        booklet_folder: {
            type: Sequelize.STRING,
            allowNull: true,
            validate: {
                isWebLink,
            },
        },
        status: {
            type: Sequelize.ENUM('draft', 'published'),
            allowNull: false,
            defaultValue: 'draft',
            validate: {
                isIn: {
                    args: [['draft', 'published']],
                    msg: 'Event status should be one of these: "draft", "published".',
                },
            },
        },
        publication_date: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isDate: { msg: 'Event publication date should be valid.' },
            },
        },
        application_period_starts: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event application starts date should be set.' },
                isDate: { msg: 'Event application starts date should be set.' },
            },
        },
        application_period_ends: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event application ends date should be set.' },
                isDate: { msg: 'Event application ends date should be set.' },
                laterThanApplicationStart(val) {
                    if (moment(val).isSameOrBefore(this.application_period_starts)) {
                        throw new Error(
                            'Application period cannot start after or at the same time it ends.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Application period cannot end before or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        board_approve_deadline: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event board approve deadline should be set.' },
                isDate: { msg: 'Event board approve deadline should be set.' },
                laterThanApplicationEnd(val) {
                    if (moment(val).isSameOrBefore(this.application_period_ends)) {
                        throw new Error(
                            'Board approve deadline cannot be after or at the same time the aplication period ends.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Board approve deadline cannot be before or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        participants_list_publish_deadline: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Participants list publish deadline should be set.' },
                isDate: { msg: 'Participants list publish deadline should be set.' },
                beforeEventStart(val) {
                    if (moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Participants list publish deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        application_status_revealed_at: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isDate: { msg: 'Application status reveal date should be valid.' },
            },
        },
        memberslist_submission_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error(
                            'Event is Agora, but the members list submission deadline is not set.',
                        );
                    }

                    if (!moment(val).isValid()) {
                        throw new Error(
                            'Event is Agora, but the members list submission deadline is invalid.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Members list submission deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        draft_proposal_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error(
                            'Event is Agora, but the draft proposal deadline is not set.',
                        );
                    }

                    if (!moment(val).isValid()) {
                        throw new Error(
                            'Event is Agora, but the draft proposal deadline is invalid.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Draft proposal deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        final_proposal_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error(
                            'Event is Agora, but the final proposal deadline is not set.',
                        );
                    }

                    if (!moment(val).isValid()) {
                        throw new Error(
                            'Event is Agora, but the final proposal deadline is invalid.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Final proposal deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
                afterDraftProposalDeadline(val) {
                    if (val && moment(val).isBefore(this.draft_proposal_deadline)) {
                        throw new Error(
                            'Final proposal deadline cannot be before the draft proposal deadline.',
                        );
                    }
                },
            },
        },
        candidature_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error('Event is Agora, but the candidature deadline is not set.');
                    }

                    if (!moment(val).isValid()) {
                        throw new Error('Event is Agora, but the candidature deadline is invalid.');
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Candidature deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        booklet_publication_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error(
                            'Event is Agora, but the booklet publication deadline is not set.',
                        );
                    }

                    if (!moment(val).isValid()) {
                        throw new Error(
                            'Event is Agora, but the booklet publication deadline is invalid.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Booklet publication deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
            },
        },
        updated_booklet_publication_deadline: {
            type: Sequelize.DATE,
            allowNull: true,
            validate: {
                isValidForAgora(val) {
                    if (this.type !== 'agora') {
                        return;
                    }

                    if (!val) {
                        throw new Error(
                            'Event is Agora, but the booklet publication deadline is not set.',
                        );
                    }

                    if (!moment(val).isValid()) {
                        throw new Error(
                            'Event is Agora, but the booklet publication deadline is invalid.',
                        );
                    }
                },
                beforeEventStart(val) {
                    if (val && moment(val).isSameOrAfter(this.starts)) {
                        throw new Error(
                            'Booklet publication deadline cannot be after or at the same time the event starts.',
                        );
                    }
                },
                afterBookletPublicationDeadline(val) {
                    if (val && moment(val).isBefore(this.booklet_publication_deadline)) {
                        throw new Error(
                            'Updated booklet publication deadline cannot be before the booklet publication deadline.',
                        );
                    }
                },
            },
        },
        locations: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: [],
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Locations should be an array.');
                    }

                    for (const position of value) {
                        if (typeof position !== 'object' || position === null) {
                            throw new Error('Position is malformed.');
                        }

                        if (typeof position.name !== 'string') {
                            throw new TypeError('Name is invalid.');
                        }

                        if (position.name.trim().length === 0) {
                            throw new Error('Name should be presented.');
                        }

                        if (typeof position.position !== 'object' || position.position === null) {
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
        body_id: {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Body ID should be set.' },
                isInt: { msg: 'Body ID should be a number.' },
                min: { args: [0], msg: 'Body ID cannot be negative.' },
            },
        },
        questions: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: '',
            validate: {
                isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Event questions should be an array of strings.');
                    }

                    if (value.length === 0) {
                        throw new Error('At least one question should be presented.');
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

                        if (
                            typeof question !== 'object' ||
                            question === null ||
                            Array.isArray(question)
                        ) {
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
                                    `Question ${index + 1}: the type should be one of these: string, text, number, checkbox, select.`,
                                );
                            }
                        }
                    }
                },
            },
        },
        fee: {
            type: Sequelize.DECIMAL,
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event fee should be set.' },
                isNumeric: { msg: 'Event fee should be valid.' },
                min: { args: [0], msg: 'Event fee cannot be negative' },
            },
        },
        type: {
            type: Sequelize.ENUM('agora', 'epm', 'spm'),
            allowNull: false,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Event type should be set.' },
                isIn: {
                    args: [['agora', 'epm', 'spm']],
                    msg: 'Event type should be one of these: "agora", "epm", "spm".',
                },
            },
        },
        previous_agora_id: {
            type: Sequelize.INTEGER,
            allowNull: true,
            validate: {
                isInt: { msg: 'Previous Agora ID should be a number.' },
            },
        },
        vegetarian: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        image_id: {
            allowNull: true,
            type: Sequelize.INTEGER,
            validate: {
                isInt: { msg: 'Image ID should be a number.' },
            },
        },
        memberslist_edit_deadline: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment(this.starts).subtract(14, 'day').toDate(); // inclusive
            },
        },
        can_apply: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isBetween(
                    this.application_period_starts,
                    this.application_period_ends,
                    null,
                    '[]',
                ); // inclusive
            },
        },
        can_approve_members: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isBetween(
                    this.application_period_starts,
                    this.board_approve_deadline,
                    null,
                    '[]',
                ); // inclusive
            },
        },
        can_see_participants_list: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isAfter(this.participants_list_publish_deadline);
            },
        },
        can_upload_memberslist: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isBetween(
                    this.application_period_starts,
                    this.memberslist_submission_deadline,
                    null,
                    '[]',
                ); // inclusive
            },
        },
        can_edit_memberslist: {
            type: Sequelize.VIRTUAL,
            get() {
                return moment().isBetween(
                    this.application_period_starts,
                    this.memberslist_edit_deadline,
                    null,
                    '[]',
                ); // inclusive
            },
        },
        url: {
            type: Sequelize.STRING,
            allowNull: false,
            unique: {
                args: true,
                msg: 'URL is already taken',
            },
            validate: {
                isValid(value) {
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
        },
    },
    {
        underscored: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
    },
);

Event.beforeValidate(async (event) => {
    // skipping these fields if they are unset, will catch it later.
    if (typeof event.url === 'string') {
        event.url = event.url.toLowerCase().trim();
    }
});

module.exports = Event;
