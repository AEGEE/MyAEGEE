const { Sequelize, sequelize } = require('../lib/sequelize');
const Event = require('./Event');
const { INT4_MAX, isOneOf, isInteger, plainSetter } = require('../lib/validators');

function isBoolean(val) {
    if (typeof val !== 'boolean') {
        throw new TypeError('The value should be true or false.');
    }
}

const Application = sequelize.define(
    'application',
    {
        user_id: {
            allowNull: false,
            type: Sequelize.INTEGER,
            defaultValue: '',
            validate: {
                async isValid(value) {
                    if (typeof value !== 'number') {
                        throw new TypeError('User ID must be a number.');
                    }

                    const application = await Application.findOne({
                        where: {
                            event_id: this.event_id,
                            user_id: this.user_id,
                        },
                    });

                    if (application) {
                        throw new Error(
                            'The application for this event from this user already exists.',
                        );
                    }
                },
            },
        },
        body_id: {
            allowNull: false,
            type: Sequelize.INTEGER,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Body should be set.' },
                isInteger: isInteger(-INT4_MAX - 1, INT4_MAX, 'Body ID should be a number.'),
            },
        },
        first_name: {
            allowNull: false,
            type: Sequelize.STRING,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'First name should be set.' },
                len: { args: [0, 255], msg: 'First name should be at most 255 characters long.' },
            },
        },
        last_name: {
            allowNull: false,
            type: Sequelize.STRING,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Last name should be set.' },
                len: { args: [0, 255], msg: 'Last name should be at most 255 characters long.' },
            },
        },
        email: {
            allowNull: true,
            type: Sequelize.STRING,
            validate: {
                len: { args: [0, 255], msg: 'Email should be at most 255 characters long.' },
            },
        },
        body_name: {
            allowNull: false,
            type: Sequelize.STRING,
            defaultValue: '',
            validate: {
                notEmpty: { msg: 'Body name should be set.' },
                len: { args: [0, 255], msg: 'Body name should be at most 255 characters long.' },
            },
        },
        status: {
            type: Sequelize.ENUM('pending', 'accepted', 'rejected'),
            defaultValue: 'pending',
            validate: {
                isOneOf: isOneOf(
                    ['pending', 'accepted', 'rejected'],
                    'Participant status should be one of these: "pending", "accepted", "rejected".',
                ),
            },
        },
        confirmed: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            set: plainSetter('confirmed'),
            validate: {
                isBoolean,
                notAllowIfAttended(value) {
                    if (!value && this.attended) {
                        throw new Error(
                            'This application is marked as attended, you cannot mark it as not confirmed.',
                        );
                    }
                },
            },
        },
        attended: {
            type: Sequelize.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            set: plainSetter('attended'),
            validate: {
                isBoolean,
                notAllowIfNotConfirmed(value) {
                    if (value && !this.confirmed) {
                        throw new Error(
                            'This application is not marked as confirmed, you cannot mark it as attended.',
                        );
                    }
                },
            },
        },
        board_comment: {
            type: Sequelize.TEXT,
        },
        answers: {
            type: Sequelize.JSONB,
            allowNull: false,
            defaultValue: '',
            validate: {
                async isValid(value) {
                    if (!Array.isArray(value)) {
                        throw new TypeError('Answers should be an array of strings.');
                    }

                    const event = await Event.findOne({ where: { id: this.event_id } });
                    if (!event) {
                        throw new Error('Could not find event.');
                    }

                    if (event.questions.length !== value.length) {
                        throw new Error(
                            `Expected ${event.questions.length} answers, but got ${value.length}.`,
                        );
                    }

                    for (let index = 0; index < value.length; index++) {
                        switch (event.questions[index].type) {
                            case 'string':
                            case 'text': {
                                if (typeof value[index] !== 'string') {
                                    throw new TypeError(
                                        `Answer number ${index + 1} ("${event.questions[index].description}"): expected a string, got ${typeof value[index]}.`,
                                    );
                                }

                                if (
                                    value[index].trim().length === 0 &&
                                    event.questions[index].required
                                ) {
                                    throw new Error(
                                        `Answer number ${index + 1} ("${event.questions[index].description}") is empty.`,
                                    );
                                }
                                break;
                            }
                            case 'number': {
                                if (typeof value[index] !== 'number') {
                                    throw new TypeError(
                                        `Answer number ${index + 1} ("${event.questions[index].description}") should be a number, but got "${value[index]}".`,
                                    );
                                }
                                break;
                            }
                            case 'select': {
                                if (!event.questions[index].values.includes(value[index])) {
                                    throw new Error(
                                        `Answer number ${index + 1} ("${event.questions[index].description}") should be one of these: ${event.questions[index].values.join(', ')}, but got "${value[index]}".`,
                                    );
                                }
                                break;
                            }
                            case 'checkbox': {
                                if (typeof value[index] !== 'boolean') {
                                    throw new TypeError(
                                        `Answer number ${index + 1} ("${event.questions[index].description}"): type should be boolean, but got "${typeof value[index]}".`,
                                    );
                                }

                                if (value[index] !== true && event.questions[index].required) {
                                    throw new Error(
                                        `Answer number ${index + 1} ("${event.questions[index].description}"): you should agree.`,
                                    );
                                }
                                break;
                            }
                            /* istanbul ignore next -- the Event model only stores the known question types */
                            default: {
                                throw new Error(
                                    `Answer number ${index + 1} ("${event.questions[index].description}"): unknown question type: ${event.questions[index].type}`,
                                );
                            }
                        }
                    }
                },
            },
        },
        agreed_to_privacy_policy: {
            allowNull: false,
            type: Sequelize.BOOLEAN,
            defaultValue: '',
            set: plainSetter('agreed_to_privacy_policy'),
            validate: {
                isValid(value) {
                    if (value !== true) {
                        throw new Error('You should agree to Privacy Policy.');
                    }
                },
            },
        },
    },
    {
        underscored: true,
        tableName: 'applications',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
    },
);

module.exports = Application;
