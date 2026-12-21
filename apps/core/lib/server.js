const express = require('express');
const qs = require('qs');
const bodyParser = require('body-parser');
const cors = require('cors');

const queryBoolean = require('./query-boolean');
const morgan = require('./morgan');
const db = require('./sequelize');
const log = require('./logger');
const config = require('../config');
const helpers = require('./helpers');
const errors = require('./errors');
const Bugsnag = require('./bugsnag');
const cron = require('./cron');
const imageserv = require('./imageserv');

const middlewares = require('../middlewares/generic');
const fetch = require('../middlewares/fetch');
const myPermissions = require('../middlewares/my-permissions');
const campaigns = require('../middlewares/campaigns');
const register = require('../middlewares/register');
const login = require('../middlewares/login');
const members = require('../middlewares/members');
const bodies = require('../middlewares/bodies');
const circles = require('../middlewares/circles');
const permissions = require('../middlewares/permissions');
const bodyMemberships = require('../middlewares/body-memberships');
const joinRequests = require('../middlewares/join-requests');
const bodyCampaigns = require('../middlewares/body-campaigns');
const payments = require('../middlewares/payments');
const circleMemberships = require('../middlewares/circle-memberships');
const circlePermissions = require('../middlewares/circle-permissions');
const endpointsMetrics = require('../middlewares/endpoint-metrics');
const metrics = require('../middlewares/metrics');
const bugReport = require('../middlewares/bug-report');
const resources = require('../middlewares/resources');

const GeneralRouter = express.Router({ mergeParams: true });
const MemberRouter = express.Router({ mergeParams: true });
const BodiesRouter = express.Router({ mergeParams: true });
const BodyMembershipsRouter = express.Router({ mergeParams: true });
const JoinRequestsRouter = express.Router({ mergeParams: true });
const CirclesRouter = express.Router({ mergeParams: true });
const PermissionsRouter = express.Router({ mergeParams: true });
const CampaignsRouter = express.Router({ mergeParams: true });
const BodyCampaignsRouter = express.Router({ mergeParams: true });
const PaymentsRouter = express.Router({ mergeParams: true });
const CircleMembershipsRouter = express.Router({ mergeParams: true });
const ResourceCategoriesRouter = express.Router({ mergeParams: true });
const ResourceLinksRouter = express.Router({ mergeParams: true });

const server = express();
// Express 5 defaults to the 'simple' query parser, and its 'extended' parser
// lowers qs's array limit to 20. Keep Express 4's behaviour: nested and bracketed
// parameters (filter[status]=..., type[]=...) with up to 1000 array items.
server.set('query parser', (str) => qs.parse(str, { allowPrototypes: true, arrayLimit: 1000 }));
// Requests come through Traefik, which appends the client IP to X-Forwarded-For.
server.set('trust proxy', 1);
server.use(bodyParser.json());
// The routes read fields from `req.body`. The JSON parser leaves it unset for a request without
// a body, and a JSON list has no fields, so both are handled like an empty object.
server.use((req, res, next) => {
    if (req.body === undefined || Array.isArray(req.body)) {
        req.body = {};
    }

    // Postgres cannot store U+0000 in a text, so a body with one is refused before any model sees it.
    if (helpers.containsNulCharacter(req.body)) {
        return errors.makeBadRequestError(
            res,
            'Texts in the request body cannot contain the character U+0000.',
        );
    }

    return next();
});
server.use(morgan);
server.use(queryBoolean());
server.use(cors());

process.on('unhandledRejection', (err) => {
    log.error({ err }, 'Unhandled rejection');

    if (process.env.NODE_ENV !== 'test') {
        Bugsnag.notify(err);
    }
});

// Endpoints not requiring authorization.
GeneralRouter.get('/healthcheck', middlewares.healthcheck);
GeneralRouter.get('/metrics', metrics.getMetrics);
GeneralRouter.get('/metrics/requests', endpointsMetrics.getEndpointMetrics);
GeneralRouter.post('/signup/:campaign_id', campaigns.registerUser);
GeneralRouter.post('/confirm-email', register.confirmEmail);
GeneralRouter.post('/confirm-email-change', members.confirmEmailChange);
GeneralRouter.post('/login', login.login);
GeneralRouter.post('/logout', login.logout);
GeneralRouter.post('/password_reset', login.passwordReset);
GeneralRouter.post('/password_confirm', login.passwordConfirm);
GeneralRouter.post('/renew', login.renew);

// Endpoints allowing unauthorized and authorized access.
GeneralRouter.use(middlewares.maybeAuthorize);
GeneralRouter.get('/bodies', bodies.listAllBodies);
GeneralRouter.post('/bug-report', bugReport.rateLimit, bugReport.reportBug);

// Endpoints not allowing unauthorized access.
// Not using this line here:
// GeneralRouter.use(middlewares.ensureAuthorized);
// because it'll also affect the middlewares for 404 and 500 errors.
GeneralRouter.get('/my_permissions', middlewares.ensureAuthorized, myPermissions.getMyPermissions);
GeneralRouter.post(
    '/my_permissions',
    middlewares.ensureAuthorized,
    myPermissions.getMyCirclesWithPermission,
);
GeneralRouter.get('/members', middlewares.ensureAuthorized, members.listAllUsers);
GeneralRouter.get('/members_search', middlewares.ensureAuthorized, members.searchAllUsers);
GeneralRouter.get('/members_email', middlewares.ensureAuthorized, members.getUsersEmail);
GeneralRouter.post('/bodies', middlewares.ensureAuthorized, bodies.createBody);
GeneralRouter.get('/circles', middlewares.ensureAuthorized, circles.listAllCircles);
GeneralRouter.post('/circles', middlewares.ensureAuthorized, circles.createCircle);
GeneralRouter.get('/permissions', middlewares.ensureAuthorized, permissions.listAllPermissions);
GeneralRouter.post('/permissions', middlewares.ensureAuthorized, permissions.createPermission);
GeneralRouter.get('/campaigns', middlewares.ensureAuthorized, campaigns.listAllCampaigns);
GeneralRouter.post('/campaigns', middlewares.ensureAuthorized, campaigns.createCampaign);
GeneralRouter.get('/resources', middlewares.ensureAuthorized, resources.listAllResources);
GeneralRouter.post('/resources/categories', middlewares.ensureAuthorized, resources.createCategory);
GeneralRouter.post('/resources/links', middlewares.ensureAuthorized, resources.createLink);

// Everything related to a specific (maybe logged in) user. Auth only.
MemberRouter.use(middlewares.maybeAuthorize, middlewares.ensureAuthorized, fetch.fetchUser);
MemberRouter.get('/my_permissions', myPermissions.getMyPermissions);
MemberRouter.put('/active', members.setUserActive);
MemberRouter.put('/event-application-ban', members.setEventApplicationBan);
MemberRouter.delete('/event-application-ban', members.liftEventApplicationBan);
MemberRouter.put('/superadmin', members.setUserSuperadmin);
MemberRouter.post('/confirm', members.confirmUser);
MemberRouter.put('/primary-body', members.setPrimaryBody);
MemberRouter.put('/email', members.triggerEmailChange);
MemberRouter.put('/password', members.setUserPassword);
MemberRouter.post('/listserv', members.subscribeListserv);
MemberRouter.get('/lookup', members.lookupUser);
MemberRouter.get('/', members.getUser);
MemberRouter.put('/', members.updateUser);
MemberRouter.delete('/', members.deleteUser);
MemberRouter.post('/upload', imageserv.uploadImage);
MemberRouter.get('/image', imageserv.getImage);
MemberRouter.delete('/image', imageserv.removeImage);

// Everything related to a specific body. Auth only (except for body details).
BodiesRouter.use(middlewares.maybeAuthorize, fetch.fetchBody);
BodiesRouter.get('/', bodies.getBody);
BodiesRouter.use(middlewares.ensureAuthorized);
BodiesRouter.get('/my_permissions', myPermissions.getMyPermissions);
BodiesRouter.get('/campaigns', bodyCampaigns.listAllCampaigns);
BodiesRouter.post('/campaigns', bodyCampaigns.createCampaign);
BodiesRouter.post('/circles', bodies.createBoundCircle);
BodiesRouter.get('/members', bodyMemberships.listAllMemberships);
BodiesRouter.post('/members', bodyMemberships.createMembership);
BodiesRouter.delete('/members', bodyMemberships.deleteOwnMembership);
BodiesRouter.post('/create-member', bodies.createMember);
BodiesRouter.get('/join-requests', joinRequests.listAllJoinRequests);
BodiesRouter.post('/join-requests', joinRequests.createJoinRequest);
BodiesRouter.get('/payments', payments.listAllPayments);
BodiesRouter.post('/payments', payments.createPayment);
BodiesRouter.put('/status', bodies.setBodyStatus);
BodiesRouter.put('/', bodies.updateBody);

// Everything related to a specific body membership. Auth only.
BodyMembershipsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchBody,
    fetch.fetchMembership,
);
BodyMembershipsRouter.get('/', bodyMemberships.getMembership);
BodyMembershipsRouter.put('/', bodyMemberships.updateMembership);
BodyMembershipsRouter.delete('/', bodyMemberships.deleteMembership);

// Everything related to a specific join request. Auth only.
JoinRequestsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchBody,
    fetch.fetchJoinRequest,
);
JoinRequestsRouter.put('/status', joinRequests.changeRequestStatus);
JoinRequestsRouter.put('/withdraw', joinRequests.withdrawJoinRequest);
JoinRequestsRouter.put('/', joinRequests.updateJoinRequest);

// Everything related to a specific circle. Auth only.
CirclesRouter.use(middlewares.maybeAuthorize, middlewares.ensureAuthorized, fetch.fetchCircle);
CirclesRouter.get('/my_permissions', myPermissions.getMyPermissions);
CirclesRouter.get('/permissions', circles.getCirclePermissions);
CirclesRouter.post('/permissions', circlePermissions.addPermission);
CirclesRouter.delete('/permissions/:permission_id', circlePermissions.deletePermission);
CirclesRouter.get('/', circles.getCircle);
CirclesRouter.put('/parent', circles.setParentCircle);
CirclesRouter.get('/members', circleMemberships.listCircleMembers);
CirclesRouter.post('/members', circleMemberships.createMembership);
CirclesRouter.delete('/members', circleMemberships.deleteOwnMembership);
CirclesRouter.put('/', circles.updateCircle);
CirclesRouter.delete('/', circles.deleteCircle);

// Everything related to a specific circle membership. Auth only.
CircleMembershipsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchCircle,
    fetch.fetchCircleMembership,
);
CircleMembershipsRouter.get('/', circleMemberships.getMembership);
CircleMembershipsRouter.put('/', circleMemberships.updateMembership);
CircleMembershipsRouter.delete('/', circleMemberships.deleteMembership);

// Everything related to a specific permission. Auth only.
PermissionsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchPermission,
);
PermissionsRouter.get('/', permissions.getPermission);
PermissionsRouter.get('/members', permissions.getPermissionMembers);
PermissionsRouter.put('/', permissions.updatePermission);
PermissionsRouter.delete('/', permissions.deletePermission);

// Everything related to a specific campaign. Auth only.
CampaignsRouter.use(middlewares.maybeAuthorize, fetch.fetchCampaign);
CampaignsRouter.get('/', campaigns.getCampaign);
CampaignsRouter.use(middlewares.ensureAuthorized);
CampaignsRouter.get('/members', campaigns.listCampaignMembers);
CampaignsRouter.put('/', campaigns.updateCampaign);
CampaignsRouter.delete('/', campaigns.deleteCampaign);

// Everything related to a specific body campaign. Auth only.
BodyCampaignsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchBody,
    fetch.fetchBodyCampaign,
);
BodyCampaignsRouter.get('/members', bodyCampaigns.listCampaignMembers);
BodyCampaignsRouter.get('/', bodyCampaigns.getCampaign);
BodyCampaignsRouter.put('/', bodyCampaigns.updateCampaign);
BodyCampaignsRouter.delete('/', bodyCampaigns.deleteCampaign);

// Everything related to a specific payment. Auth only.
PaymentsRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchBody,
    fetch.fetchPayment,
);
PaymentsRouter.put('/', payments.updatePayment);
PaymentsRouter.delete('/', payments.deletePayment);

// Everything related to a specific section of the Resources page. Auth only.
ResourceCategoriesRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchResourceCategory,
);
ResourceCategoriesRouter.get('/', resources.getCategory);
ResourceCategoriesRouter.put('/', resources.updateCategory);
ResourceCategoriesRouter.delete('/', resources.deleteCategory);
ResourceCategoriesRouter.put('/links/order', resources.setLinksOrder);

// Everything related to a specific link of the Resources page. Auth only.
ResourceLinksRouter.use(
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    fetch.fetchResourceLink,
);
ResourceLinksRouter.get('/', resources.getLink);
ResourceLinksRouter.put('/', resources.updateLink);
ResourceLinksRouter.delete('/', resources.deleteLink);

server.use(endpointsMetrics.addEndpointMetrics);
server.get(
    '/members/unconfirmed',
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    members.listAllUnconfirmedUsers,
);
// Before the section router, which would take `order` as a section ID.
server.put(
    '/resources/categories/order',
    middlewares.maybeAuthorize,
    middlewares.ensureAuthorized,
    resources.setCategoriesOrder,
);
server.use(
    '/members/:user_id',
    endpointsMetrics.recordMountPath('/members/:user_id'),
    MemberRouter,
);
server.use(
    '/bodies/:body_id/members/:membership_id',
    endpointsMetrics.recordMountPath('/bodies/:body_id/members/:membership_id'),
    BodyMembershipsRouter,
);
server.use(
    '/bodies/:body_id/join-requests/:request_id',
    endpointsMetrics.recordMountPath('/bodies/:body_id/join-requests/:request_id'),
    JoinRequestsRouter,
);
server.use(
    '/bodies/:body_id/campaigns/:campaign_id',
    endpointsMetrics.recordMountPath('/bodies/:body_id/campaigns/:campaign_id'),
    BodyCampaignsRouter,
);
server.use(
    '/bodies/:body_id/payments/:payment_id',
    endpointsMetrics.recordMountPath('/bodies/:body_id/payments/:payment_id'),
    PaymentsRouter,
);
server.use('/bodies/:body_id', endpointsMetrics.recordMountPath('/bodies/:body_id'), BodiesRouter);
server.use(
    '/circles/:circle_id/members/:membership_id',
    endpointsMetrics.recordMountPath('/circles/:circle_id/members/:membership_id'),
    CircleMembershipsRouter,
);
server.use(
    '/circles/:circle_id',
    endpointsMetrics.recordMountPath('/circles/:circle_id'),
    CirclesRouter,
);
server.use(
    '/permissions/:permission_id',
    endpointsMetrics.recordMountPath('/permissions/:permission_id'),
    PermissionsRouter,
);
server.use(
    '/campaigns/:campaign_id',
    endpointsMetrics.recordMountPath('/campaigns/:campaign_id'),
    CampaignsRouter,
);
server.use(
    '/resources/categories/:category_id',
    endpointsMetrics.recordMountPath('/resources/categories/:category_id'),
    ResourceCategoriesRouter,
);
server.use(
    '/resources/links/:link_id',
    endpointsMetrics.recordMountPath('/resources/links/:link_id'),
    ResourceLinksRouter,
);
server.use('/', endpointsMetrics.recordMountPath('/'), GeneralRouter);

server.use(middlewares.notFound);
server.use(middlewares.errorHandler);

let app;
async function startServer() {
    return new Promise((res, rej) => {
        // Host, port and environment only: the configuration holds passwords and keys.
        log.info(
            { host: config.host, port: config.port, env: process.env.NODE_ENV },
            'Starting server',
        );
        const localApp = server.listen(config.port, async (err) => {
            // Express 5 also calls this on startup errors (EADDRINUSE etc.).
            if (err) {
                return rej(err);
            }
            app = localApp;
            log.info({ host: 'http://localhost:' + config.port }, 'Up and running, listening');
            await db.authenticate();
            log.info('DB connection is successful.');

            // no need it in test
            if (process.env.NODE_ENV !== 'test') {
                await cron.registerAllTasks();
                log.info('All cron tasks are registered.');
            }

            return res();
        });
        localApp.on('error', (err) => rej(new Error('Error starting server: ' + err.stack)));
    });
}

async function stopServer() {
    log.info('Stopping server...');
    app.close();
    if (process.env.NODE_ENV !== 'test') {
        await db.close();
    }
    app = null;
}

module.exports = {
    app,
    server,
    stopServer,
    startServer,
};
