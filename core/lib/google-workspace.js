const request = require('request-promise-native');

const config = require('../config');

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
        resolveWithFullResponse: true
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
 * Mirrors MyAEGEE's active flag onto the user's Google Workspace account.
 * Best effort: never throws, so that a Google failure cannot stop an admin
 * from suspending a member in MyAEGEE. The caller reports the result.
 * @returns {Promise<{synced: boolean, message: string}|null>} null if there is nothing to sync
 */
exports.syncActive = async (user, active) => {
    if (!config.google_workspace.enabled || !user.gsuite_id) {
        return null;
    }

    try {
        await exports.setAccountSuspended(user.gsuite_id, !active);
        return {
            synced: true,
            message: `The Google Workspace account ${user.gsuite_id} was ${active ? 'activated' : 'suspended'} too.`
        };
    } catch (err) {
        return { synced: false, message: err.message };
    }
};
