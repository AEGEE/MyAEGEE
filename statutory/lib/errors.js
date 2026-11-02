exports.makeError = (res, statusCode, err) => {
    // 4 cases:
    // 1) 'err' is a string
    // 2) 'err' is a SequelizeValidationError
    // 3) 'err' is a SequelizeUniqueConstraintError
    // 4) 'err' is Error

    // If the error is a string, just forward it to user.
    if (typeof err === 'string') {
        return res.status(statusCode).json({
            success: false,
            message: err
        });
    }

    // If the error is SequelizeValidationError or SequelizeUniqueConstraintError, pass the errors details to the user.
    if (err.name && ['SequelizeValidationError', 'SequelizeUniqueConstraintError'].includes(err.name)) {
        // Reformat errors.
        return res.status(statusCode).json({
            success: false,
            errors: err.errors.reduce((acc, val) => {
                if (val.path in acc) {
                    acc[val.path].push(val.message);
                } else {
                    acc[val.path] = [val.message];
                }
                return acc;
            }, {})
        });
    }

    // Otherwise, just pass the error message.
    return res.status(statusCode).json({
        success: false,
        message: err.message
    });
};

// The name of the rule with which the database refused a write (a CHECK constraint, a foreign key, or a
// trigger that raises with CONSTRAINT), or null for any other error.
exports.refusedRule = (err) => (err && err.parent && err.parent.constraint) || null;

exports.makeUnauthorizedError = (res, err) => exports.makeError(res, 401, err);
exports.makeValidationError = (res, err) => exports.makeError(res, 422, err);
exports.makeForbiddenError = (res, err) => exports.makeError(res, 403, err);
exports.makeNotFoundError = (res, err) => exports.makeError(res, 404, err);
exports.makeConflictError = (res, err) => exports.makeError(res, 409, err);
// A 500 has a fixed text, or one that the code chose: the details of an error are in the log only.
exports.INTERNAL_ERROR_MESSAGE = 'Internal server error.';
exports.makeInternalError = (res, message = exports.INTERNAL_ERROR_MESSAGE) => exports.makeError(res, 500, message);
exports.makeBadRequestError = (res, err) => exports.makeError(res, 400, err);
exports.makeServiceUnavailableError = (res, err) => exports.makeError(res, 503, err);
