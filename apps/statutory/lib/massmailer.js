const core = require('./core');
const errors = require('./errors');
const mailer = require('./mailer');
const logger = require('./logger');
const constants = require('./constants');
const helpers = require('./helpers');
const { Application } = require('../models');

exports.sendAll = async (req, res) => {
    if (!req.permissions.use_massmailer) {
        return errors.makeForbiddenError(res, 'You cannot access massmailer.');
    }

    if (typeof req.body.text !== 'string' || req.body.text.trim().length === 0) {
        return errors.makeBadRequestError(res, 'Please provide an email body.');
    }

    if (typeof req.body.subject !== 'string' || req.body.subject.trim().length === 0) {
        return errors.makeBadRequestError(res, 'Please provide an email subject.');
    }

    // Without a filter, the mails go to every application that is not cancelled. A filter of
    // another kind is refused, so that a broken filter does not mail everybody.
    if (req.body.filter === undefined) {
        req.body.filter = {};
    } else if (!helpers.isObject(req.body.filter) || Array.isArray(req.body.filter)) {
        return errors.makeBadRequestError(res, 'The filter should be an object.');
    }

    if (req.body.reply_to !== undefined && typeof req.body.reply_to !== 'string') {
        return errors.makeBadRequestError(res, 'The reply-to address should be a text.');
    }

    const filterError = helpers.getFilterError(
        req.body.filter,
        constants.ALLOWED_APPLICATION_FILTER_FIELDS,
    );
    if (filterError) {
        return errors.makeBadRequestError(res, filterError);
    }

    // Filter object, the default one is filtering out cancelled applications.
    const baseObject = { cancelled: false };

    // Then applying the filter the user has passed
    const filterObject = Object.assign(baseObject, req.body.filter);

    // Then filter application based on that filter, always within this event.
    const applications = await Application.findAll({
        where: { ...filterObject, event_id: req.event.id },
    });

    logger.info({ count: applications.length }, 'Sending mass mailer to users');

    if (applications.length === 0) {
        return errors.makeBadRequestError(res, 'No users match this filter.');
    }

    const to = [];
    const userIds = applications.map((application) => application.user_id).toString();
    const mails = await core.getMails(req, userIds);
    const bodies = [];

    for (const application of applications) {
        const user = mails.find((m) => application.user_id === m.id);

        if (!user) {
            logger.warn({ user_id: application.user_id }, 'Could not find user');
            continue;
        }

        const typeAndOrder = application.participant_type
            ? application.participant_type + ' (' + application.participant_order + ')'
            : 'not set';
        const text = req.body.text
            .replaceAll(/\{first_name\}/gi, application.first_name)
            .replaceAll(/\{last_name\}/gi, application.last_name)
            .replaceAll(/\{participant_type_order\}/gi, typeAndOrder)
            .replaceAll(/\{body_name\}/gi, application.body_name)
            .replaceAll(/\{statutory_id\}/gi, application.statutory_id);

        // Using the custom mailer template, it accepts only email_body as a parameter
        // and sends the body as it was passed.
        to.push(user.notification_email);
        bodies.push({ email_body: text });
    }

    logger.info({ count: bodies.length }, 'Prepared letters');

    if (to.length === 0) {
        return errors.makeInternalError(
            res,
            'Could not find the email addresses of the users matching this filter.',
        );
    }

    try {
        await mailer.sendMail({
            reply_to: req.body.reply_to,
            to,
            subject: req.body.subject,
            template: 'custom.html',
            parameters: bodies,
        });
    } catch (error) {
        // The mailer can fail after it sent some of the mails: the sender cannot know which.
        logger.error(
            { err: error, event_id: req.event.id, count: bodies.length },
            'The mailer did not take the mass mail',
        );
        return errors.makeInternalError(
            res,
            'The mailer did not take the mails. Some of them may have been sent.',
        );
    }

    return res.json({
        success: true,
        message: 'Mail was sent successfully.',
        meta: { sent: bodies.length },
    });
};
