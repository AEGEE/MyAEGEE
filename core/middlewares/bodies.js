const { Body, User, BodyMembership, JoinRequest, Circle, Payment } = require('../models');
const helpers = require('../lib/helpers');
const constants = require('../lib/constants');
const errors = require('../lib/errors');
const { sequelize } = require('../lib/sequelize');
const googleWorkspace = require('../lib/google-workspace');

exports.listAllBodies = async (req, res) => {
    if (req.query.all) {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: 'You are not authorized.'
            });
        }

        if (!req.permissions.hasPermission('global:view_deleted:body')) {
            return errors.makeForbiddenError(res, 'Permission global:view_deleted:body is required, but not present.');
        }
    }

    const where = {
        ...helpers.filterBy(req.query.query, constants.FIELDS_TO_QUERY.BODY),
        ...helpers.findBy(req.query, constants.FIELDS_TO_FIND.BODY)
    };

    if (!req.query.all) {
        where.status = 'active';
    }

    if (!req.query.sort) {
        req.query.sort = 'name';
    }

    if (!req.user) {
        where.type = ['antenna', 'contact antenna', 'contact'];
    }

    const result = await Body.findAndCountAll({
        where,
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query)
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count }
    });
};

exports.getBody = async (req, res) => {
    if (req.currentBody.status === 'deleted' && (!req.user || !req.permissions.hasPermission('view_deleted:body'))) {
        return errors.makeForbiddenError(res, 'Permission view_deleted:body is required, but not present.');
    }

    return res.json({
        success: true,
        data: req.currentBody
    });
};

exports.createBody = async (req, res) => {
    if (!req.permissions.hasPermission('global:create:body')) {
        return errors.makeForbiddenError(res, 'Permission global:create:body is required, but not present.');
    }

    // TODO: filter out fields that are changed in the other way
    const body = await Body.create(req.body);
    return res.json({
        success: true,
        data: body
    });
};

exports.updateBody = async (req, res) => {
    if (!req.permissions.hasPermission('update:body')) {
        return errors.makeForbiddenError(res, 'Permission update:body is required, but not present.');
    }

    await req.currentBody.update(req.body, { fields: req.permissions.getPermissionFilters('update:body') });
    return res.json({
        success: true,
        data: req.currentBody
    });
};

exports.setBodyStatus = async (req, res) => {
    if (!req.permissions.hasPermission('global:delete:body')) {
        return errors.makeForbiddenError(res, 'Permission global:delete:body is required, but not present.');
    }

    // TODO: delete all the payments if the body is deleted.
    let formerMemberIds = [];
    await sequelize.transaction(async (t) => {
        await req.currentBody.update({ status: req.body.status }, { transaction: t });
        if (req.currentBody.status !== 'deleted') {
            return;
        }

        // Deleting all the stuff related to body.
        const memberships = await BodyMembership.findAll({ where: { body_id: req.currentBody.id }, transaction: t });
        formerMemberIds = memberships.map((membership) => membership.user_id);

        await JoinRequest.destroy({ where: { body_id: req.currentBody.id }, transaction: t });
        await BodyMembership.destroy({ where: { body_id: req.currentBody.id }, transaction: t });
        await Circle.destroy({ where: { body_id: req.currentBody.id }, transaction: t });
        await Payment.destroy({ where: { body_id: req.currentBody.id }, transaction: t });
    });

    // Members for whom this was the last body lose their @aegee.eu account
    // (suspended, never deleted). Sequential, to go easy on the Google API.
    const response = { success: true, data: req.currentBody };
    for (const userId of formerMemberIds) {
        // eslint-disable-next-line no-await-in-loop
        const workspace = await googleWorkspace.afterLeavingBody(userId);
        googleWorkspace.addToResponse(response, workspace);
    }

    return res.json(response);
};

exports.createMember = async (req, res) => {
    if (!req.permissions.hasPermission('create_member:body')) {
        return errors.makeForbiddenError(res, 'Permission create_member:body is required, but not present.');
    }

    // TODD: send mail to a user

    // Confirming user by default
    const password = await helpers.getRandomBytes(constants.TOKEN_LENGTH.PASSWORD);
    let membership;

    await sequelize.transaction(async (t) => {
        const user = await User.create({
            ...req.body,
            password,
            mail_confirmed_at: new Date()
        }, {
            fields: [
                ...constants.FIELDS_TO_UPDATE.USER.CREATE,
                'mail_confirmed_at'
            ],
            transaction: t
        });

        membership = await BodyMembership.create({
            user_id: user.id,
            body_id: req.currentBody.id
        }, { transaction: t });

        await googleWorkspace.ensureAccount(user, req.currentBody, t);
    });

    return res.json({
        success: true,
        data: membership
    });
};

// This endpoint is for creating bound circles only.
exports.createBoundCircle = async (req, res) => {
    if (!req.permissions.hasPermission('create:circle')) {
        return errors.makeForbiddenError(res, 'Permission create:circle is required, but not present.');
    }

    req.body.body_id = req.currentBody.id;

    const circle = await Circle.create(req.body);

    return res.json({
        success: true,
        data: circle
    });
};
