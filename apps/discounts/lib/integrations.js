const moment = require('moment');

const { Integration, Code } = require('../models');
const { Sequelize, sequelize } = require('./sequelize');
const errors = require('./errors');
const helpers = require('./helpers');
const mailer = require('./mailer');
const config = require('../config');
const { INTEGRATION_FIELDS, MAX_CODE_LENGTH } = require('./constants');
const logger = require('./logger');
const { lockIntegration } = require('./code-management');

// An ISO 8601 date-time with seconds, a valid clock time and an explicit zone.
// Moment checks the calendar date separately (including leap years).
const zonedDateTime =
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
// Claim and My codes expose expiry while preserving the original member response fields.
const memberCodeFields = { exclude: ['archived_at', 'claimed_at'] };

exports.createIntegration = async (req, res) => {
    if (!req.permissions.manage_discounts) {
        return errors.makeForbiddenError(res, 'You are not allowed to create integrations.');
    }

    const integration = await Integration.create(req.body, { fields: INTEGRATION_FIELDS });

    return res.json({
        success: true,
        data: integration,
    });
};

exports.listAllIntegrations = async (req, res) => {
    const integrations = await Integration.findAll({});

    return res.json({
        success: true,
        data: integrations,
    });
};

exports.findIntegration = async (req, res, next) => {
    const isNumber = helpers.isNumber(req.params.integration_id);

    const whereClause = isNumber
        ? { id: Number(req.params.integration_id) }
        : { code: req.params.integration_id };

    const integration = await Integration.findOne({ where: whereClause });

    if (!integration) {
        return errors.makeNotFoundError(res, 'The integration is not found.');
    }

    req.integration = integration;
    return next();
};

exports.getIntegration = async (req, res) => {
    return res.json({
        success: true,
        data: req.integration,
    });
};

exports.updateIntegration = async (req, res) => {
    if (!req.permissions.manage_discounts) {
        return errors.makeForbiddenError(res, 'You are not allowed to update integration.');
    }

    await req.integration.update(req.body, { fields: INTEGRATION_FIELDS });
    // Return what was stored, not what was sent ("7" is stored as 7).
    await req.integration.reload();

    return res.json({
        success: true,
        data: req.integration,
    });
};

exports.deleteIntegration = async (req, res) => {
    if (!req.permissions.manage_discounts) {
        return errors.makeForbiddenError(res, 'You are not allowed to delete integration.');
    }

    const result = await sequelize.transaction(async (transaction) => {
        const integration = await lockIntegration(req.integration.id, transaction);
        if (!integration) {
            return { status: 404, message: 'The integration is not found.' };
        }

        // Codes keep their integration so members can see their claims under "My codes".
        const codesCount = await Code.count({
            where: { integration_id: integration.id },
            transaction,
        });
        if (codesCount > 0) {
            return {
                status: 409,
                message:
                    'The integration has codes, so it cannot be deleted. Codes cannot be deleted either, so the integration stays.',
            };
        }

        await integration.destroy({ transaction });
        return { integration };
    });

    if (result.status) {
        return errors.makeError(res, result.status, result.message);
    }
    return res.json({ success: true, data: result.integration });
};

exports.addCodesToIntegration = async (req, res) => {
    if (!req.permissions.manage_discounts) {
        return errors.makeForbiddenError(res, 'You are not allowed to populate codes.');
    }

    const { codes: input, expires_at: expiry = null } = Array.isArray(req.body)
        ? { codes: req.body }
        : (req.body ?? {});
    if (!Array.isArray(input)) {
        return errors.makeBadRequestError(res, 'Provide a codes array.');
    }

    if (input.length === 0) {
        return errors.makeBadRequestError(res, 'No codes are provided.');
    }

    if (!input.every((code) => typeof code === 'string' && code.trim() !== '')) {
        return errors.makeValidationError(res, 'Every code should be a non-empty string.');
    }

    // Codes are stored without the spaces around them, which a pasted list often has.
    const codes = input.map((code) => code.trim());

    if (codes.some((code) => code.length > MAX_CODE_LENGTH)) {
        return errors.makeValidationError(res, 'Every code should be at most 255 characters long.');
    }

    let expiresAt = null;
    if (expiry !== null) {
        const parsed =
            typeof expiry === 'string' && zonedDateTime.test(expiry)
                ? moment.parseZone(expiry, moment.ISO_8601, true)
                : moment.invalid();
        if (!parsed.isValid() || parsed.valueOf() <= Date.now()) {
            const message =
                'Expiry must be a future ISO 8601 date and time with Z or an explicit offset.';
            const item = new Sequelize.ValidationErrorItem(
                message,
                'Validation error',
                'expires_at',
            );
            return errors.makeValidationError(res, new Sequelize.ValidationError(message, [item]));
        }
        expiresAt = parsed.toDate();
    }

    // Drop duplicate values in the request and refuse values already stored in any state.
    // The integration lock serializes inserts so two requests cannot add the same value.
    const uniqueCodes = [...new Set(codes)];

    const storedCodes = await sequelize.transaction(async (transaction) => {
        const integration = await lockIntegration(req.integration.id, transaction);
        if (!integration) {
            return null;
        }

        const existing = await Code.findAll({
            attributes: ['value'],
            where: {
                integration_id: req.integration.id,
                value: uniqueCodes,
            },
            transaction,
        });

        if (existing.length > 0) {
            const existingValues = new Set(existing.map((code) => code.value));
            return uniqueCodes.filter((code) => existingValues.has(code));
        }

        await Code.bulkCreate(
            uniqueCodes.map((code) => ({
                integration_id: req.integration.id,
                value: code,
                expires_at: expiresAt,
            })),
            { validate: true, transaction },
        );

        return [];
    });

    if (storedCodes === null) {
        return errors.makeNotFoundError(res, 'The integration is not found.');
    }

    if (storedCodes.length > 0) {
        return errors.makeValidationError(
            res,
            `These codes are stored for this integration already: ${storedCodes.join(', ')}.`,
        );
    }

    return res.json({
        success: true,
        message: 'Codes are populated.',
    });
};

exports.claimCode = async (req, res) => {
    if (!helpers.canClaimCodes(req.user)) {
        return errors.makeForbiddenError(
            res,
            'Only members of an antenna, contact antenna or contact can claim codes.',
        );
    }

    // One transaction per claim, holding a lock on the integration's row: claims of one
    // integration run one after the other, so the quota count and the free-code lookup
    // see every claim made before them.
    // The wait for the lock is limited (config.claim.lockTimeout), because every waiting
    // claim holds a database connection.
    const result = await sequelize
        .transaction(async (transaction) => {
            await sequelize.query(`SET LOCAL lock_timeout = ${Number(config.claim.lockTimeout)}`, {
                transaction,
            });

            const integration = await lockIntegration(req.integration.id, transaction);

            if (!integration) {
                return { status: 404, message: 'The integration is not found.' };
            }

            // Checking if a user has already claimed more codes than available.
            const claimedAt = new Date();
            const startPeriod = moment(claimedAt).startOf(integration.quota_period).toDate();
            const nextPeriod = moment(startPeriod).add(1, integration.quota_period).toDate();

            const existingCodes = await Code.count({
                where: {
                    claimed_by: req.user.id,
                    integration_id: integration.id,
                    // Older service versions only wrote updated_at when issuing a code.
                    [Sequelize.Op.and]: Sequelize.where(
                        Sequelize.fn(
                            'COALESCE',
                            Sequelize.col('claimed_at'),
                            Sequelize.col('updated_at'),
                        ),
                        { [Sequelize.Op.gte]: startPeriod, [Sequelize.Op.lt]: nextPeriod },
                    ),
                },
                transaction,
            });

            if (existingCodes >= integration.quota_amount) {
                return { status: 403, message: 'Your quota is exceeded for this integration.' };
            }

            // Use the same claim instant for the quota period and expiry check.
            const freeCode = await Code.findOne({
                attributes: memberCodeFields,
                where: {
                    claimed_by: null,
                    archived_at: null,
                    integration_id: integration.id,
                    [Sequelize.Op.or]: [
                        { expires_at: null },
                        { expires_at: { [Sequelize.Op.gt]: claimedAt } },
                    ],
                },
                order: [
                    ['expires_at', 'ASC NULLS LAST'],
                    ['id', 'ASC'],
                ],
                transaction,
            });

            // There can be cases when there are no free codes anymore.
            if (!freeCode) {
                return {
                    status: 403,
                    message: 'There are no codes left. Wait for CD to add them.',
                };
            }

            await freeCode.update(
                { claimed_by: req.user.id, claimed_at: claimedAt },
                { transaction },
            );
            return { code: freeCode };
        })
        .catch((error) => {
            // Postgres answers lock_not_available (55P03) when the lock timeout runs out.
            if (error.parent && error.parent.code === '55P03') {
                return {
                    status: 503,
                    message:
                        'Other claims of this integration are being processed. Please try again in a moment.',
                };
            }
            throw error;
        });

    if (!result.code) {
        return errors.makeError(res, result.status, result.message);
    }

    const codeToClaim = result.code;

    // The mail is best effort: the code is claimed and shown under "My codes" either way.
    try {
        await mailer.sendMail({
            to: req.user.notification_email,
            subject: `Your ${req.integration.name} discount code`,
            template: 'custom.html',
            parameters: {
                email_body: helpers.getMailText({
                    user: req.user,
                    integration: req.integration,
                    code: codeToClaim,
                }),
            },
        });
    } catch (error) {
        logger.error(
            { err: error, code_id: codeToClaim.id, integration_id: req.integration.id },
            'Could not send the claimed code mail',
        );
    }

    const data = codeToClaim.toJSON();
    delete data.claimed_at;
    return res.json({ success: true, data });
};

exports.getMyCodes = async (req, res) => {
    const myCodes = await Code.findAll({
        attributes: memberCodeFields,
        where: {
            claimed_by: req.user.id,
        },
        include: [Integration],
        order: [['updated_at', 'DESC']],
    });

    return res.json({
        success: true,
        data: myCodes,
    });
};
