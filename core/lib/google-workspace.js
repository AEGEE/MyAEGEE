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
