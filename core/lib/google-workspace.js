const request = require('request-promise-native');

const config = require('../config');
const constants = require('./constants');
const logger = require('./logger');
const mailer = require('./mailer');
const { User, BodyMembership } = require('../models');

const baseUrl = () => `${config.google_workspace.url}:${config.google_workspace.port}`;

/**
 * Creates a suspended @aegee.eu account through the google-workspace service.
 * @returns {Promise<Object>} the Google user resource (primaryEmail, suspended, ...)
 * @throws {Error} with `statusCode` set to google-workspace's answer
 */
exports.createAccount = async (user, body) => {
    const response = await request({
        url: baseUrl() + '/account',
        method: 'POST',
        json: true,
        simple: false,
        resolveWithFullResponse: true,
        timeout: config.google_workspace.timeout,
        body: {
            userPK: user.id,
            givenName: user.first_name,
            familyName: user.last_name,
            recoveryEmail: user.email,
            antenna: body.name
        }
    });

    if (typeof response.body !== 'object' || !response.body.success) {
        const message = (response.body && response.body.message) || JSON.stringify(response.body);
        const err = new Error('Could not create the Google Workspace account: ' + message);
        err.statusCode = response.statusCode;
        throw err;
    }

    return response.body.data;
};

/**
 * Gives the user a Google Workspace account unless they already have one,
 * and stores its address in gsuite_id. Throws on failure so that the caller's
 * transaction is rolled back.
 * @returns {Promise<Object|null>} the created account, or null if nothing was done
 */
exports.ensureAccount = async (user, body, transaction) => {
    if (!config.google_workspace.enabled || user.gsuite_id) {
        return null;
    }

    const account = await exports.createAccount(user, body);
    await user.update({ gsuite_id: account.primaryEmail }, { transaction });
    return account;
};

/**
 * Suspends or activates the user's @aegee.eu account through google-workspace.
 * The account is never deleted, only suspended.
 * @returns {Promise<Object>} the Google user resource
 * @throws {Error} with `statusCode` set to google-workspace's answer
 */
exports.setAccountSuspended = async (email, suspended) => {
    const action = suspended ? 'suspend' : 'activate';
    const response = await request({
        url: `${baseUrl()}/account/${encodeURIComponent(email)}/${action}`,
        method: 'PUT',
        json: true,
        simple: false,
        resolveWithFullResponse: true,
        timeout: config.google_workspace.timeout
    });

    if (typeof response.body !== 'object' || !response.body.success) {
        const message = (response.body && response.body.message) || JSON.stringify(response.body);
        const err = new Error(`Could not ${action} the Google Workspace account: ${message}`);
        err.statusCode = response.statusCode;
        throw err;
    }

    return response.body.data;
};

/**
 * Reads the account's state from Google (the source of truth: a Workspace
 * admin may also change it in the Google Admin console).
 * @returns {Promise<{primaryEmail: string, suspended: boolean}>}
 * @throws {Error} with `statusCode` set to google-workspace's answer
 */
exports.getAccount = async (email) => {
    const response = await request({
        url: `${baseUrl()}/account/${encodeURIComponent(email)}`,
        method: 'GET',
        json: true,
        simple: false,
        resolveWithFullResponse: true,
        timeout: config.google_workspace.timeout
    });

    if (typeof response.body !== 'object' || !response.body.success) {
        const message = (response.body && response.body.message) || JSON.stringify(response.body);
        const err = new Error('Could not read the Google Workspace account: ' + message);
        err.statusCode = response.statusCode;
        throw err;
    }

    return response.body.data;
};

/**
 * Mirrors MyAEGEE's active flag onto the user's Google Workspace account.
 * Best effort: never throws, so that a Google failure (service down, timeout,
 * 404, bad credentials, ...) cannot stop an admin from suspending or activating
 * a member in MyAEGEE. On failure the message tells the admin to finish the
 * change by hand; the caller passes it on to the client.
 * @returns {Promise<{synced: boolean, message: string}|null>} null if there is nothing to sync
 */
exports.syncActive = async (user, active) => {
    if (!config.google_workspace.enabled || !user.gsuite_id) {
        return null;
    }

    const done = active ? 'activated' : 'suspended';
    try {
        await exports.setAccountSuspended(user.gsuite_id, !active);
        return {
            synced: true,
            message: `The Google Workspace account ${user.gsuite_id} was ${done} too.`
        };
    } catch (err) {
        return {
            synced: false,
            message: `The user was ${done} in MyAEGEE, but the Google Workspace account ${user.gsuite_id} was not: ${err.message}. `
                + `Please ${active ? 'activate' : 'suspend'} it by hand in the Google Admin console.`
        };
    }
};

/**
 * Copies a best-effort sync result onto a JSON response: google_workspace_message
 * on success, google_workspace_warning on failure (the admin must then finish
 * the change by hand). Several results (e.g. deleting a body) are joined with
 * newlines.
 */
exports.addToResponse = (response, workspace) => {
    if (!workspace) {
        return;
    }

    const field = workspace.synced ? 'google_workspace_message' : 'google_workspace_warning';
    response[field] = response[field] ? `${response[field]}\n${workspace.message}` : workspace.message;
};

/**
 * Suspends the @aegee.eu account of a user who is no longer in any body.
 * Best effort, like syncActive: never throws.
 * @returns {Promise<{synced: boolean, message: string}|null>} null if there is nothing to sync
 */
exports.suspendAfterLastBody = async (user) => {
    if (!config.google_workspace.enabled || !user.gsuite_id) {
        return null;
    }

    const who = `${user.first_name} ${user.last_name}`;
    try {
        await exports.setAccountSuspended(user.gsuite_id, true);
        return {
            synced: true,
            message: `${who} is no longer a member of any body, so their Google Workspace account ${user.gsuite_id} was suspended.`
        };
    } catch (err) {
        return {
            synced: false,
            message: `${who} is no longer a member of any body, but their Google Workspace account ${user.gsuite_id} `
                + `could not be suspended: ${err.message}. Please suspend it by hand in the Google Admin console.`
        };
    }
};

/**
 * Call after a user lost a body membership, however it happened (left it,
 * was removed, the body was deleted). If it was their last body, suspends
 * their @aegee.eu account and tells the Google Workspace admins by mail,
 * including whether the suspension worked. Never throws: leaving a body must
 * not fail because of Google or the mailer.
 * @returns {Promise<{synced: boolean, message: string}|null>} the suspension result, null if nothing was done
 */
exports.afterLeavingBody = async (userId) => {
    const bodiesLeft = await BodyMembership.count({ where: { user_id: userId } });
    if (bodiesLeft > 0) {
        return null;
    }

    const user = await User.findByPk(userId);
    if (!user || !user.gsuite_id) {
        return null;
    }

    const workspace = await exports.suspendAfterLastBody(user);
    if (workspace && !workspace.synced) {
        logger.warn({ user_id: user.id, error: workspace.message }, 'Could not suspend the Google Workspace account after the last body');
    }

    try {
        await mailer.sendMail({
            to: config.google_workspace_notifications,
            subject: constants.MAIL_SUBJECTS.WORKSPACE_DELETED_MEMBER,
            template: 'workspace_deleted_member.html',
            parameters: {
                member_firstname: user.first_name,
                member_lastname: user.last_name,
                user_id: user.id,
                member_workspace_email: user.gsuite_id,
                workspace_status: workspace ? workspace.message : null
            },
        });
    } catch (err) {
        logger.error({ user_id: user.id, err }, 'Could not notify the Google Workspace admins about a member without a body');
    }

    return workspace;
};
