const { request } = require('./http');

const Bugsnag = require('./bugsnag');
const core = require('./core');
const errors = require('./errors');
const logger = require('./logger');
const { Event, Application } = require('../models');
const helpers = require('./helpers');
const config = require('../config');
const constants = require('./constants');
const { isPlainObject } = require('./validators');

const packageInfo = require('../package.json');

// What core answers to a request without a token, so that ensureAuthorized() rejects it.
const ANONYMOUS = { statusCode: 401, body: { success: false } };

// Keys that JSON.parse makes own keys of a body, which Sequelize would read as setters.
const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'];

// The deepest nesting a body may have: an object or list in the body is one level.
const BODY_DEPTH_MAX = 64;

// The message for the first value of the body that no route can take, or null. Postgres refuses
// U+0000 in a JSON column, and a deeply nested body made the validation run out of stack. The
// body is walked with a stack of its own, so that no nesting can overflow this check either.
const findBodyProblem = (body) => {
    const stack = [[body, 1]];
    while (stack.length > 0) {
        const [value, depth] = stack.pop();
        if (typeof value === 'string' && value.includes('\u0000')) {
            return 'The body should not contain the character U+0000.';
        }

        if (typeof value === 'object' && value !== null) {
            if (depth > BODY_DEPTH_MAX) {
                return 'The body is nested too deeply.';
            }

            for (const [key, item] of Object.entries(value)) {
                stack.push([key, depth], [item, depth + 1]);
            }
        }
    }

    return null;
};

// A request body is an object. A request without JSON has an empty one, which the routes read
// like any other. Express also parses a JSON array as a body, which no route reads.
exports.checkBody = (req, res, next) => {
    if (req.body === undefined) {
        req.body = {};
        return next();
    }

    if (!isPlainObject(req.body)) {
        return errors.makeBadRequestError(res, 'The body should be an object.');
    }

    const problem = findBodyProblem(req.body);
    if (problem) {
        return errors.makeBadRequestError(res, problem);
    }

    for (const key of PROTOTYPE_KEYS) {
        if (Object.hasOwn(req.body, key)) {
            delete req.body[key];
        }
    }

    return next();
};

exports.authenticateUser = async (req, res, next) => {
    // Without a token core can only answer 401: the caller is anonymous, and public routes
    // keep working when core is down.
    if (!req.headers['x-auth-token']) {
        req.userRequest = ANONYMOUS;
        req.permissionsRequest = ANONYMOUS;
        req.approveRequest = ANONYMOUS;
        req.permissions = helpers.getPermissions(undefined, undefined, undefined);
        return next();
    }

    // Query the core for user and permissions.
    const [userBody, permissionsBody] = await Promise.all(
        ['members/me', 'my_permissions'].map((endpoint) =>
            request({
                url: config.core.url + ':' + config.core.port + '/' + endpoint,
                method: 'GET',
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-Auth-Token': req.headers['x-auth-token'],
                },
                fullResponse: true,
            }),
        ),
    );

    // Fetching permissions for members approval, the list of bodies
    // where do you have the 'approve_members:events' permission for it.
    const approveRequest = await request({
        url: config.core.url + ':' + config.core.port + '/my_permissions',
        method: 'POST',
        headers: {
            'X-Requested-With': 'XMLHttpRequest',
            'X-Auth-Token': req.headers['x-auth-token'],
        },
        body: {
            action: 'approve_members',
            object: 'events',
        },
        fullResponse: true,
    });

    req.userRequest = userBody;
    req.permissionsRequest = permissionsBody;
    req.approveRequest = approveRequest;

    const errorObjectsMap = [
        { object: req.userRequest, name: 'user' },
        { object: req.permissionsRequest, name: 'permissions' },
        { object: req.approveRequest, name: 'permissions for approve' },
    ];

    // If the service returned faulty answer (either garbage, or HTTP code other than 401),
    // throw an error.
    for (const errorObject of errorObjectsMap) {
        if (typeof errorObject.object.body !== 'object') {
            throw new TypeError(
                `Malformed response when fetching ${errorObject.name}: ${errorObject.object.body}`,
            );
        }

        // skipping 401 there, will catch them later in ensureAuthorized
        if (!errorObject.object.body.success && errorObject.object.statusCode !== 401) {
            throw new Error(
                `Error fetching ${errorObject.name}: ${JSON.stringify(errorObject.object.body)}`,
            );
        }
    }

    if (req.userRequest.body && req.userRequest.body.success) {
        req.user = userBody.body.data;
    }
    if (req.permissionsRequest.body && req.permissionsRequest.body.success) {
        req.corePermissions = permissionsBody.body.data;
    }
    if (req.approveRequest.body && req.approveRequest.body.success) {
        req.approvePermissions = approveRequest.body.data;
    }

    req.permissions = helpers.getPermissions(req.user, req.corePermissions, req.approvePermissions);

    return next();
};

exports.ensureAuthorized = async (req, res, next) => {
    // If any of the services returned HTTP 401, then we are not authorized.
    if (
        req.userRequest.statusCode === 401 ||
        req.permissionsRequest.statusCode === 401 ||
        req.approveRequest.statusCode === 401
    ) {
        return errors.makeUnauthorizedError(res, 'Error fetching data: user is not authenticated.');
    }

    return next();
};

exports.fetchSingleEvent = async (req, res, next) => {
    // A whole number within the range of the id column is an id, anything else a URL
    // (URLs cannot be numbers only). Other numbers such as 1.5 or Infinity match no event.
    // URLs are stored in lower case (see the model's beforeValidate hook).
    let findObject = { url: req.params.event_id.toLowerCase() };
    if (helpers.isNumber(req.params.event_id)) {
        findObject = {
            id: Number(req.params.event_id),
        };
    }

    const event = await Event.findOne({ where: findObject });

    if (!event) {
        return errors.makeNotFoundError(res, `Event with id ${req.params.event_id} not found`);
    }

    req.event = event;
    req.permissions = helpers.getEventPermissions({
        permissions: req.permissions,
        corePermissions: req.corePermissions,
        user: req.user,
        event,
    });
    return next();
};

exports.fetchSingleApplication = async (req, res, next) => {
    const whereObj = { event_id: req.event.id };

    if (req.params.application_id === constants.CURRENT_USER_PREFIX) {
        // / me, find by user_id
        whereObj.user_id = req.user.id;
    } else if (helpers.isNumber(req.params.application_id)) {
        // Find by application ID
        whereObj.id = Number(req.params.application_id);
    } else {
        return errors.makeBadRequestError(
            res,
            `Application ID should be either a number or ${constants.CURRENT_USER_PREFIX}`,
        );
    }

    const application = await Application.findOne({ where: whereObj });
    if (!application) {
        return errors.makeNotFoundError(
            res,
            `Application with id ${req.params.application_id} not found`,
        );
    }

    const user = await core.fetchApplicationUser(application.user_id);

    application.dataValues.notification_email = user.notification_email;

    req.application = application;
    req.applicant = user;
    req.permissions = helpers.getApplicationPermissions({
        permissions: req.permissions,
        application: req.application,
        corePermissions: req.corePermissions,
        approvePermissions: req.approvePermissions,
        user: req.user,
        event: req.event,
    });
    return next();
};

exports.healthcheck = (req, res) => {
    return res.json({
        success: true,
        data: {
            name: packageInfo.name,
            description: packageInfo.description,
            version: packageInfo.version,
        },
    });
};

/* oxlint-disable no-unused-vars */
exports.notFound = (req, res, next) =>
    errors.makeNotFoundError(res, 'No such API endpoint: ' + req.method + ' ' + req.originalUrl);

/* oxlint-disable no-unused-vars */
exports.errorHandler = (err, req, res, next) => {
    // Handling invalid JSON
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return errors.makeBadRequestError(res, 'Invalid JSON.');
    }

    // Body-parser's own refusals (http-errors with a 4xx to show): too large, another charset or
    // encoding, broken compression.
    if (err.expose === true && err.status >= 400 && err.status < 500) {
        return errors.makeError(res, err.status, 'The request body could not be read.');
    }

    // Handling validation errors
    if (
        err.name &&
        ['SequelizeValidationError', 'SequelizeUniqueConstraintError'].includes(err.name)
    ) {
        return errors.makeValidationError(res, err);
    }

    /* istanbul ignore if -- Bugsnag is off in tests */
    if (process.env.NODE_ENV !== 'test') {
        Bugsnag.notify(err);
    }

    logger.error({ err }, 'Request error');
    return errors.makeInternalError(res, err);
};
