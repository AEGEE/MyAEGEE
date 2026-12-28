// The same rule applies to the profile, mutation responses and the picture itself.
function canViewImage(req, user) {
    if (
        req.user.id === user.id ||
        req.permissions.hasPermission('global:view:member') ||
        req.permissions.hasPermission('join_request:view:member')
    ) {
        return true;
    }

    if (
        !req.permissions.hasPermission('view:member') &&
        !req.permissions.hasPermission('view_members:body')
    ) {
        return false;
    }

    const ownBodyIds = new Set(req.user.bodies.map((body) => body.id));
    return user.bodies.some((body) => ownBodyIds.has(body.id));
}

function hideImageIfNotAllowed(req, user) {
    if (!canViewImage(req, user)) {
        user.setDataValue('image', null);
    }
}

module.exports = { canViewImage, hideImageIfNotAllowed };
