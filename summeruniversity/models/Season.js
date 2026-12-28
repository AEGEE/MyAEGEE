const moment = require('moment');

const { Sequelize, sequelize } = require('../lib/sequelize');
const {
    isInteger, plainSetter, isBoolean, isText, dateSetter, isDate, areDates
} = require('../lib/validators');
const { isSubmissionOpen } = require('../lib/schedule');

// Every STRING column is a varchar(255): longer values are a validation error, not a database error.
const STRING_LENGTH = {
    len: { args: [0, 255], msg: 'This text should be at most 255 characters long.' }
};

// An optional date; `name` starts the message for a value that is no date.
const dateColumn = (field, name) => ({
    type: Sequelize.DATE,
    set: dateSetter(field),
    allowNull: true,
    validate: {
        isDate: isDate(`${name} should be valid.`)
    }
});

// A model validator for two dates in order. It leaves dates that are not set or not valid alone.
const isAfter = (later, earlier, message) => function checkOrder() {
    if (areDates(this[earlier], this[later]) && moment(this[later]).isSameOrBefore(this[earlier])) {
        throw new Error(message);
    }
};

const Season = sequelize.define(
    'season',
    {
        year: {
            type: Sequelize.INTEGER,
            allowNull: false,
            unique: true,
            validate: {
                isInteger: isInteger('Season year should be a valid year.'),
                min: { args: [2000], msg: 'Season year should be a valid year.' }
            }
        },
        name: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: '',
            validate: {
                isText,
                ...STRING_LENGTH,
                notEmpty: { msg: 'Season name should be set.' }
            }
        },
        active: {
            type: Sequelize.BOOLEAN,
            set: plainSetter('active'),
            allowNull: false,
            defaultValue: false,
            validate: {
                isBoolean
            }
        },
        // From when until when members can submit a Summer University, and organizers can edit it.
        first_submission_starts: dateColumn('first_submission_starts', 'First submission start'),
        first_submission_ends: dateColumn('first_submission_ends', 'First submission end'),
        // From when until when organizers can do their second submission.
        second_submission_starts: dateColumn('second_submission_starts', 'Second submission start'),
        second_submission_ends: dateColumn('second_submission_ends', 'Second submission end'),
        // From when others see what SUCT published. Until then it is only prepared.
        minimal_publication_starts: dateColumn('minimal_publication_starts', 'Minimal publication date'),
        full_publication_starts: dateColumn('full_publication_starts', 'Full publication date'),
        // The application period of every Summer University that has none of its own.
        application_period_starts: dateColumn('application_period_starts', 'Application period start'),
        application_period_ends: dateColumn('application_period_ends', 'Application period end'),
        // Whether members can submit a Summer University for this season now.
        submission_open: {
            type: Sequelize.VIRTUAL,
            get() {
                return isSubmissionOpen(this);
            }
        }
    },
    {
        underscored: true,
        tableName: 'seasons',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        validate: {
            // Model validators, so they also run when only one of the two dates is updated.
            firstSubmissionOrder: isAfter('first_submission_ends', 'first_submission_starts', 'The first submission cannot end before or at the same time it starts.'),
            secondSubmissionOrder: isAfter('second_submission_ends', 'second_submission_starts', 'The second submission cannot end before or at the same time it starts.'),
            publicationOrder() {
                if (areDates(this.minimal_publication_starts, this.full_publication_starts) && moment(this.full_publication_starts).isBefore(this.minimal_publication_starts)) {
                    throw new Error('The full publication cannot be before the minimal publication.');
                }
            },
            applicationPeriodComplete() {
                if (Boolean(this.application_period_starts) !== Boolean(this.application_period_ends)) {
                    throw new Error('The application period needs both a start and an end.');
                }
            },
            // Without a date for the full publication, everything is shown from the minimal one.
            applicationAfterPublication() {
                const publication = this.full_publication_starts || this.minimal_publication_starts;
                if (areDates(publication, this.application_period_ends) && moment(this.application_period_ends).isSameOrBefore(publication)) {
                    throw new Error('The application period cannot end before or at the same time as the publication: nobody could apply.');
                }
            },
            applicationPeriodOrder: isAfter('application_period_ends', 'application_period_starts', 'Application period cannot end before or at the same time it starts.')
        }
    }
);

module.exports = Season;
