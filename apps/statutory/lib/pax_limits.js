const core = require('./core');
const errors = require('./errors');
const constants = require('./constants');
const helpers = require('./helpers');
const { PaxLimit } = require('../models');

exports.checkEventType = async (req, res, next) => {
    if (!['agora', 'epm', 'spm'].includes(req.params.event_type)) {
        return errors.makeBadRequestError(
            res,
            'The event type should be one of these: agora, epm, spm.',
        );
    }

    return next();
};

exports.listAllLimits = async (req, res) => {
    // Fetching bodies list
    const bodies = await core.getBodies(req);
    const limits = await PaxLimit.findAll({ where: { event_type: req.params.event_type } });
    const result = bodies.map((body) => {
        const limitPerBody = limits.find((limit) => limit.body_id === body.id);

        // Either return a custom limit for a body, or a default one if it's not found.
        return limitPerBody || PaxLimit.getDefaultForBody(body, req.params.event_type);
    });

    return res.json({
        success: true,
        data: result,
    });
};

exports.listAllDefaultLimits = async (req, res) => {
    const bodies = await core.getBodies(req);
    const result = bodies.map((body) => {
        return PaxLimit.getDefaultForBody(body, req.params.event_type);
    });

    return res.json({
        success: true,
        data: result,
    });
};

exports.getSingleLimit = async (req, res) => {
    // Fetching bodies list
    const body = await core.getBody(req, req.params.body_id);
    if (!body) {
        return errors.makeNotFoundError(res, 'Body is not found.');
    }
    const limit = await PaxLimit.fetchOrUseDefaultForBody(body, req.params.event_type);

    return res.json({
        success: true,
        data: limit,
    });
};

exports.updateLimit = async (req, res) => {
    if (!req.permissions.edit_pax_limits[req.params.event_type]) {
        return errors.makeForbiddenError(res, 'You are not allowed to change limits.');
    }

    // Only the fields of the limit are saved, anything else in the request is ignored.
    req.body = helpers.whitelistObject(req.body, constants.PAX_LIMIT_FORM_FIELDS);
    req.body.event_type = req.params.event_type;

    // Without a valid body ID there is nothing to look up; creating the limit then fails its validation.
    let limit = helpers.isNumber(req.body.body_id)
        ? await PaxLimit.findOne({
              where: { body_id: req.body.body_id, event_type: req.params.event_type },
          })
        : null;
    if (!limit) {
        limit = await PaxLimit.create(req.body);
    } else {
        // returning: the answer has the values as they were stored, not as they were sent.
        await limit.update(req.body, { returning: true });
    }

    return res.json({
        success: true,
        data: limit,
    });
};

exports.deleteSingleLimit = async (req, res) => {
    if (!req.permissions.edit_pax_limits[req.params.event_type]) {
        return errors.makeForbiddenError(res, 'You are not allowed to change limits.');
    }

    if (!helpers.isNumber(req.params.body_id)) {
        return errors.makeBadRequestError(res, 'Body ID should be a number.');
    }

    const bodyId = Number(req.params.body_id);

    const affectedRows = await PaxLimit.destroy({
        where: { body_id: bodyId, event_type: req.params.event_type },
    });
    if (affectedRows > 0) {
        return res.json({
            success: true,
            message: `The limit for a body ${bodyId} was deleted, using default one now.`,
        });
    }

    return errors.makeNotFoundError(res, `There's no limit for body with the ID ${bodyId}.`);
};
