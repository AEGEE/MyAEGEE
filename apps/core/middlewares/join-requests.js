const { JoinRequest, BodyMembership, User, CircleMembership, Permission } = require('../models');
const errors = require('../lib/errors');
const helpers = require('../lib/helpers');
const constants = require('../lib/constants');
const logger = require('../lib/logger');
const { reportMailFailure } = require('../lib/mail-failures');
const mailer = require('../lib/mailer');
const { Sequelize, sequelize } = require('../lib/sequelize');
const config = require('../config');

exports.listAllJoinRequests = async (req, res) => {
    if (!req.permissions.hasPermission('view:join_request')) {
        return errors.makeForbiddenError(
            res,
            'Permission view:join_request is required, but not present.',
        );
    }

    const result = await JoinRequest.findAndCountAll({
        where: {
            ...helpers.filterBy(req.query.query, constants.FIELDS_TO_QUERY.JOIN_REQUEST),
            ...helpers.findBy(req.query, constants.FIELDS_TO_FIND.JOIN_REQUEST),
            body_id: req.currentBody.id,
        },
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query, JoinRequest),
        include: [User.scope('withoutImage')],
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count },
    });
};

// The mails to the boards that are sent after the answer, until they are sent or failed.
const pendingBoardMails = new Set();

// For the tests: resolves when the mails to the boards about the join requests so far are sent or failed.
exports.waitForBoardMails = () => Promise.all(pendingBoardMails);

// Who hears about the join requests of a body: the body, and the members who process them.
const findBoardRecipients = async (body, permissions) => {
    const recipients = [body.email];

    // Fetching a permission.
    const permission = await Permission.findOne({
        where: {
            scope: 'local',
            action: 'process',
            object: 'join_request',
        },
    });

    if (!permission) {
        logger.warn('No local:process:join_request permission, only sending mail to body email.');
        return recipients;
    }

    const circles = await permissions.fetchPermissionCircles(permission);
    const localCircles = circles.filter((circle) => circle.body_id === body.id);

    if (localCircles.length === 0) {
        logger.debug('No local circles, only sending mail to body email.');
        return recipients;
    }

    const members = await User.findAll({
        where: {
            '$circle_memberships.circle_id$': {
                [Sequelize.Op.in]: localCircles.map((circle) => circle.id),
            },
        },
        include: [CircleMembership],
    });

    if (members.length === 0) {
        logger.debug(
            'No members with local:process:join_request permission, only sending mail to body email.',
        );
    }

    recipients.push(...members.map((member) => member.notification_email));
    return recipients;
};

// Tells the board about a join request after the answer, so that the member does not wait for
// the mailer. The mail carries no token, so a failure does not undo the change: it is logged
// and reported.
const tellBoardLater = ({ body, user, permissions }, request, failureMessage, send) => {
    const job = (async () => {
        try {
            await send(await findBoardRecipients(body, permissions));
        } catch (error) {
            reportMailFailure(error, failureMessage, {
                user_id: user.id,
                body_id: body.id,
                join_request_id: request.id,
            });
        }
    })().finally(() => pendingBoardMails.delete(job));
    pendingBoardMails.add(job);
};

const mailParameters = ({ body, user }) => ({
    member_firstname: user.first_name,
    member_lastname: user.last_name,
    body_name: body.name,
    body_id: body.id,
});

exports.createJoinRequest = async (req, res) => {
    if (req.currentBody.status === 'deleted') {
        return errors.makeValidationError(
            res,
            'This body is deleted and does not take join requests.',
        );
    }

    if (req.user.bodies.some((body) => body.id === req.currentBody.id)) {
        return errors.makeValidationError(res, 'You are already a member of this body.');
    }

    // A member who withdrew a request may ask again: the new request replaces the old one,
    // so that the board sees it with the date it was sent.
    const request = await sequelize.transaction(async (t) => {
        await JoinRequest.destroy({
            where: { user_id: req.user.id, body_id: req.currentBody.id, status: 'withdrawn' },
            transaction: t,
        });

        return JoinRequest.create(
            {
                user_id: req.user.id,
                body_id: req.currentBody.id,
                motivation: req.body.motivation,
            },
            { transaction: t },
        );
    });

    const context = { body: req.currentBody, user: req.user, permissions: req.permissions };
    tellBoardLater(
        context,
        request,
        'Could not tell the board about a join request',
        (recipients) =>
            mailer.sendMail({
                to: recipients,
                subject: constants.MAIL_SUBJECTS.NEW_JOIN_REQUEST,
                template: 'member_joined.html',
                parameters: mailParameters(context),
            }),
    );

    return res.json({
        success: true,
        data: request,
    });
};

// Only the member who sent a join request may change it, and only while it is pending.
// Answers the refusal, or returns null if the change is allowed.
const refuseChange = (req, res) => {
    if (req.currentJoinRequest.user_id !== req.user.id) {
        return errors.makeForbiddenError(res, 'You can only change your own join request.');
    }

    if (req.currentJoinRequest.status !== 'pending') {
        return errors.makeBadRequestError(res, 'Only a pending join request can be changed.');
    }

    return null;
};

exports.updateJoinRequest = async (req, res) => {
    const refused = refuseChange(req, res);
    if (refused) {
        return refused;
    }

    const oldMotivation = req.currentJoinRequest.motivation;
    await req.currentJoinRequest.update({
        motivation: req.body.motivation === undefined ? null : req.body.motivation,
    });
    // A number is stored as a text: answer with what is stored.
    await req.currentJoinRequest.reload();

    // The board hears about a new motivation, not about a save that changed nothing.
    if (req.currentJoinRequest.motivation !== oldMotivation) {
        const context = { body: req.currentBody, user: req.user, permissions: req.permissions };
        tellBoardLater(
            context,
            req.currentJoinRequest,
            'Could not tell the board about an updated join request',
            (recipients) =>
                mailer.sendMail({
                    to: recipients,
                    subject: constants.MAIL_SUBJECTS.JOIN_REQUEST_UPDATED,
                    template: 'join_request_updated.html',
                    parameters: mailParameters(context),
                }),
        );
    }

    return res.json({
        success: true,
        data: req.currentJoinRequest,
    });
};

// The request is kept as withdrawn, so that the board sees it. The board is not mailed.
exports.withdrawJoinRequest = async (req, res) => {
    const refused = refuseChange(req, res);
    if (refused) {
        return refused;
    }

    await req.currentJoinRequest.update({ status: 'withdrawn' });

    return res.json({
        success: true,
        data: req.currentJoinRequest,
    });
};

exports.changeRequestStatus = async (req, res) => {
    if (!req.permissions.hasPermission('process:join_request')) {
        return errors.makeForbiddenError(
            res,
            'Permission process:join_request is required, but not present.',
        );
    }

    if (!['approved', 'rejected'].includes(req.body.status)) {
        return errors.makeBadRequestError(res, 'The status is invalid.');
    }

    if (req.currentJoinRequest.status === 'withdrawn') {
        return errors.makeBadRequestError(res, 'The join request was withdrawn.');
    }

    if (req.currentJoinRequest.status !== 'pending') {
        return errors.makeBadRequestError(res, 'The join request was processed already.');
    }

    await sequelize.transaction(async (t) => {
        // if a join request is approved, then create a new body membership
        // but store the join request (for history)
        // if a join request is rejected, just delete it so a person can reapply.
        if (req.body.status === 'approved') {
            const bodyCount = await BodyMembership.count({
                where: { user_id: req.currentJoinRequest.user_id },
            });

            await BodyMembership.create(
                {
                    user_id: req.currentJoinRequest.user_id,
                    body_id: req.currentBody.id,
                },
                { transaction: t },
            );

            if (bodyCount === 0) {
                const user = await User.findByPk(req.currentJoinRequest.user_id);

                await mailer.sendMail({
                    to: user.notification_email,
                    subject: constants.MAIL_SUBJECTS.NEW_MEMBER,
                    template: 'new_member.html',
                    parameters: {
                        member_firstname: user.first_name,
                        member_lastname: user.last_name,
                        body_name: req.currentBody.name,
                        body_id: req.currentBody.id,
                    },
                });

                await mailer.sendMail({
                    to: config.google_workspace_notifications,
                    subject: constants.MAIL_SUBJECTS.WORKSPACE_NEW_MEMBER,
                    template: 'workspace_new_member.html',
                    parameters: {
                        member_firstname: user.first_name,
                        member_lastname: user.last_name,
                        user_id: user.id,
                        member_email: user.email,
                    },
                });
            }

            await req.currentJoinRequest.update({ status: req.body.status }, { transaction: t });
        } else {
            await req.currentJoinRequest.destroy();
        }
    });

    return res.json({
        success: true,
        message: `The join request was changed to "${req.body.status}".`,
    });
};
