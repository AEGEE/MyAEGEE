const moment = require('moment');
const _ = require('lodash');
const request = require('request-promise-native');

const { User, Body, BodyMembership, MailChange, MailConfirmation } = require('../models');
const config = require('../config');
const constants = require('../lib/constants');
const helpers = require('../lib/helpers');
const errors = require('../lib/errors');
const mailer = require('../lib/mailer');
const googleWorkspace = require('../lib/google-workspace');
const logger = require('../lib/logger');
const { sequelize, Sequelize } = require('../lib/sequelize');

exports.listAllUsers = async (req, res) => {
    if (!req.permissions.hasPermission('global:view:member')) {
        return errors.makeForbiddenError(res, 'Permission global:view:member is required, but not present.');
    }

    const result = await User.findAndCountAll({
        where: helpers.filterBy(req.query.query, constants.FIELDS_TO_QUERY.MEMBER),
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query)
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count }
    });
};

exports.searchAllUsers = async (req, res) => {
    if (!req.permissions.hasPermission('global:search:member')) {
        return errors.makeForbiddenError(res, 'Permission global:search:member is required, but not present.');
    }

    const where = helpers.filterBy(req.query.query, constants.FIELDS_TO_QUERY.MEMBER);

    // Optional body_id filter: comma-separated list of body IDs.
    // When provided, only returns users who are members of at least one of the specified bodies.
    const include = [];
    if (req.query.body_id) {
        const bodyIds = req.query.body_id.split(',').map((id) => parseInt(id, 10)).filter((id) => !Number.isNaN(id));
        if (bodyIds.length > 0) {
            include.push({
                model: BodyMembership,
                where: { body_id: { [Sequelize.Op.in]: bodyIds } },
                attributes: [],
                required: true
            });
        }
    }

    const result = await User.findAndCountAll({
        where,
        ...helpers.getPagination(req.query),
        attributes: ['id', 'first_name', 'last_name', 'username', 'email', 'gsuite_id'],
        include,
        order: helpers.getSorting(req.query),
        ...(include.length > 0 && { distinct: true })
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count }
    });
};

exports.listAllUnconfirmedUsers = async (req, res) => {
    if (!req.permissions.hasPermission('global:view_unconfirmed:member')) {
        return errors.makeForbiddenError(res, 'Permission global:view_unconfirmed:member is required, but not present.');
    }

    const result = await User.findAndCountAll({
        where: {
            ...helpers.filterBy(req.query.query, constants.FIELDS_TO_QUERY.MEMBER),
            mail_confirmed_at: null
        },
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query)
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count }
    });
};

exports.getUser = async (req, res) => {
    if (!req.permissions.hasPermission('view:member') && req.user.id !== req.currentUser.id) {
        if (req.permissions.hasPermission('view_members:body')) {
            return res.json({
                success: true,
                data: {
                    id: req.currentUser.id,
                    first_name: req.currentUser.first_name,
                    last_name: req.currentUser.last_name,
                    email: req.currentUser.email,
                    notification_email: req.currentUser.notification_email
                }
            });
        }
        return errors.makeForbiddenError(res, 'Permission view:member is required, but not present.');
    }

    return res.json({
        success: true,
        data: req.currentUser
    });
};

exports.getUsersEmail = async (req, res) => {
    const correctQuery = req.query.query && typeof req.query.query === 'string' && req.query.query.trim().length > 0 && req.query.query.match(/^\d+(?:,\d+)*$/g);

    if (!correctQuery) {
        return errors.makeBadRequestError(res, 'Query should be a string of 1 id or multiple ids seperated by commas.');
    }

    const userIds = req.query.query.split(',');

    if (!req.permissions.hasPermission('global:mail:member') && Number(userIds[0]) !== req.user.id) {
        return errors.makeForbiddenError(res, 'Permission global:mail:member is required, but not present.');
    }

    const where = { id: { [Sequelize.Op.or]: userIds } };

    const result = await User.findAndCountAll({
        where,
        attributes: ['id', 'email', 'gsuite_id', 'primary_email', 'notification_email']
    });

    return res.json({
        success: true,
        data: result.rows.map((row) => _.pick(row, ['id', 'notification_email'])),
        meta: { count: result.count }
    });
};

exports.updateUser = async (req, res) => {
    if (!req.permissions.hasPermission('update:member') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    await req.currentUser.update(req.body, { fields: constants.FIELDS_TO_UPDATE.USER.UPDATE });
    return res.json({
        success: true,
        data: req.currentUser
    });
};

exports.deleteUser = async (req, res) => {
    if (!req.permissions.hasPermission('delete:member')) {
        return errors.makeForbiddenError(res, 'Permission delete:member is required, but not present.');
    }

    await req.currentUser.destroy();
    return res.json({
        success: true,
        message: 'User is deleted.'
    });
};

exports.setUserPassword = async (req, res) => {
    if (!req.permissions.hasPermission('update:member') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    const userWithPassword = await User.scope('withPassword').findByPk(req.currentUser.id);

    if (!await userWithPassword.checkPassword(req.body.old_password)) {
        return errors.makeValidationError(res, 'The old password is invalid.');
    }

    await userWithPassword.update({ password: req.body.password });

    // TODO: add a mail that the password was changed.

    return res.json({
        success: true,
        message: 'The password was changed.'
    });
};

exports.setUserActive = async (req, res) => {
    if (!req.permissions.hasPermission('update_active:member')) {
        return errors.makeForbiddenError(res, 'Permission update_active:member is required, but not present.');
    }

    const wasActive = req.currentUser.active;
    await req.currentUser.update({ active: req.body.active });

    // One button, two effects: mirror the change onto the @aegee.eu account.
    // Only on an actual change, so re-sending active=true cannot activate a
    // Google account that is still waiting for an admin's approval.
    // A Google failure never blocks: MyAEGEE is already updated, and the
    // failure goes back as google_workspace_warning for the admin to act on.
    const response = { success: true, data: req.currentUser };
    if (req.currentUser.active !== wasActive) {
        const workspace = await googleWorkspace.syncActive(req.currentUser, req.currentUser.active);
        if (workspace && !workspace.synced) {
            logger.warn({ user_id: req.currentUser.id, error: workspace.message }, 'Could not sync active status to Google Workspace');
        }
        googleWorkspace.addToResponse(response, workspace);
    }

    return res.json(response);
};

exports.setUserSuperadmin = async (req, res) => {
    if (!req.permissions.hasPermission('global:update_superadmin:member')) {
        return errors.makeForbiddenError(res, 'Permission global:update_superadmin:member is required, but not present.');
    }

    await req.currentUser.update({ superadmin: req.body.superadmin });
    return res.json({
        success: true,
        data: req.currentUser
    });
};

exports.confirmUser = async (req, res) => {
    if (!req.permissions.hasPermission('global:confirm:member')) {
        return errors.makeForbiddenError(res, 'Permission global:confirm:member is required, but not present.');
    }

    await req.currentUser.update({ mail_confirmed_at: new Date() });

    const confirmation = await MailConfirmation.findOne({
        where: { user_id: req.currentUser.id }
    });

    await confirmation.destroy();

    return res.json({
        success: true,
        data: req.currentUser
    });
};

exports.setPrimaryBody = async (req, res) => {
    if (!req.permissions.hasPermission('update:member') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    if (req.body.primary_body_id) {
        const body = await Body.findByPk(req.body.primary_body_id);
        if (!body) {
            return errors.makeNotFoundError(res, 'Body is not found.');
        }

        if (!req.currentUser.bodies.some((b) => b.id === body.id)) {
            return errors.makeForbiddenError(res, 'User is not a member of this body.');
        }

        await req.currentUser.update({ primary_body_id: body.id });
    } else {
        await req.currentUser.update({ primary_body_id: null });
    }

    return res.json({
        success: true,
        data: req.currentUser
    });
};

exports.triggerEmailChange = async (req, res) => {
    if (!req.permissions.hasPermission('update:member') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    if (!req.body.new_email) {
        return errors.makeBadRequestError(res, 'No new email is provided.');
    }

    if (constants.RESTRICTED_EMAILS.some((email) => req.body.new_email.includes(email))) {
        return errors.makeValidationError(res, 'New email can not be in one of the following domains: ' + constants.RESTRICTED_EMAILS.join(', ').trim() + '.');
    }

    const existingMail = await User.findOne({
        where: {
            email: {
                [Sequelize.Op.iLike]: req.body.new_email.trim()
            }
        }
    });

    if (existingMail) {
        return errors.makeValidationError(res, 'User with this email already exists.');
    }

    await sequelize.transaction(async (t) => {
        const mailChange = await MailChange.createForUser(req.currentUser, req.body.new_email, t);

        await mailer.sendMail({
            to: req.body.new_email,
            subject: constants.MAIL_SUBJECTS.MAIL_CHANGE,
            template: 'mail_change.html',
            parameters: {
                token: mailChange.value
            }
        });
    });

    return res.json({
        success: true,
        message: 'The mail change was triggered. Check your email.'
    });
};

exports.confirmEmailChange = async (req, res) => {
    const mailChange = await MailChange.findOne({
        where: { value: (req.body.token || '').trim() },
        include: [User]
    });

    if (!mailChange) {
        return errors.makeNotFoundError(res, 'Token is invalid.');
    }

    if (moment(mailChange.expires_at).isBefore(moment())) {
        return errors.makeNotFoundError(res, 'Token is expired.');
    }

    await sequelize.transaction(async (t) => {
        await mailChange.user.update({ email: mailChange.new_email }, { transaction: t });
        await mailChange.destroy({ transaction: t });
    });

    return res.json({
        success: true,
        message: 'Mail was changed successfully.'
    });
};

exports.createWorkspaceAccount = async (req, res) => {
    if (!req.permissions.hasPermission('update:member') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    if (!config.google_workspace.enabled) {
        return errors.makeBadRequestError(res, 'Google Workspace accounts cannot be created at the moment.');
    }

    const user = await User.findByPk(req.currentUser.id, {
        include: [
            { model: Body, as: 'bodies' },
            { model: Body, as: 'primary_body' }
        ]
    });

    if (user.gsuite_id) {
        return errors.makeBadRequestError(res, 'This member already has a Google Workspace account.');
    }

    const body = user.primary_body || user.bodies[0];
    if (!body) {
        return errors.makeValidationError(res, 'Only members of a body can get a Google Workspace account.');
    }

    try {
        await googleWorkspace.ensureAccount(user, body);
    } catch (err) {
        return errors.makeError(res, err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500, err.message);
    }

    await mailer.sendMail({
        to: config.google_workspace_notifications,
        subject: constants.MAIL_SUBJECTS.WORKSPACE_NEW_MEMBER,
        template: 'workspace_new_member.html',
        parameters: {
            member_firstname: user.first_name,
            member_lastname: user.last_name,
            user_id: user.id,
            member_email: user.email
        }
    });

    return res.json({
        success: true,
        message: `The Google Workspace account ${user.gsuite_id} was created. An admin needs to activate it before it can be used.`,
        data: user
    });
};

// Google errors keep their 4xx (e.g. 404 account not found, 403 outside the
// org unit); anything else means google-workspace or Google is unavailable.
const workspaceErrorCode = (err) => (err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502);

exports.getWorkspaceAccount = async (req, res) => {
    if (!config.google_workspace.enabled) {
        return errors.makeBadRequestError(res, 'Google Workspace is not enabled.');
    }

    if (!req.currentUser.gsuite_id) {
        return errors.makeNotFoundError(res, 'This member has no Google Workspace account.');
    }

    try {
        const account = await googleWorkspace.getAccount(req.currentUser.gsuite_id);
        return res.json({ success: true, data: account });
    } catch (err) {
        return errors.makeError(res, workspaceErrorCode(err), err.message);
    }
};

// The manual approval of a new @aegee.eu account (they are created suspended).
// Refused when MyAEGEE says the account should stay suspended: the member is
// suspended in MyAEGEE, or is in no body.
// Same permission as suspending/activating the user in MyAEGEE (setUserActive).
exports.activateWorkspaceAccount = async (req, res) => {
    if (!req.permissions.hasPermission('update_active:member')) {
        return errors.makeForbiddenError(res, 'Permission update_active:member is required, but not present.');
    }

    if (!config.google_workspace.enabled) {
        return errors.makeBadRequestError(res, 'Google Workspace is not enabled.');
    }

    if (!req.currentUser.gsuite_id) {
        return errors.makeNotFoundError(res, 'This member has no Google Workspace account.');
    }

    if (!req.currentUser.active) {
        return errors.makeValidationError(res, 'This member is suspended in MyAEGEE. Activate the user instead: that activates their Google Workspace account too.');
    }

    const bodiesCount = await BodyMembership.count({ where: { user_id: req.currentUser.id } });
    if (bodiesCount === 0) {
        return errors.makeValidationError(res, 'Only members of a body can have an active Google Workspace account.');
    }

    try {
        const account = await googleWorkspace.setAccountSuspended(req.currentUser.gsuite_id, false);
        return res.json({
            success: true,
            message: `The Google Workspace account ${req.currentUser.gsuite_id} was activated.`,
            data: { primaryEmail: account.primaryEmail, suspended: account.suspended }
        });
    } catch (err) {
        return errors.makeError(res, workspaceErrorCode(err), err.message);
    }
};

exports.subscribeListserv = async (req, res) => {
    if (!req.permissions.hasPermission('global:subscribe:listserv') && req.user.id !== req.currentUser.id) {
        return errors.makeForbiddenError(res, 'Permission update:member is required, but not present.');
    }

    if (!req.body.mailinglists) {
        return errors.makeBadRequestError(res, 'No mailinglists are provided.');
    }

    if (!Array.isArray(req.body.mailinglists)) {
        return errors.makeBadRequestError(res, 'Mailinglists must be an array of strings.');
    }

    if (req.body.mailinglists.length === 0) {
        return errors.makeValidationError(res, 'Mailinglists must not be empty.');
    }

    const mailinglists = req.body.mailinglists.map((list) => list.toUpperCase());

    if (mailinglists.some((list) => !constants.LISTSERV_LISTS.includes(list))) {
        return errors.makeValidationError(res, `Mailinglists must be one of the following: ${constants.LISTSERV_LISTS.join(', ')}.`);
    }

    try {
        await request({
            url: config.listserv_endpoint,
            method: 'POST',
            simple: false,
            form: {
                token: config.listserv_token,
                email: req.user.notification_email,
                name: `${req.user.first_name} ${req.user.last_name}`,
                lists: mailinglists.join(','),
            }
        });
    } catch (err) {
        return errors.makeInternalError(res, err);
    }

    return res.json({
        success: true,
        message: `Request for subscribing to ${mailinglists.join(', ')} has been sent.`
    });
};
