const { runGsuiteOperation, gsuiteOperations, GsuiteError } = require('./google-workspace');
const {
    createUserPayload, isValidEmail, getUserPK,
} = require('./util/userPayload');
const config = require('./config/configFile');

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sendError(res, code, message, errors) {
    return res.status(code).json({ success: false, message, errors });
}

function sendGsuiteError(res, err) {
    if (err instanceof GsuiteError) {
        return sendError(res, err.code, err.message, err.errors);
    }
    console.error('[google-workspace] unexpected error', err);
    return sendError(res, 500, 'Internal error');
}

// Returns the Google account, or null if it does not exist.
async function findAccount(userKey) {
    try {
        const result = await runGsuiteOperation(gsuiteOperations.getAccount, { userKey });
        return result.data;
    } catch (err) {
        if (err instanceof GsuiteError && err.code === 404) {
            return null;
        }
        throw err;
    }
}

// Safety net: the service account can manage the whole aegee.eu domain, so
// unless disabled we refuse to touch accounts outside our organisational unit.
function isInManagedOrgUnit(account) {
    if (!config.restrictToOrgUnit) {
        return true;
    }
    const root = config.orgUnitPath;
    return account.orgUnitPath === root || account.orgUnitPath.startsWith(root + '/');
}

// ─── Controllers ─────────────────────────────────────────────────────────────

/**
 * POST /account
 * Body: { userPK, givenName, familyName, recoveryEmail, antenna, primaryEmail? }
 *
 * Creates a suspended account. Idempotent: if the address already belongs to
 * the same userPK (e.g. a previous call succeeded at Google but the caller
 * failed afterwards), the existing account is returned with 200.
 */
exports.createAccount = async function createAccount(req, res) {
    const data = req.body || {};

    const missing = ['userPK', 'givenName', 'familyName', 'recoveryEmail', 'antenna']
        .filter((field) => !data[field] || String(data[field]).trim() === '');
    if (missing.length > 0) {
        return sendError(res, 400, `Validation error: missing ${missing.join(', ')}`);
    }
    if (!isValidEmail(data.recoveryEmail)) {
        return sendError(res, 400, 'Validation error: recoveryEmail is not a valid email');
    }

    const payload = createUserPayload(data);
    if (!isValidEmail(payload.primaryEmail)) {
        return sendError(res, 422, 'Cannot build an email address from this name, please provide primaryEmail');
    }
    if (!payload.primaryEmail.endsWith('@' + config.domain)) {
        return sendError(res, 422, `primaryEmail must belong to ${config.domain}`);
    }

    try {
        const existing = await findAccount(payload.primaryEmail);
        if (existing) {
            if (getUserPK(existing) === String(data.userPK)) {
                return res.status(200).json({
                    success: true,
                    message: `${existing.primaryEmail} already exists for this user`,
                    data: existing,
                });
            }
            return sendError(res, 409, `${payload.primaryEmail} is already taken by another account`);
        }

        const result = await runGsuiteOperation(gsuiteOperations.addAccount, payload);
        return res.status(201).json({
            success: true,
            message: `${result.data.primaryEmail} account has been created`,
            data: result.data,
        });
    } catch (err) {
        return sendGsuiteError(res, err);
    }
};

async function setSuspended(req, res, suspended) {
    const { userKey } = req.params;
    const operation = suspended ? gsuiteOperations.suspendAccount : gsuiteOperations.activateAccount;
    const verb = suspended ? 'suspended' : 'activated';

    try {
        const account = await findAccount(userKey);
        if (!account) {
            return sendError(res, 404, `Account ${userKey} not found`);
        }
        if (!isInManagedOrgUnit(account)) {
            return sendError(res, 403, `Account ${userKey} is outside ${config.orgUnitPath}, refusing to modify it`);
        }

        const result = await runGsuiteOperation(operation, { userKey });
        return res.status(200).json({
            success: true,
            message: `${result.data.primaryEmail} account has been ${verb}`,
            data: result.data,
        });
    } catch (err) {
        return sendGsuiteError(res, err);
    }
}

/**
 * GET /account/:userKey   (userKey = primary email or Google user id)
 * Read-only, so not limited to the managed org unit. Answers only what core
 * shows on a member's profile, not the whole Google user resource.
 */
exports.getAccount = async function getAccount(req, res) {
    try {
        const account = await findAccount(req.params.userKey);
        if (!account) {
            return sendError(res, 404, `Account ${req.params.userKey} not found`);
        }
        return res.status(200).json({
            success: true,
            data: { primaryEmail: account.primaryEmail, suspended: account.suspended },
        });
    } catch (err) {
        return sendGsuiteError(res, err);
    }
};

// PUT /account/:userKey/suspend   (userKey = primary email or Google user id)
exports.suspendAccount = (req, res) => setSuspended(req, res, true);

// PUT /account/:userKey/activate
exports.activateAccount = (req, res) => setSuspended(req, res, false);

// GET /healthcheck
exports.healthcheck = (req, res) => res.json({ success: true, data: { name: 'google-workspace' } });
