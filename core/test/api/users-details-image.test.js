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
    return { viewer, token: token.value };
};

const get = (path, token) => request({ path, method: 'GET', headers: { 'X-Auth-Token': token } });

describe('User details picture', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        await generator.clearAll();
    });

    test('should be shown to a member of the same body', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['local', 'view', 'member']] });
        const other = await generator.createUser({ image: 'other.jpg' });
        await generator.createBodyMembership(body, other);

        const res = await get('/members/' + other.id, token);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.image).toEqual('other.jpg');
    });

    test('should be shown to the board of a body the member asked to join', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({ circleBody: body, memberOf: [body], permissions: [['join_request', 'view', 'member']] });
        const applicant = await generator.createUser({ image: 'applicant.jpg' });
        await generator.createJoinRequest(body, applicant);

        const res = await get('/members/' + applicant.id, token);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.username).toEqual(applicant.username);
        expect(res.body.data.image).toEqual('applicant.jpg');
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

    test('should be shown to a holder of global:view:member outside the bodies of the member', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({ permissions: [['global', 'view', 'member']] });
        const other = await generator.createUser({ image: 'other.jpg' });
        await generator.createBodyMembership(body, other);

        const res = await get('/members/' + other.id, token);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.image).toEqual('other.jpg');
    });

    test('should be hidden in the answer to editing a member outside the bodies of the editor', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({ permissions: [['global', 'update', 'member']] });
        const other = await generator.createUser({ image: 'other.jpg' });
        await generator.createBodyMembership(body, other);

        const res = await request({
            path: '/members/' + other.id,
            method: 'PUT',
            headers: { 'X-Auth-Token': token },
            body: { about_me: 'Likes trains' }
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.about_me).toEqual('Likes trains');
        expect(res.body.data.image).toBeNull();
    });
});
