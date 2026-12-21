const { request } = require('./http');

const config = require('../config');

module.exports.getMyProfile = async (req) => {
    const myProfileBody = await request({
        url: config.core.url + ':' + config.core.port + '/members/me',
        method: 'GET',
        headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'X-Auth-Token': req.headers['x-auth-token'],
            'X-Service': 'network',
        },
    });

    return myProfileBody;
};

module.exports.getMyPermissions = async (req) => {
    const permissionsBody = await request({
        url: config.core.url + ':' + config.core.port + '/my_permissions',
        method: 'GET',
        headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'X-Auth-Token': req.headers['x-auth-token'],
            'X-Service': 'network',
        },
    });

    return permissionsBody;
};

const makeRequest = (options) => {
    const requestOptions = {
        url: options.url,
        method: options.method || 'GET',
        headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'X-Auth-Token': options.token,
            'X-Service': 'network',
        },
        fullResponse: options.fullResponse || false,
    };

    if (options.body) {
        requestOptions.body = options.body;
    }

    return request(requestOptions);
};

// Returns null if core does not know the body.
module.exports.fetchBody = async (body, token) => {
    const response = await makeRequest({
        url: config.core.url + ':' + config.core.port + '/bodies/' + body.body_id,
        token,
        fullResponse: true,
    });

    if (response.statusCode === 404) {
        return null;
    }

    const bodyRequest = response.body;

    if (typeof bodyRequest !== 'object') {
        throw new TypeError('Malformed response when fetching body: ' + bodyRequest);
    }

    if (!bodyRequest.success) {
        throw new Error('Error fetching body: ' + JSON.stringify(bodyRequest));
    }

    return {
        body_id: bodyRequest.data.id,
        body_name: bodyRequest.data.name,
    };
};

// Returns null if core does not know the member, and FORBIDDEN if core does not let
// the caller see them.
const FORBIDDEN = 'forbidden';
module.exports.FORBIDDEN = FORBIDDEN;

module.exports.fetchUser = async (user, token) => {
    const response = await makeRequest({
        url: config.core.url + ':' + config.core.port + '/members/' + user,
        token,
        fullResponse: true,
    });

    if (response.statusCode === 404) {
        return null;
    }

    if (response.statusCode === 403) {
        return FORBIDDEN;
    }

    const userRequest = response.body;

    if (typeof userRequest !== 'object') {
        throw new TypeError('Malformed response when fetching user: ' + userRequest);
    }

    if (!userRequest.success) {
        throw new Error('Error fetching user: ' + JSON.stringify(userRequest));
    }

    return {
        user_id: userRequest.data.id,
        first_name: userRequest.data.first_name,
        last_name: userRequest.data.last_name,
        name: userRequest.data.first_name + ' ' + userRequest.data.last_name,
    };
};

module.exports.getMails = async (ids, token) => {
    let adminToken = '';

    if (!token) {
        // Getting access and refresh token.
        const authRequest = await makeRequest({
            url: config.core.url + ':' + config.core.port + '/login',
            method: 'POST',
            body: {
                username: config.core.user.login,
                password: config.core.user.password,
            },
        });

        if (typeof authRequest !== 'object') {
            throw new TypeError('Malformed response when fetching auth request: ' + authRequest);
        }

        if (!authRequest.success) {
            throw new Error('Error fetching auth request: ' + JSON.stringify(authRequest));
        }

        adminToken = authRequest.access_token;
    }

    const mails = await makeRequest({
        url: config.core.url + ':' + config.core.port + '/members_email?query=' + ids,
        token: token || adminToken,
    });

    return mails.data;
};
