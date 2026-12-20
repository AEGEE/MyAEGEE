const {
    Permission,
    BodyMembership,
    CircleMembership,
    Circle,
    User,
} = require('../models');
const helpers = require('../lib/helpers');
const { sequelize, Sequelize } = require('../lib/sequelize');
const mailer = require('../lib/mailer');
const googleWorkspace = require('../lib/google-workspace');
const constants = require('../lib/constants');
const errors = require('../lib/errors');
const config = require('../config');

exports.listAllMemberships = async (req, res) => {
    if (req.query.holds_permission) {
        return exports.listAllMembershipsWithPermission(req, res);
    }

    if (!req.permissions.hasPermission('view_members:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission view_members:body is required, but not present.'
        );
    }

    const result = await BodyMembership.findAndCountAll({
        where: {
            body_id: req.currentBody.id,
            ...helpers.filterBy(
                req.query.query,
                constants.FIELDS_TO_QUERY.BODY_MEMBERSHIP
            ),
        },
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query),
        include: [User],
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count },
    });
};

exports.listAllMembershipsWithPermission = async (req, res) => {
    if (!req.permissions.hasPermission('view_members:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission view_members:body is required, but not present.'
        );
    }

    if (
        !req.query.holds_permission.action
    || !req.query.holds_permission.object
    ) {
        return errors.makeBadRequestError(
            res,
            'Action or object is not specified.'
        );
    }

    const permission = await Permission.findOne({
        where: {
            scope: 'local',
            action: req.query.holds_permission.action,
            object: req.query.holds_permission.object,
        },
    });

    if (!permission) {
        return errors.makeNotFoundError(res, 'Permission is not found.');
    }

    const circles = await req.permissions.fetchPermissionCircles(permission);
    const circleIds = circles.map((circle) => circle.id);

    const result = await BodyMembership.findAndCountAll({
        where: {
            body_id: req.currentBody.id,
            '$user.circle_memberships.circle_id$': { [Sequelize.Op.in]: circleIds },
            '$user.circle_memberships.circle.body_id$': req.currentBody.id,
            ...helpers.filterBy(
                req.query.query,
                constants.FIELDS_TO_QUERY.BODY_MEMBERSHIP
            ),
        },
        ...helpers.getPagination(req.query),
        order: helpers.getSorting(req.query),
        include: [
            {
                model: User,
                include: [
                    {
                        model: CircleMembership,
                        include: [Circle],
                    },
                ],
            },
        ],
    });

    return res.json({
        success: true,
        data: result.rows,
        meta: { count: result.count },
    });
};

exports.getMembership = async (req, res) => {
    if (!req.permissions.hasPermission('view_members:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission view_members:body is required, but not present.'
        );
    }

    return res.json({
        success: true,
        data: req.currentBodyMembership,
    });
};

exports.createMembership = async (req, res) => {
    if (!req.permissions.hasPermission('add_member:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission add_member:body is required, but not present.'
        );
    }

    const user = await User.findByPk(req.body.user_id);
    if (!user) {
        return errors.makeNotFoundError(res, 'User is not found');
    }

    let membership;

    await sequelize.transaction(async (t) => {
        const bodyCount = await BodyMembership.count({
            where: { user_id: user.id },
        });

        membership = await BodyMembership.create(
            {
                user_id: user.id,
                body_id: req.currentBody.id,
            },
            { transaction: t }
        );

        if (bodyCount === 0) {
            await googleWorkspace.ensureAccount(user, req.currentBody, t);

            await mailer.sendMail({
                to: user.notification_email,
                subject: constants.MAIL_SUBJECTS.NEW_MEMBER,
                template: 'new_member.html',
                parameters: {
                    member_firstname: user.first_name,
                    member_lastname: user.last_name,
                    body_name: req.currentBody.name,
                    body_id: req.currentBody.id,
                },
            });

            await mailer.sendMail({
                to: config.google_workspace_notifications,
                subject: constants.MAIL_SUBJECTS.WORKSPACE_NEW_MEMBER,
                template: 'workspace_new_member.html',
                parameters: {
                    member_firstname: user.first_name,
                    member_lastname: user.last_name,
                    user_id: user.id,
                    member_email: user.email,
                },
            });
        }
    });

    return res.json({
        success: true,
        data: membership,
    });
};

exports.updateMembership = async (req, res) => {
    if (!req.permissions.hasPermission('update_member:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission update_member:body is required, but not present.'
        );
    }

    await req.currentBodyMembership.update({ comment: req.body.comment });
    return res.json({
        success: true,
        data: req.currentBodyMembership,
    });
};

exports.deleteMembership = async (req, res) => {
    if (!req.permissions.hasPermission('delete_member:body')) {
        return errors.makeForbiddenError(
            res,
            'Permission delete_member:body is required, but not present.'
        );
    }

    await req.currentBodyMembership.destroy();

    // Last body gone: suspend the @aegee.eu account. A Google failure does not
    // block; it comes back as google_workspace_warning for the admin.
    const response = { success: true, message: 'Membership is deleted' };
    const workspace = await googleWorkspace.afterLeavingBody(req.currentBodyMembership.user_id);
    googleWorkspace.addToResponse(response, workspace);

    return res.json(response);
};

exports.deleteOwnMembership = async (req, res) => {
    const bodyMembership = await BodyMembership.findOne({
        where: { user_id: req.user.id, body_id: req.currentBody.id },
    });

    if (!bodyMembership) {
        return errors.makeNotFoundError(res, 'You are not a member.');
    }

    await bodyMembership.destroy();

    // Same as being removed: leaving the last body suspends the @aegee.eu
    // account. The Google Workspace admins get mailed either way, so a member
    // is not asked to fix a Google failure they have no access to.
    const response = { success: true, message: 'Membership is deleted.' };
    const workspace = await googleWorkspace.afterLeavingBody(req.user.id);
    googleWorkspace.addToResponse(response, workspace);

    return res.json(response);
};
