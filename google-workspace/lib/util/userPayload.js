/*
Builds the user resource that the Google Admin Directory API expects
when creating an account. Field reference:

    https://developers.google.com/admin-sdk/directory/reference/rest/v1/users
*/
const crypto = require('crypto');
const config = require('../config/configFile');

// Letters that NFD normalization does not decompose into "base letter + accent".
const SPECIAL_LETTERS = {
    ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i',
};

function isValidEmail(email) {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// "José-María Núñez" -> "josemaria" / "nunez". Returns '' for non-latin names.
function toEmailLocalPart(name) {
    return String(name)
        .toLowerCase()
        .replace(/[ßæœøłđðþı]/g, (letter) => SPECIAL_LETTERS[letter])
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]/g, '');
}

function buildPrimaryEmail(givenName, familyName) {
    const first = toEmailLocalPart(givenName);
    const last = toEmailLocalPart(familyName);
    if (!first || !last) {
        return null;
    }
    return `${first}.${last}@${config.domain}`;
}

// Accounts start suspended, so nobody ever logs in with this password:
// it only satisfies Google's "password is required" rule.
function generatePassword() {
    return crypto.randomBytes(24).toString('base64');
}

/**
 * @param {Object} user
 * @param {string|number} user.userPK      MyAEGEE user id, stored in externalIds
 * @param {string} user.givenName
 * @param {string} user.familyName
 * @param {string} user.recoveryEmail      the personal email used in MyAEGEE
 * @param {string} user.antenna            body name, stored as department
 * @param {string} [user.primaryEmail]     defaults to firstname.lastname@<domain>
 */
function createUserPayload({
    userPK, givenName, familyName, recoveryEmail, antenna, primaryEmail,
}) {
    return {
        primaryEmail: primaryEmail || buildPrimaryEmail(givenName, familyName),
        name: { givenName, familyName },
        recoveryEmail,
        password: generatePassword(),
        organizations: [{ department: antenna, primary: true }],
        externalIds: [{ type: 'organization', value: String(userPK) }],
        suspended: true,
        orgUnitPath: config.orgUnitPath,
        includeInGlobalAddressList: true,
    };
}

function getUserPK(account) {
    const externalId = (account.externalIds || []).find((id) => id.type === 'organization');
    return externalId ? externalId.value : null;
}

exports.createUserPayload = createUserPayload;
exports.buildPrimaryEmail = buildPrimaryEmail;
exports.toEmailLocalPart = toEmailLocalPart;
exports.isValidEmail = isValidEmail;
exports.getUserPK = getUserPK;
