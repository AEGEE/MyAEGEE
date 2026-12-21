const Joi = require('joi');

const { Code, Integration } = require('../models');
const { Sequelize, sequelize } = require('./sequelize');
const { MAX_CODE_LENGTH } = require('./constants');
const errors = require('./errors');

const { Op, Transaction } = Sequelize;
const states = ['free', 'claimed', 'expired', 'archived'];
const codeFields = ['id', 'value', 'expires_at', 'archived_at', 'claimed_at'];
const listQuery = Joi.object({
    state: Joi.string().valid(...states),
    sort: Joi.string()
        .valid(...codeFields)
        .default('id'),
    direction: Joi.string().valid('asc', 'desc').default('asc'),
    page: Joi.number().integer().min(1).max(2_147_483_647).default(1),
    limit: Joi.number().integer().min(1).max(100).default(50),
});

const archiveChange = Joi.alternatives()
    .try(
        Joi.object({
            id: Joi.number().integer().min(1).max(2_147_483_647).strict().required(),
            archived: Joi.boolean().strict().required(),
        }),
        Joi.object({
            values: Joi.array().items(Joi.string().trim().max(MAX_CODE_LENGTH)).min(1).required(),
            archived: Joi.boolean().strict().required(),
        }),
        Joi.object({
            all_unclaimed: Joi.valid(true).required(),
            archived: Joi.valid(true).required(),
        }),
    )
    .required();

exports.requireManager = (req, res, next) => {
    if (!req.permissions.manage_discounts) {
        return errors.makeForbiddenError(res, 'You are not allowed to manage codes.');
    }
    return next();
};

exports.lockIntegration = (id, transaction) =>
    Integration.findByPk(id, {
        lock: transaction.LOCK.UPDATE,
        transaction,
    });

exports.list = async (req, res) => {
    const { error, value: query } = listQuery.validate(req.query);
    if (error) {
        return errors.makeValidationError(res, error);
    }

    // One instant and database snapshot for both the summary and the current page.
    const state = Sequelize.literal(`CASE
        WHEN archived_at IS NOT NULL THEN 'archived'
        WHEN claimed_by IS NOT NULL THEN 'claimed'
        WHEN expires_at <= ${sequelize.escape(new Date())} THEN 'expired'
        ELSE 'free' END`);
    const scope = { integration_id: req.integration.id };
    const { data, meta } = await sequelize.transaction(
        {
            isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
        },
        async (transaction) => {
            const totals = await Code.findAll({
                attributes: [
                    [state, 'state'],
                    [Sequelize.fn('COUNT', Sequelize.col('id')), 'count'],
                ],
                where: scope,
                group: [state],
                raw: true,
                transaction,
            });
            const counts = { free: 0, claimed: 0, expired: 0, archived: 0 };
            for (const row of totals) {
                counts[row.state] = Number(row.count);
            }

            const { page, limit, sort, direction } = query;
            const matching = query.state
                ? counts[query.state]
                : Object.values(counts).reduce((sum, count) => sum + count, 0);
            const where = query.state
                ? { ...scope, [Op.and]: Sequelize.where(state, query.state) }
                : scope;
            const order = [[sort, `${direction.toUpperCase()} NULLS LAST`]];
            if (sort !== 'id') {
                order.push(['id', 'ASC']);
            }
            const codes = await Code.findAll({
                attributes: [
                    ...codeFields,
                    [state, 'state'],
                    [Sequelize.literal('claimed_by IS NOT NULL'), 'claimed'],
                ],
                where,
                order,
                offset: (page - 1) * limit,
                limit,
                raw: true,
                transaction,
            });

            return {
                data: codes,
                meta: { counts, page, total_pages: Math.max(1, Math.ceil(matching / limit)) },
            };
        },
    );

    return res.json({ success: true, data, meta });
};

exports.changeArchive = async (req, res) => {
    const { error, value: change } = archiveChange.validate(req.body);
    if (error) {
        return errors.makeValidationError(
            res,
            'Specify a code id or a list of code values and whether to archive them, or choose to archive all unclaimed codes.',
        );
    }

    const result = await sequelize.transaction(async (transaction) => {
        const scope = { integration_id: req.integration.id };
        const integration = await exports.lockIntegration(req.integration.id, transaction);
        if (!integration) {
            return { status: 404, message: 'The integration is not found.' };
        }

        const where = {
            ...scope,
            claimed_by: null,
            archived_at: change.archived ? null : { [Op.ne]: null },
        };

        if (!change.all_unclaimed) {
            const field = change.values ? 'value' : 'id';
            const selected = change.values ? [...new Set(change.values)] : [change.id];
            const selector = { [field]: selected };
            const matching = await Code.findAll({
                attributes: [field, 'claimed_by'],
                where: { ...scope, ...selector },
                raw: true,
                transaction,
            });

            const found = new Set(matching.map((code) => code[field]));
            const claimed = new Set(
                matching.filter((code) => code.claimed_by !== null).map((code) => code[field]),
            );
            const missing = selected.filter((item) => !found.has(item));
            const alreadyClaimed = selected.filter((item) => claimed.has(item));
            const messages = [];
            if (missing.length > 0) {
                messages.push(`Codes not found: ${missing.join(', ')}.`);
            }
            if (alreadyClaimed.length > 0) {
                messages.push(`Codes already claimed: ${alreadyClaimed.join(', ')}.`);
            }
            if (messages.length > 0) {
                return { status: 422, message: messages.join(' ') };
            }
            Object.assign(where, selector);
        }

        const [count] = await Code.update(
            { archived_at: change.archived ? new Date() : null },
            { where, transaction },
        );
        return { count };
    });

    if (result.status) {
        return errors.makeError(res, result.status, result.message);
    }
    return res.json({ success: true, data: { count: result.count } });
};
