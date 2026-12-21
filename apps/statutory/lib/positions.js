const xlsx = require('node-xlsx').default;

const core = require('./core');
const errors = require('./errors');
const { Position, Candidate, Image } = require('../models');
const helpers = require('./helpers');
const constants = require('./constants');
const logger = require('./logger');

exports.findPosition = async (req, res, next) => {
    if (!helpers.isNumber(req.params.position_id)) {
        return errors.makeBadRequestError(res, 'The position ID is invalid.');
    }

    // Only a position of the event in the URL.
    const position = await Position.findOne({
        where: {
            id: Number(req.params.position_id),
            event_id: req.event.id,
            deleted: false,
        },
    });

    if (!position) {
        return errors.makeNotFoundError(res, 'Position is not found.');
    }

    req.permissions = helpers.getPositionPermissions({
        permissions: req.permissions,
        position,
    });

    req.position = position;
    return next();
};

exports.listAllPositions = async (req, res) => {
    const positions = await Position.findAll({
        where: { event_id: req.event.id, deleted: false },
        // By ID for rows that were created in the same millisecond.
        order: [
            ['created_at', 'ASC'],
            ['id', 'ASC'],
        ],
    });
    return res.json({
        success: true,
        data: positions,
    });
};

exports.listPositionsWithAllCandidates = async (req, res) => {
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You cannot manage positions.');
    }

    let positions = await Position.findAll({
        where: { event_id: req.event.id, deleted: false },
        order: [
            ['created_at', 'ASC'],
            ['id', 'ASC'],
            [Candidate, 'created_at', 'ASC'],
            [Candidate, 'id', 'ASC'],
        ],
        include: [
            {
                model: Candidate,
                include: Image,
            },
        ],
    });

    // TODO: use core.getMails for this, fetching the notification_email of the candidates of all positions together
    positions = await Promise.all(
        positions.map(async (position) => {
            position.candidates = await Promise.all(
                position.candidates.map(async (candidate) => {
                    const user = await core.fetchApplicationUser(candidate.user_id);

                    candidate.dataValues.notification_email = user.notification_email;

                    return candidate;
                }),
            );
            return position;
        }),
    );

    return res.json({
        success: true,
        data: positions,
    });
};

exports.listPositionsWithApprovedCandidates = async (req, res) => {
    let positions = await Position.findAll({
        where: { event_id: req.event.id, deleted: false },
        order: [
            ['created_at', 'ASC'],
            ['id', 'ASC'],
            [Candidate, 'created_at', 'ASC'],
            [Candidate, 'id', 'ASC'],
        ],
        include: [
            {
                model: Candidate,
                include: Image,
            },
        ],
    });

    // TODO: use core.getMails for this, fetching the notification_email of the candidates of all positions together
    positions = await Promise.all(
        positions.map(async (position) => {
            position.candidates = await Promise.all(
                position.candidates.map(async (candidate) => {
                    const user = await core.fetchApplicationUser(candidate.user_id);

                    candidate.dataValues.notification_email = user.notification_email;

                    return candidate;
                }),
            );
            return position;
        }),
    );

    // Only returning these candidatures which are approved.
    // For those pending (rejected would be filtered out),
    // only the id and the status would be returned.
    // Status is for every position, so we can filter on that
    // on the frontend.
    const filtered = positions.map((position) => {
        const jsonPosition = position.toJSON();

        jsonPosition.candidates = position.candidates
            .filter((candidate) => candidate.status !== 'rejected')
            .map((candidate) => {
                if (candidate.status === 'approved') {
                    return helpers.blacklistObject(candidate.toJSON(), [
                        'email',
                        'notification_email',
                    ]); // the email should be visible to JC only
                }

                return helpers.whitelistObject(
                    candidate.toJSON(),
                    constants.ALLOWED_PENDING_CANDIDATE_FIELDS,
                );
            });

        return jsonPosition;
    });

    return res.json({
        success: true,
        data: filtered,
    });
};

exports.createPosition = async (req, res) => {
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You cannot manage positions.');
    }

    // Only the fields of the position form are saved, anything else in the request is ignored.
    req.body = helpers.whitelistObject(req.body, constants.POSITION_FORM_FIELDS);
    req.body.event_id = req.event.id;

    const newPosition = await Position.create(req.body);

    return res.json({
        success: true,
        data: newPosition,
    });
};

exports.editPosition = async (req, res) => {
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You cannot manage positions.');
    }

    // Only the fields of the position form are saved, anything else in the request is ignored.
    req.body = helpers.whitelistObject(req.body, constants.POSITION_FORM_FIELDS);
    // returning: the answer has the values as they were stored, not as they were sent.
    await req.position.update(req.body, {
        returning: true,
        fields: helpers.changedFields(req.position, req.body, constants.PERIOD_FIELDS),
    });

    return res.json({
        success: true,
        data: req.position,
    });
};

exports.deletePosition = async (req, res) => {
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You cannot manage positions.');
    }

    await req.position.update({ deleted: true });

    return res.json({
        success: true,
        message: 'The position was deleted.',
    });
};

exports.updatePositionStatus = async (req, res) => {
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You cannot manage positions.');
    }

    if (helpers.isDefined(req.body.status)) {
        await req.position.update({ status: req.body.status });
    }

    return res.json({
        success: true,
        data: req.position,
    });
};

exports.exportAll = async (req, res) => {
    // Exporting candidates as XLSX for JC/whoever.
    if (!req.permissions.manage_candidates) {
        return errors.makeForbiddenError(res, 'You are not allowed to export candidates.');
    }

    req.query.select = helpers.toList(req.query.select);
    if (!Array.isArray(req.query.select)) {
        req.query.select = Object.keys(constants.CANDIDATE_FIELDS);
    }

    if (typeof req.query.filter !== 'object') {
        req.query.filter = {};
    }

    const filterError = helpers.getFilterError(
        req.query.filter,
        constants.ALLOWED_CANDIDATE_FILTER_FIELDS,
    );
    if (filterError) {
        return errors.makeBadRequestError(res, filterError);
    }

    // Default query is empty.
    const defaultFilter = {};

    // Then applying user filter on it.
    const applicationsFilter = Object.assign(defaultFilter, req.query.filter);

    const headersNames = constants.CANDIDATE_FIELDS;
    const headers = req.query.select.map((field) => headersNames[field]);

    // The export is always for this event only.
    const applications = await Candidate.findAll({
        where: {
            ...applicationsFilter,
            '$position.event_id$': req.event.id,
            '$position.deleted$': false,
        },
        include: [
            {
                model: Position,
                select: ['name', 'id', 'deleted'],
            },
        ],
    });

    let mails = [];

    if (applications.length > 0) {
        const userIds = applications.map((application) => application.user_id).toString();
        mails = await core.getMails(req, userIds);
    }

    for (const application of applications) {
        const user = mails.find((m) => application.user_id === m.id);

        if (!user) {
            logger.warn({ user_id: application.user_id }, 'Could not find user');
            continue;
        }

        application.dataValues.notification_email = user.notification_email;
    }

    const resultArray = applications
        .map((application) => application.toJSON())
        .map((application) => helpers.flattenObject(application))
        .map((application) => {
            return req.query.select.map((field) => helpers.beautify(application[field]));
        });

    const resultBuffer = xlsx.build([
        {
            name: 'Candidates stats',
            data: [headers, ...resultArray],
        },
    ]);

    res.setHeader(
        'Content-type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-disposition', 'attachment; filename=stats.xlsx');

    return res.send(resultBuffer);
};
