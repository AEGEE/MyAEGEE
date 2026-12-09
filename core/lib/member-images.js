const { BodyMembership } = require('../models');
const { Sequelize } = require('./sequelize');

exports.hideImagesOutsideOwnBodies = async (req, users) => {
    if (req.permissions.hasPermission('global:view:member')) {
        return;
    }

    const withImage = users.filter((user) => user.image && user.id !== req.user.id);
    if (withImage.length === 0) {
        return;
    }

    const sharedMemberships = await BodyMembership.findAll({
        where: {
            user_id: { [Sequelize.Op.in]: withImage.map((user) => user.id) },
            body_id: { [Sequelize.Op.in]: req.user.bodies.map((body) => body.id) }
        },
        attributes: ['user_id']
    });
    const sharingBody = new Set(sharedMemberships.map((membership) => membership.user_id));

    for (const user of withImage) {
        if (!sharingBody.has(user.id)) {
            user.setDataValue('image', null);
        }
    }
};
