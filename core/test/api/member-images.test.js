const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');

const createViewer = async ({ circleBody = null, memberOf = [], permissions = [], image = null } = {}) => {
    const viewer = await generator.createUser({ image });
    const circle = await generator.createCircle(circleBody ? { body_id: circleBody.id } : {});
    await generator.createCircleMembership(circle, viewer);
    for (const [scope, action, object] of permissions) {
        const permission = await generator.createPermission({ scope, action, object });
        await generator.createCirclePermission(circle, permission);
    }
    for (const body of memberOf) {
        await generator.createBodyMembership(body, viewer);
    }
    const token = await generator.createAccessToken(viewer);
    return { viewer, circle, token: token.value };
};

const get = (path, token, query) => request({ path, method: 'GET', query, headers: { 'X-Auth-Token': token } });

describe('Member pictures', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        await generator.clearAll();
    });

    describe('in the members list of a body', () => {
        test('should be shown to a member of the body', async () => {
            const body = await generator.createBody();
            const { token, viewer } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['local', 'view_members', 'body']] });
            const other = await generator.createUser({ image: 'other.jpg' });
            await generator.createBodyMembership(body, other);

            const res = await get('/bodies/' + body.id + '/members', token);

            expect(res.statusCode).toEqual(200);
            const images = Object.fromEntries(res.body.data.map((membership) => [membership.user.id, membership.user.image]));
            expect(images).toEqual({ [viewer.id]: null, [other.id]: 'other.jpg' });
        });

        test('should be hidden from someone who may see the members but is not in the body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, permissions: [['local', 'view_members', 'body']] });
            const other = await generator.createUser({ image: 'other.jpg' });
            await generator.createBodyMembership(body, other);

            const res = await get('/bodies/' + body.id + '/members', token);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.map((membership) => membership.user.image)).toEqual([null]);
        });

        test('should be shown to a holder of global:view:member outside the body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ permissions: [['global', 'view_members', 'body'], ['global', 'view', 'member']] });
            const other = await generator.createUser({ image: 'other.jpg' });
            await generator.createBodyMembership(body, other);

            const res = await get('/bodies/' + body.id + '/members', token);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.map((membership) => membership.user.image)).toEqual(['other.jpg']);
        });

        test('should be hidden in the list of holders of a permission for someone outside the body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ permissions: [['global', 'view_members', 'body']] });
            const boardCircle = await generator.createCircle({ body_id: body.id });
            const permission = await generator.createPermission({ scope: 'local', action: 'process', object: 'join_request' });
            await generator.createCirclePermission(boardCircle, permission);
            const other = await generator.createUser({ image: 'other.jpg' });
            await generator.createBodyMembership(body, other);
            await generator.createCircleMembership(boardCircle, other);

            const res = await get('/bodies/' + body.id + '/members', token, { holds_permission: { action: 'process', object: 'join_request' } });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.map((membership) => membership.user.image)).toEqual([null]);
        });

        test('should be hidden in one membership and in the answer to editing it for someone outside the body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, permissions: [['local', 'view_members', 'body'], ['local', 'update_member', 'body']] });
            const other = await generator.createUser({ image: 'other.jpg' });
            const membership = await generator.createBodyMembership(body, other);

            const details = await get('/bodies/' + body.id + '/members/' + membership.id, token);
            const edited = await request({
                path: '/bodies/' + body.id + '/members/' + membership.id,
                method: 'PUT',
                headers: { 'X-Auth-Token': token },
                body: { comment: 'Treasurer' }
            });

            expect(details.statusCode).toEqual(200);
            expect(details.body.data.user.image).toBeNull();
            expect(edited.statusCode).toEqual(200);
            expect(edited.body.data.user.image).toBeNull();
        });
    });

    describe('in the profile of a member', () => {
        test('should be shown to a member of the same body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['local', 'view', 'member']] });
            const other = await generator.createUser({ image: 'other.jpg' });
            await generator.createBodyMembership(body, other);

            const res = await get('/members/' + other.id, token);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.image).toEqual('other.jpg');
        });

        test('should be hidden from a board that sees the member through a join request', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['join_request', 'view', 'member']] });
            const applicant = await generator.createUser({ image: 'applicant.jpg' });
            await generator.createJoinRequest(body, applicant);

            const res = await get('/members/' + applicant.id, token);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.username).toEqual(applicant.username);
            expect(res.body.data.image).toBeNull();
        });

        test('should be in the short answer only for someone who shares a body with the member', async () => {
            const body = await generator.createBody();
            const otherBody = await generator.createBody();
            const { token } = await createViewer({ memberOf: [body], permissions: [['global', 'view_members', 'body']] });
            const sameBody = await generator.createUser({ image: 'same.jpg' });
            await generator.createBodyMembership(body, sameBody);
            const elsewhere = await generator.createUser({ image: 'elsewhere.jpg' });
            await generator.createBodyMembership(otherBody, elsewhere);

            const shared = await get('/members/' + sameBody.id, token);
            const notShared = await get('/members/' + elsewhere.id, token);

            expect(shared.statusCode).toEqual(200);
            expect(shared.body.data.image).toEqual('same.jpg');
            expect(notShared.statusCode).toEqual(200);
            expect(notShared.body.data.image).toBeNull();
        });

        test('should always be shown to the member themselves', async () => {
            const { token, viewer } = await createViewer({ image: 'mine.jpg' });

            const res = await get('/members/me', token);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.id).toEqual(viewer.id);
            expect(res.body.data.image).toEqual('mine.jpg');
        });
    });

    describe('in other lists of members', () => {
        test('should show in a circle only the own picture and those of members of the same body', async () => {
            const body = await generator.createBody();
            const { token, circle, viewer } = await createViewer({ memberOf: [body], permissions: [['global', 'view_members', 'circle']], image: 'mine.jpg' });
            const sameBody = await generator.createUser({ image: 'same.jpg' });
            await generator.createBodyMembership(body, sameBody);
            await generator.createCircleMembership(circle, sameBody);
            const elsewhere = await generator.createUser({ image: 'elsewhere.jpg' });
            await generator.createCircleMembership(circle, elsewhere);

            const res = await get('/circles/' + circle.id + '/members', token);

            expect(res.statusCode).toEqual(200);
            const images = Object.fromEntries(res.body.data.map((membership) => [membership.user.id, membership.user.image]));
            expect(images).toEqual({ [viewer.id]: 'mine.jpg', [sameBody.id]: 'same.jpg', [elsewhere.id]: null });
        });

        test('should show in the join requests only the pictures of applicants who share another body', async () => {
            const body = await generator.createBody();
            const otherBody = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, memberOf: [body, otherBody], permissions: [['local', 'view', 'join_request']] });
            const sharing = await generator.createUser({ image: 'sharing.jpg' });
            await generator.createBodyMembership(otherBody, sharing);
            await generator.createJoinRequest(body, sharing);
            const stranger = await generator.createUser({ image: 'stranger.jpg' });
            await generator.createJoinRequest(body, stranger);

            const res = await get('/bodies/' + body.id + '/join-requests', token);

            expect(res.statusCode).toEqual(200);
            const images = Object.fromEntries(res.body.data.map((joinRequest) => [joinRequest.user.id, joinRequest.user.image]));
            expect(images).toEqual({ [sharing.id]: 'sharing.jpg', [stranger.id]: null });
        });

        test('should show in the members of a campaign only the pictures of those in the body', async () => {
            const body = await generator.createBody();
            const { token } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['local', 'view', 'member']] });
            const campaign = await generator.createCampaign({ autojoin_body_id: body.id });
            const joined = await generator.createUser({ campaign_id: campaign.id, image: 'joined.jpg' });
            await generator.createBodyMembership(body, joined);
            const notJoined = await generator.createUser({ campaign_id: campaign.id, image: 'not-joined.jpg' });

            const res = await get('/bodies/' + body.id + '/campaigns/' + campaign.id + '/members', token);

            expect(res.statusCode).toEqual(200);
            const images = Object.fromEntries(res.body.data.map((user) => [user.id, user.image]));
            expect(images).toEqual({ [joined.id]: 'joined.jpg', [notJoined.id]: null });
        });
    });
});
