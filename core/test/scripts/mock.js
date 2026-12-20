const nock = require('nock');

const config = require('../../config');

exports.cleanAll = () => nock.cleanAll();

exports.mockMailer = (options) => {
    if (options.netError) {
        return nock(`${config.mailer.url}:${config.mailer.port}`)
            .persist()
            .post('/')
            .replyWithError('Some random error.');
    }

    if (options.badResponse) {
        return nock(`${config.mailer.url}:${config.mailer.port}`)
            .persist()
            .post('/')
            .reply(500, 'Some error happened.');
    }

    if (options.unsuccessfulResponse) {
        return nock(`${config.mailer.url}:${config.mailer.port}`)
            .persist()
            .post('/')
            .reply(500, { success: false, message: 'Some error' });
    }

    return nock(`${config.mailer.url}:${config.mailer.port}`)
        .persist()
        .post('/', options.body)
        .reply(200, { success: true });
};

exports.mockGoogleWorkspace = (options) => {
    const scope = nock(`${config.google_workspace.url}:${config.google_workspace.port}`).persist();

    // PUT /account/:email/suspend|activate: echoes the new suspended state.
    const accountState = /\/account\/[^/]+\/(suspend|activate)$/;
    if (options.suspendError) {
        scope.put(accountState).reply(403, { success: false, message: 'Account is outside the org unit.' });
    } else {
        scope.put(accountState).reply(200, (uri) => ({
            success: true,
            data: {
                primaryEmail: decodeURIComponent(uri.split('/')[2]),
                suspended: uri.endsWith('/suspend')
            }
        }));
    }

    if (options.netError) {
        return scope.post('/account').replyWithError('Some random error.');
    }

    if (options.conflict) {
        return scope.post('/account').reply(409, { success: false, message: 'The address is already taken.' });
    }

    if (options.badResponse) {
        return scope.post('/account').reply(500, { success: false, message: 'Some error' });
    }

    return scope
        .post('/account')
        .reply(201, (uri, body) => ({
            success: true,
            data: { primaryEmail: `user${body.userPK}@aegee.eu`, suspended: true }
        }));
};

exports.mockAll = (options = {}) => {
    nock.cleanAll();

    const mailer = exports.mockMailer(options.mailer || {});
    const googleWorkspace = exports.mockGoogleWorkspace(options.googleWorkspace || {});

    return {
        mailer,
        googleWorkspace
    };
};
