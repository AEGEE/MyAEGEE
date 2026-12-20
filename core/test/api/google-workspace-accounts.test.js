const nock = require('nock');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');
const mock = require('../scripts/mock');
const { User, BodyMembership, JoinRequest } = require('../../models');
const config = require('../../config');

// The google-workspace service is mocked with nock (see test/scripts/mock.js):
// by default POST /account answers 201 with primaryEmail `user<id>@aegee.eu`.
describe('Google Workspace accounts', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        await mock.mockAll();
    });

    afterEach(async () => {
        await generator.clearAll();
        await mock.cleanAll();
    });

    describe('when an admin adds a member to a body', () => {
        const addToBody = async (admin, body, user) => {
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'add_member', object: 'body' });

            return request({
                uri: '/bodies/' + body.id + '/members',
                method: 'POST',
                headers: { 'X-Auth-Token': token.value },
                body: { user_id: user.id }
            });
        };

        test('should create an account for the first body', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const body = await generator.createBody();

            const res = await addToBody(admin, body, user);

            expect(res.statusCode).toEqual(200);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(`user${user.id}@aegee.eu`);
        });

        test('should not call google-workspace for a second body', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const firstBody = await generator.createBody();
            const secondBody = await generator.createBody();
            await generator.createBodyMembership(firstBody, user);

            // If google-workspace were called, this mock would make the request fail.
            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const res = await addToBody(admin, secondBody, user);

            expect(res.statusCode).toEqual(200);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(null);
        });

        test('should not call google-workspace if the user already has an account', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser({ gsuite_id: 'already.here@aegee.eu' });
            const body = await generator.createBody();

            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const res = await addToBody(admin, body, user);

            expect(res.statusCode).toEqual(200);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual('already.here@aegee.eu');
        });

        test('should not add the member if the account cannot be created', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const body = await generator.createBody();

            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const res = await addToBody(admin, body, user);

            expect(res.statusCode).toEqual(500);
            expect(await BodyMembership.count({ where: { user_id: user.id } })).toEqual(0);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(null);
        });

        test('should not add the member if google-workspace is unreachable', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const body = await generator.createBody();

            mock.mockAll({ googleWorkspace: { netError: true } });

            const res = await addToBody(admin, body, user);

            expect(res.statusCode).toEqual(500);
            expect(await BodyMembership.count({ where: { user_id: user.id } })).toEqual(0);
        });
    });

    describe('when a join request is approved', () => {
        const approve = async (admin, body, joinRequest) => {
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'process', object: 'join_request' });

            return request({
                uri: '/bodies/' + body.id + '/join-requests/' + joinRequest.id + '/status',
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { status: 'approved' }
            });
        };

        test('should create an account for the first body', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const body = await generator.createBody();
            const joinRequest = await generator.createJoinRequest(body, user);

            const res = await approve(admin, body, joinRequest);

            expect(res.statusCode).toEqual(200);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(`user${user.id}@aegee.eu`);
        });

        test('should keep the join request pending if the account cannot be created', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const user = await generator.createUser();
            const body = await generator.createBody();
            const joinRequest = await generator.createJoinRequest(body, user);

            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const res = await approve(admin, body, joinRequest);

            expect(res.statusCode).toEqual(500);
            const joinRequestFromDb = await JoinRequest.findByPk(joinRequest.id);
            expect(joinRequestFromDb.status).toEqual('pending');
            expect(await BodyMembership.count({ where: { user_id: user.id } })).toEqual(0);
        });
    });

    describe('when an admin creates a member in a body', () => {
        test('should create an account for the new member', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            const body = await generator.createBody();
            await generator.createPermission({ scope: 'global', action: 'create_member', object: 'body' });

            const member = generator.generateUser();
            const res = await request({
                uri: '/bodies/' + body.id + '/create-member',
                method: 'POST',
                headers: { 'X-Auth-Token': token.value },
                body: member
            });

            expect(res.statusCode).toEqual(200);
            const userFromDb = await User.findByPk(res.body.data.user_id);
            expect(userFromDb.gsuite_id).toEqual(`user${userFromDb.id}@aegee.eu`);
        });

        test('should not create the member if the account cannot be created', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            const body = await generator.createBody();
            await generator.createPermission({ scope: 'global', action: 'create_member', object: 'body' });

            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const member = generator.generateUser();
            const res = await request({
                uri: '/bodies/' + body.id + '/create-member',
                method: 'POST',
                headers: { 'X-Auth-Token': token.value },
                body: member
            });

            expect(res.statusCode).toEqual(500);
            expect(await User.count({ where: { email: member.email } })).toEqual(0);
        });
    });

    describe('POST /members/:user_id/workspace-account (self-service)', () => {
        const requestAccount = (token, userId) => request({
            uri: '/members/' + userId + '/workspace-account',
            method: 'POST',
            headers: { 'X-Auth-Token': token.value }
        });

        test('should create an account for yourself', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.data.gsuite_id).toEqual(`user${user.id}@aegee.eu`);

            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(`user${user.id}@aegee.eu`);
        });

        test('should work with /members/me', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await requestAccount(token, 'me');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.gsuite_id).toEqual(`user${user.id}@aegee.eu`);
        });

        test('should send the primary body as antenna', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);
            const otherBody = await generator.createBody();
            const primaryBody = await generator.createBody();
            await generator.createBodyMembership(otherBody, user);
            await generator.createBodyMembership(primaryBody, user);
            await user.update({ primary_body_id: primaryBody.id });

            let sentBody;
            mock.cleanAll();
            mock.mockMailer({});
            nock(`${config.google_workspace.url}:${config.google_workspace.port}`)
                .post('/account', (requestBody) => {
                    sentBody = requestBody;
                    return true;
                })
                .reply(201, { success: true, data: { primaryEmail: 'primary@aegee.eu' } });

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(200);
            expect(sentBody).toEqual({
                userPK: user.id,
                givenName: user.first_name,
                familyName: user.last_name,
                recoveryEmail: user.email,
                antenna: primaryBody.name
            });
        });

        test('should allow an admin with update:member to do it for someone else', async () => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'update', object: 'member' });

            const user = await generator.createUser();
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.gsuite_id).toEqual(`user${user.id}@aegee.eu`);
        });

        test('should return 403 when doing it for someone else without permission', async () => {
            const requester = await generator.createUser();
            const token = await generator.createAccessToken(requester);

            const user = await generator.createUser();
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(403);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(null);
        });

        test('should return 400 if the user already has an account', async () => {
            const user = await generator.createUser({ gsuite_id: 'already.here@aegee.eu' });
            const token = await generator.createAccessToken(user);
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(400);
            expect(res.body.success).toEqual(false);
        });

        test('should return 422 if the user is not in any body', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(422);
            expect(res.body.success).toEqual(false);
        });

        test('should pass on a 409 when the address is taken', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            mock.mockAll({ googleWorkspace: { conflict: true } });

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(409);
            expect(res.body.message).toContain('already taken');
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(null);
        });

        test('should return 500 if google-workspace fails', async () => {
            const user = await generator.createUser();
            const token = await generator.createAccessToken(user);
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            mock.mockAll({ googleWorkspace: { badResponse: true } });

            const res = await requestAccount(token, user.id);

            expect(res.statusCode).toEqual(500);
            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.gsuite_id).toEqual(null);
        });
    });

    describe('PUT /members/:user_id/active (suspend/activate in both systems)', () => {
        const setActive = async (user, active) => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'update_active', object: 'member' });

            return request({
                uri: '/members/' + user.id + '/active',
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { active }
            });
        };

        test('should suspend the Google account when suspending the user', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await setActive(user, false);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.active).toEqual(false);
            expect(res.body.google_workspace_message).toContain('suspended');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
        });

        test('should activate the Google account when activating the user', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu', active: false });

            const res = await setActive(user, true);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.active).toEqual(true);
            expect(res.body.google_workspace_message).toContain('activated');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
        });

        test('should not call google-workspace if the status does not change', async () => {
            // A pending (suspended) Google account must not get activated by re-sending active=true.
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu', active: true });

            const res = await setActive(user, true);

            expect(res.statusCode).toEqual(200);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
        });

        test('should not call google-workspace if the user has no Google account', async () => {
            const user = await generator.createUser({ gsuite_id: null });

            const res = await setActive(user, false);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.active).toEqual(false);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
        });

        test('should still suspend in MyAEGEE if Google fails, and report it', async () => {
            mock.mockAll({ googleWorkspace: { suspendError: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await setActive(user, false);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.active).toEqual(false);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body.google_workspace_warning).toContain('org unit');
            expect(res.body.google_workspace_warning).toContain('Google Admin console');

            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.active).toEqual(false);
        });

        test('should still activate in MyAEGEE if google-workspace is unreachable, and report it', async () => {
            mock.mockAll({ googleWorkspace: { suspendNetError: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu', active: false });

            const res = await setActive(user, true);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.active).toEqual(true);
            expect(res.body.google_workspace_warning).toContain('ECONNREFUSED');
            expect(res.body.google_workspace_warning).toContain('activate it by hand');

            const userFromDb = await User.findByPk(user.id);
            expect(userFromDb.active).toEqual(true);
        });
    });

    describe('when a member loses a body (suspend on the last one)', () => {
        const removeFromBody = async (body, membership) => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'delete_member', object: 'body' });

            return request({
                uri: '/bodies/' + body.id + '/members/' + membership.id,
                method: 'DELETE',
                headers: { 'X-Auth-Token': token.value }
            });
        };

        const leaveBody = async (body, user) => {
            const token = await generator.createAccessToken(user);

            return request({
                uri: '/bodies/' + body.id + '/members',
                method: 'DELETE',
                headers: { 'X-Auth-Token': token.value }
            });
        };

        const deleteBody = async (body) => {
            const admin = await generator.createUser({ superadmin: true });
            const token = await generator.createAccessToken(admin);
            await generator.createPermission({ scope: 'global', action: 'delete', object: 'body' });

            return request({
                uri: '/bodies/' + body.id + '/status',
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { status: 'deleted' }
            });
        };

        const workspaceMails = () => mock.sentMails.filter((mail) => mail.template === 'workspace_deleted_member.html');

        test('removing a member from their last body suspends the account', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            const membership = await generator.createBodyMembership(body, user);

            const res = await removeFromBody(body, membership);

            expect(res.statusCode).toEqual(200);
            expect(mock.workspaceStateChanges).toEqual([{ action: 'suspend', email: 'some.member@aegee.eu' }]);
            expect(res.body.google_workspace_message).toContain('was suspended');
            expect(res.body).not.toHaveProperty('google_workspace_warning');

            expect(workspaceMails()).toHaveLength(1);
            expect(workspaceMails()[0].parameters.workspace_status).toContain('was suspended');
        });

        test('removing a member from a body that is not their last does not suspend the account', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            const otherBody = await generator.createBody();
            const membership = await generator.createBodyMembership(body, user);
            await generator.createBodyMembership(otherBody, user);

            const res = await removeFromBody(body, membership);

            expect(res.statusCode).toEqual(200);
            expect(mock.workspaceStateChanges).toEqual([]);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
            expect(workspaceMails()).toHaveLength(0);
        });

        test('leaving your last body suspends the account', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await leaveBody(body, user);

            expect(res.statusCode).toEqual(200);
            expect(mock.workspaceStateChanges).toEqual([{ action: 'suspend', email: 'some.member@aegee.eu' }]);
            expect(res.body.google_workspace_message).toContain('was suspended');
            expect(workspaceMails()).toHaveLength(1);
        });

        test('leaving a body that is not your last does not suspend the account', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            const otherBody = await generator.createBody();
            await generator.createBodyMembership(body, user);
            await generator.createBodyMembership(otherBody, user);

            const res = await leaveBody(body, user);

            expect(res.statusCode).toEqual(200);
            expect(mock.workspaceStateChanges).toEqual([]);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(workspaceMails()).toHaveLength(0);
        });

        test('leaving the last body does nothing on Google if the user has no account', async () => {
            const user = await generator.createUser({ gsuite_id: null });
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);

            const res = await leaveBody(body, user);

            expect(res.statusCode).toEqual(200);
            expect(mock.workspaceStateChanges).toEqual([]);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body).not.toHaveProperty('google_workspace_warning');
            expect(workspaceMails()).toHaveLength(0);
        });

        test('should still remove the member if Google fails, and report it', async () => {
            mock.mockAll({ googleWorkspace: { suspendError: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            const membership = await generator.createBodyMembership(body, user);

            const res = await removeFromBody(body, membership);

            expect(res.statusCode).toEqual(200);
            expect(res.body).not.toHaveProperty('google_workspace_message');
            expect(res.body.google_workspace_warning).toContain('org unit');
            expect(res.body.google_workspace_warning).toContain('Google Admin console');

            const membershipFromDb = await BodyMembership.findByPk(membership.id);
            expect(membershipFromDb).toEqual(null);

            // The Workspace admins learn about it by mail too.
            expect(workspaceMails()[0].parameters.workspace_status).toContain('by hand');
        });

        test('should still let a member leave if google-workspace is unreachable', async () => {
            mock.mockAll({ googleWorkspace: { suspendNetError: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });
            const body = await generator.createBody();
            const membership = await generator.createBodyMembership(body, user);

            const res = await leaveBody(body, user);

            expect(res.statusCode).toEqual(200);
            expect(res.body.google_workspace_warning).toContain('ECONNREFUSED');

            const membershipFromDb = await BodyMembership.findByPk(membership.id);
            expect(membershipFromDb).toEqual(null);
        });

        test('deleting a body suspends the accounts of members who had no other body', async () => {
            const body = await generator.createBody();
            const otherBody = await generator.createBody();
            const onlyHere = await generator.createUser({ gsuite_id: 'only.here@aegee.eu' });
            const alsoElsewhere = await generator.createUser({ gsuite_id: 'also.elsewhere@aegee.eu' });
            await generator.createBodyMembership(body, onlyHere);
            await generator.createBodyMembership(body, alsoElsewhere);
            await generator.createBodyMembership(otherBody, alsoElsewhere);

            const res = await deleteBody(body);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.status).toEqual('deleted');
            expect(mock.workspaceStateChanges).toEqual([{ action: 'suspend', email: 'only.here@aegee.eu' }]);
            expect(res.body.google_workspace_message).toContain('only.here@aegee.eu');
            expect(res.body.google_workspace_message).not.toContain('also.elsewhere@aegee.eu');
        });

        test('deleting a body reports every account Google failed to suspend', async () => {
            mock.mockAll({ googleWorkspace: { suspendError: true } });
            const body = await generator.createBody();
            const first = await generator.createUser({ gsuite_id: 'first@aegee.eu' });
            const second = await generator.createUser({ gsuite_id: 'second@aegee.eu' });
            await generator.createBodyMembership(body, first);
            await generator.createBodyMembership(body, second);

            const res = await deleteBody(body);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.status).toEqual('deleted');
            expect(res.body.google_workspace_warning).toContain('first@aegee.eu');
            expect(res.body.google_workspace_warning).toContain('second@aegee.eu');
            expect(res.body.google_workspace_warning.split('\n')).toHaveLength(2);
        });
    });

    describe('GET /members/:user_id/workspace-account (Google login state)', () => {
        const getAccount = async (user) => {
            const viewer = await generator.createUser();
            const token = await generator.createAccessToken(viewer);

            return request({
                uri: '/members/' + user.id + '/workspace-account',
                method: 'GET',
                headers: { 'X-Auth-Token': token.value }
            });
        };

        test('should return whether the account is suspended at Google', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await getAccount(user);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual({ primaryEmail: 'some.member@aegee.eu', suspended: true });
        });

        test('should return an active account as not suspended', async () => {
            mock.mockAll({ googleWorkspace: { getSuspended: false } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await getAccount(user);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.suspended).toEqual(false);
        });

        test('should return 404 if the member has no account', async () => {
            const user = await generator.createUser({ gsuite_id: null });

            const res = await getAccount(user);

            expect(res.statusCode).toEqual(404);
        });

        test('should pass on a 404 from Google', async () => {
            mock.mockAll({ googleWorkspace: { getNotFound: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await getAccount(user);

            expect(res.statusCode).toEqual(404);
            expect(res.body.message).toContain('not found');
        });

        test('should return 502 if google-workspace is unreachable', async () => {
            mock.mockAll({ googleWorkspace: { getNetError: true } });
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await getAccount(user);

            expect(res.statusCode).toEqual(502);
            expect(res.body.message).toContain('ECONNREFUSED');
        });
    });

    describe('PUT /members/:user_id/workspace-account/activate (manual approval)', () => {
        const activate = async (user, { withPermission = true } = {}) => {
            const admin = await generator.createUser();
            const token = await generator.createAccessToken(admin);

            if (withPermission) {
                const permission = await generator.createPermission({ scope: 'global', action: 'update_active', object: 'member' });
                const circle = await generator.createCircle();
                await generator.createCirclePermission(circle, permission);
                await generator.createCircleMembership(circle, admin);
            }

            return request({
                uri: '/members/' + user.id + '/workspace-account/activate',
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value }
            });
        };

        const memberWithAccount = async (userOptions = {}) => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu', ...userOptions });
            const body = await generator.createBody();
            await generator.createBodyMembership(body, user);
            return user;
        };

        test('should activate the account', async () => {
            const user = await memberWithAccount();

            const res = await activate(user);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual({ primaryEmail: 'some.member@aegee.eu', suspended: false });
            expect(mock.workspaceStateChanges).toEqual([{ action: 'activate', email: 'some.member@aegee.eu' }]);
        });

        test('should return 403 without the permission', async () => {
            const user = await memberWithAccount();

            const res = await activate(user, { withPermission: false });

            expect(res.statusCode).toEqual(403);
            expect(mock.workspaceStateChanges).toEqual([]);
        });

        test('should return 404 if the member has no account', async () => {
            const user = await memberWithAccount({ gsuite_id: null });

            const res = await activate(user);

            expect(res.statusCode).toEqual(404);
            expect(mock.workspaceStateChanges).toEqual([]);
        });

        test('should return 422 if the member is suspended in MyAEGEE', async () => {
            const user = await memberWithAccount({ active: false });

            const res = await activate(user);

            expect(res.statusCode).toEqual(422);
            expect(mock.workspaceStateChanges).toEqual([]);
        });

        test('should return 422 if the member is in no body', async () => {
            const user = await generator.createUser({ gsuite_id: 'some.member@aegee.eu' });

            const res = await activate(user);

            expect(res.statusCode).toEqual(422);
            expect(mock.workspaceStateChanges).toEqual([]);
        });

        test('should pass on a Google refusal', async () => {
            mock.mockAll({ googleWorkspace: { suspendError: true } });
            const user = await memberWithAccount();

            const res = await activate(user);

            expect(res.statusCode).toEqual(403);
            expect(res.body.message).toContain('org unit');
        });
    });
});
