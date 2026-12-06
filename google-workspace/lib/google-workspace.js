// Copyright 2014-2016, Google, Inc.
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//    http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.


const { google } = require('googleapis');
const config = require('./config/configFile');

// ─── Authentication Setup ────────────────────────────────────────────────────

// The service account impersonates `delegatedUser` (domain-wide delegation).
// Every scope listed here must also be authorised for the service account in
// Google Admin > Security > API controls, otherwise authorize() fails.
const jwt = new google.auth.JWT({
    email: config.GsuiteKeys.client_email,
    key: config.GsuiteKeys.private_key,
    scopes: [
        'https://www.googleapis.com/auth/admin.directory.group',
        'https://www.googleapis.com/auth/admin.directory.group.member',
        'https://www.googleapis.com/auth/admin.directory.user',
        'https://www.googleapis.com/auth/calendar.events',
    ],
    subject: config.GsuiteKeys.delegatedUser,
});

const admin = google.admin('directory_v1');

// ─── Errors ──────────────────────────────────────────────────────────────────

class GsuiteError extends Error {
    constructor(code, message, errors) {
        super(message);
        this.code = code;
        this.errors = errors || [{ message }];
    }
}

// googleapis throws GaxiosError: the HTTP status is in err.status (or
// err.response.status), Google's own explanation in err.response.data.error.
function toGsuiteError(err) {
    const status = err.status || (err.response && err.response.status);
    const googleError = err.response && err.response.data && err.response.data.error;
    const message = (googleError && googleError.message) || err.message || 'Unknown Google API error';
    return new GsuiteError(Number.isInteger(status) ? status : 500, message, googleError && googleError.errors);
}

// ─── Core Runner ─────────────────────────────────────────────────────────────

/**
 * Every Google call goes through here: authenticate once, run the operation,
 * and turn any failure into a GsuiteError with an HTTP-like `code`.
 * @returns {Promise<{code: number, data: Object}>}
 */
async function runGsuiteOperation(operation, payload) {
    try {
        await jwt.authorize();
    } catch (err) {
        console.error(`[google-workspace] authentication failed: ${err.message}`);
        throw new GsuiteError(500, 'Authentication to Google Workspace failed, check the service account configuration');
    }

    try {
        const res = await operation(jwt, payload);
        return { code: res.status, data: res.data };
    } catch (err) {
        const gsuiteError = toGsuiteError(err);
        console.error(`[google-workspace] ${operation.name} failed (${gsuiteError.code}): ${gsuiteError.message}`);
        throw gsuiteError;
    }
}

// ─── Operations ──────────────────────────────────────────────────────────────

// Each operation performs exactly one Admin SDK call with an already
// authorised `jwt`. Input validation happens in wrapper.js.
// `userKey` can be the primary email or Google's numeric user id.
const gsuiteOperations = {
    addAccount: async function addAccount(auth, data) {
        return admin.users.insert({ auth, requestBody: data });
    },

    getAccount: async function getAccount(auth, { userKey }) {
        return admin.users.get({ auth, userKey });
    },

    // Not exposed over HTTP: accounts are suspended, never deleted.
    // Used by the tests to clean up the test organisational unit.
    deleteAccount: async function deleteAccount(auth, { userKey }) {
        return admin.users.delete({ auth, userKey });
    },

    suspendAccount: async function suspendAccount(auth, { userKey }) {
        return admin.users.update({ auth, userKey, requestBody: { suspended: true } });
    },

    activateAccount: async function activateAccount(auth, { userKey }) {
        return admin.users.update({ auth, userKey, requestBody: { suspended: false } });
    },
};

exports.GsuiteError = GsuiteError;
exports.runGsuiteOperation = runGsuiteOperation;
exports.gsuiteOperations = gsuiteOperations;
