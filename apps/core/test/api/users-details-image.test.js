const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const config = require('../../config');
const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const generator = require('../scripts/generator');

const createViewer = async ({
    circleBody = null,
    memberOf = [],
    permissions = [],
    image = null,
} = {}) => {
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

const get = (url, token) =>
    request({ path: url, method: 'GET', headers: { 'X-Auth-Token': token } });

describe('User details picture', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    afterEach(async () => {
        await generator.clearAll();
        await fs.rm(config.media_dir, { recursive: true, force: true });
    });

    test('should be shown to a member of the same body', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({
            circleBody: body,
            memberOf: [body],
            permissions: [['local', 'view', 'member']],
        });
        const other = await generator.createUser({ image: 'other.jpg' });
        await generator.createBodyMembership(body, other);

        const res = await get('/members/' + other.id, token);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.image).toEqual('other.jpg');
    });

    test('should be shown to the board of a body the member asked to join', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({
            circleBody: body,
            memberOf: [body],
            permissions: [['join_request', 'view', 'member']],
        });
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
        const { token } = await createViewer({
            memberOf: [body],
            permissions: [['global', 'view_members', 'body']],
        });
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
            body: { about_me: 'Likes trains' },
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.about_me).toEqual('Likes trains');
        expect(res.body.data.image).toBeNull();
    });

    test('only serves a private, revalidated WebP while the viewer shares a body', async () => {
        const body = await generator.createBody({ type: 'commission' });
        const { token } = await createViewer({
            memberOf: [body],
            permissions: [['global', 'view_members', 'body']],
        });
        const { viewer: member, token: ownerToken } = await createViewer();
        const membership = await generator.createBodyMembership(body, member);
        const original = await sharp({
            create: { width: 1200, height: 600, channels: 3, background: 'blue' },
        })
            .jpeg()
            .withMetadata({ orientation: 6 })
            .toBuffer();
        const uploaded = await request({
            path: '/members/me/upload',
            method: 'POST',
            headers: { 'X-Auth-Token': ownerToken },
            files: { head_image: { buffer: original, filename: 'private.jpg' } },
        });
        expect(uploaded.statusCode).toEqual(200);
        const file = path.join(config.media_dir, 'headimages', uploaded.body.data);
        expect(await fs.readFile(file)).toEqual(original);

        const url = '/members/' + member.id + '/image';
        const picture = await request({
            path: url,
            headers: { 'X-Auth-Token': token },
            responseType: 'buffer',
        });
        expect(picture.statusCode).toEqual(200);
        expect(picture.headers['cache-control']).toEqual('private, no-cache');
        expect(picture.body).toEqual(await fs.readFile(file + '.webp'));
        const metadata = await sharp(picture.body).metadata();
        expect(metadata).toMatchObject({ format: 'webp', width: 256, height: 512 });
        expect(metadata.exif).toBeUndefined();

        const headers = {
            'X-Auth-Token': token,
            'If-None-Match': picture.headers.etag,
            'Cache-Control': 'max-age=0',
        };
        expect((await request({ path: url, headers })).statusCode).toEqual(304);
        await membership.destroy();
        expect((await request({ path: url, headers })).statusCode).toEqual(403);
        expect((await get('/members/' + member.id, token)).body.data.image).toBeNull();
        expect((await request({ path: url })).statusCode).toEqual(401);
    });

    test('converts an existing file on first access and rechecks withdrawn join requests', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({
            circleBody: body,
            permissions: [['join_request', 'view', 'member']],
        });
        const applicant = await generator.createUser({ image: 'legacy.png' });
        const join = await generator.createJoinRequest(body, applicant);
        const folder = path.join(config.media_dir, 'headimages');
        await fs.mkdir(folder, { recursive: true });
        const file = path.join(folder, applicant.image);
        await fs.copyFile('./test/assets/valid_image.png', file);
        const url = '/members/' + applicant.id + '/image';
        const res = await request({
            path: url,
            headers: { 'X-Auth-Token': token },
            responseType: 'buffer',
        });
        expect(res.statusCode).toEqual(200);
        expect(res.body).toEqual(await fs.readFile(file + '.webp'));
        expect(await fs.readFile(file)).toEqual(await fs.readFile('./test/assets/valid_image.png'));
        await join.update({ status: 'withdrawn' });
        expect((await get(url, token)).statusCode).toEqual(403);
    });

    test('requires profile access even for a shared body and handles missing pictures', async () => {
        const body = await generator.createBody();
        const { token } = await createViewer({ memberOf: [body] });
        const { viewer: member, token: ownerToken } = await createViewer({
            memberOf: [body],
            image: 'missing.png',
        });
        expect((await get('/members/' + member.id + '/image', token)).statusCode).toEqual(403);
        expect((await get('/members/me/image', token)).statusCode).toEqual(404);
        expect((await get('/members/me/image', ownerToken)).statusCode).toEqual(404);
    });

    test('rejects a truncated PNG without keeping the invalid upload', async () => {
        const { token } = await createViewer();
        const buffer = (await fs.readFile('./test/assets/valid_image.png')).subarray(0, 60);
        const res = await request({
            path: '/members/me/upload',
            method: 'POST',
            headers: { 'X-Auth-Token': token },
            files: { head_image: { buffer, filename: 'truncated.png' } },
        });
        expect(res.statusCode).toEqual(422);
        expect(await fs.readdir(path.join(config.media_dir, 'headimages'))).toEqual([]);
    });
});
