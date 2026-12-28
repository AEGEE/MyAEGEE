const { startServer, stopServer } = require('../../lib/server');
const { request: sendRequest } = require('../scripts/helpers');
const joinRequests = require('../../middlewares/join-requests');
const generator = require('../scripts/generator');
const mock = require('../scripts/mock');
const constants = require('../../lib/constants');
const { JoinRequest } = require('../../models');

// The mail to the board is sent after the answer. The tests look at the mail, so they wait for it.
const request = async (options) => {
    const res = await sendRequest(options);
    await joinRequests.waitForBoardMails();
    return res;
};

describe('Changing your own join request', () => {
    let mails;
    let applicant;
    let token;
    let body;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mails = mock.captureMails();

        applicant = await generator.createUser({ first_name: 'Some', last_name: 'Applicant' });
        token = await generator.createAccessToken(applicant);
        body = await generator.createBody({
            name: 'AEGEE-Somewhere',
            email: 'board@somewhere.example.com',
        });
    });

    afterEach(async () => {
        await generator.clearAll();
        await mock.cleanAll();
    });

    const edit = (joinRequest, motivation, options = {}) =>
        request({
            path: `/bodies/${body.id}/join-requests/${joinRequest.id}`,
            method: 'PUT',
            headers: { 'X-Auth-Token': (options.token || token).value },
            body: typeof motivation === 'undefined' ? {} : { motivation },
        });

    const withdraw = (joinRequest, options = {}) =>
        request({
            path: `/bodies/${body.id}/join-requests/${joinRequest.id}/withdraw`,
            method: 'PUT',
            headers: { 'X-Auth-Token': (options.token || token).value },
        });

    const apply = (motivation) =>
        request({
            path: `/bodies/${body.id}/join-requests`,
            method: 'POST',
            headers: { 'X-Auth-Token': token.value },
            body: { motivation },
        });

    const UPDATED_MAIL = (to) => ({
        to,
        subject: constants.MAIL_SUBJECTS.JOIN_REQUEST_UPDATED,
        template: 'join_request_updated.html',
        parameters: {
            member_firstname: 'Some',
            member_lastname: 'Applicant',
            body_name: 'AEGEE-Somewhere',
            body_id: body.id,
        },
    });

    describe('the motivation', () => {
        test('is changed and the board is told, without the motivation', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });

            const res = await edit(joinRequest, '  New motivation  ');

            expect(res.statusCode).toEqual(200);
            expect(res.body.success).toEqual(true);
            expect(res.body.data).toEqual(
                expect.objectContaining({
                    id: joinRequest.id,
                    motivation: 'New motivation',
                    status: 'pending',
                }),
            );
            expect((await JoinRequest.findByPk(joinRequest.id)).motivation).toEqual(
                'New motivation',
            );
            expect(mails).toEqual([UPDATED_MAIL(['board@somewhere.example.com'])]);
        });

        test('also goes to the members who process the join requests of the body', async () => {
            const permission = await generator.createPermission({
                scope: 'local',
                action: 'process',
                object: 'join_request',
            });
            const circle = await generator.createCircle({ body_id: body.id });
            const president = await generator.createUser({ email: 'president@example.com' });
            await generator.createBodyMembership(body, president);
            await generator.createCircleMembership(circle, president);
            await generator.createCirclePermission(circle, permission);

            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });

            const res = await edit(joinRequest, 'New');

            expect(res.statusCode).toEqual(200);
            expect(mails.map((mail) => ({ ...mail, to: [...mail.to].sort() }))).toEqual([
                UPDATED_MAIL(['board@somewhere.example.com', 'president@example.com']),
            ]);
        });

        test('is cleared when none is sent', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });

            const res = await edit(joinRequest);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.motivation).toEqual(null);
            expect(mails.length).toEqual(1);
        });

        test('does not mail the board when it did not change', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Same',
            });

            const res = await edit(joinRequest, 'Same ');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.motivation).toEqual('Same');
            expect(mails).toEqual([]);
        });

        test('is stored as a text when it is a number', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });

            const res = await request({
                path: `/bodies/${body.id}/join-requests/${joinRequest.id}`,
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { motivation: 5 },
                skipRequestCheck: 'a client should send a text',
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.motivation).toEqual('5');
        });

        test('answers 422 for a motivation that is not a text', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });

            const res = await request({
                path: `/bodies/${body.id}/join-requests/${joinRequest.id}`,
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { motivation: ['New'] },
                skipRequestCheck: 'a client should send a text',
            });

            expect(res.statusCode).toEqual(422);
            expect(Object.keys(res.body.errors)).toEqual(['motivation']);
            expect((await JoinRequest.findByPk(joinRequest.id)).motivation).toEqual('Old');
            expect(mails).toEqual([]);
        });

        test('cannot be changed by somebody else, not even a superadmin', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });
            const admin = await generator.createUser({ superadmin: true });
            const adminToken = await generator.createAccessToken(admin);

            const res = await edit(joinRequest, 'New', { token: adminToken });

            expect(res.statusCode).toEqual(403);
            expect(res.body).toEqual({
                success: false,
                message: 'You can only change your own join request.',
            });
            expect((await JoinRequest.findByPk(joinRequest.id)).motivation).toEqual('Old');
            expect(mails).toEqual([]);
        });

        test.each(['approved', 'withdrawn'])(
            'cannot be changed when the request is %s',
            async (status) => {
                const joinRequest = await generator.createJoinRequest(body, applicant, {
                    motivation: 'Old',
                    status,
                });

                const res = await edit(joinRequest, 'New');

                expect(res.statusCode).toEqual(400);
                expect(res.body).toEqual({
                    success: false,
                    message: 'Only a pending join request can be changed.',
                });
                expect((await JoinRequest.findByPk(joinRequest.id)).motivation).toEqual('Old');
                expect(mails).toEqual([]);
            },
        );

        test('is not found under another body', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Old',
            });
            const otherBody = await generator.createBody();

            const res = await request({
                path: `/bodies/${otherBody.id}/join-requests/${joinRequest.id}`,
                method: 'PUT',
                headers: { 'X-Auth-Token': token.value },
                body: { motivation: 'New' },
            });

            expect(res.statusCode).toEqual(404);
            expect((await JoinRequest.findByPk(joinRequest.id)).motivation).toEqual('Old');
        });
    });

    describe('withdrawing', () => {
        test('keeps the request as withdrawn and does not mail the board', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                motivation: 'Motivation',
            });

            const res = await withdraw(joinRequest);

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual(
                expect.objectContaining({
                    id: joinRequest.id,
                    status: 'withdrawn',
                    motivation: 'Motivation',
                }),
            );
            expect((await JoinRequest.findByPk(joinRequest.id)).status).toEqual('withdrawn');
            expect(mails).toEqual([]);
        });

        test('cannot be done by somebody else', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant);
            const other = await generator.createUser();
            const otherToken = await generator.createAccessToken(other);

            const res = await withdraw(joinRequest, { token: otherToken });

            expect(res.statusCode).toEqual(403);
            expect(res.body).toEqual({
                success: false,
                message: 'You can only change your own join request.',
            });
            expect((await JoinRequest.findByPk(joinRequest.id)).status).toEqual('pending');
        });

        test.each(['approved', 'withdrawn'])(
            'cannot be done when the request is %s',
            async (status) => {
                const joinRequest = await generator.createJoinRequest(body, applicant, { status });

                const res = await withdraw(joinRequest);

                expect(res.statusCode).toEqual(400);
                expect(res.body).toEqual({
                    success: false,
                    message: 'Only a pending join request can be changed.',
                });
                expect((await JoinRequest.findByPk(joinRequest.id)).status).toEqual(status);
            },
        );

        test('lets the member ask again, with a new request and date that the board is told about', async () => {
            const old = await generator.createJoinRequest(body, applicant, { motivation: 'Old' });
            await withdraw(old);
            mails.length = 0;

            const res = await apply('Again');

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toEqual(
                expect.objectContaining({ status: 'pending', motivation: 'Again' }),
            );

            const stored = await JoinRequest.findAll({
                where: { body_id: body.id, user_id: applicant.id },
            });
            expect(stored.map((row) => [row.status, row.motivation])).toEqual([
                ['pending', 'Again'],
            ]);
            // A new row, so it has the date of the new request.
            expect(stored[0].id).not.toEqual(old.id);
            expect(stored[0].created_at.getTime()).toBeGreaterThan(old.created_at.getTime());
            expect(mails.map((mail) => mail.template)).toEqual(['member_joined.html']);
        });

        test('does not let the member ask again while the request is pending', async () => {
            await generator.createJoinRequest(body, applicant, { motivation: 'Old' });

            const res = await apply('Again');

            expect(res.statusCode).toEqual(422);
            expect(await JoinRequest.count({ where: { body_id: body.id } })).toEqual(1);
        });
    });

    describe('what the board sees', () => {
        let boardToken;

        beforeEach(async () => {
            const admin = await generator.createUser({ superadmin: true });
            boardToken = await generator.createAccessToken(admin);
            await generator.createPermission({
                scope: 'global',
                action: 'view',
                object: 'join_request',
            });
            await generator.createPermission({
                scope: 'global',
                action: 'process',
                object: 'join_request',
            });
        });

        test('a withdrawn request is listed with its status', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant);
            await withdraw(joinRequest);

            const res = await request({
                path: `/bodies/${body.id}/join-requests?status=withdrawn`,
                method: 'GET',
                headers: { 'X-Auth-Token': boardToken.value },
            });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.map((row) => [row.id, row.status])).toEqual([
                [joinRequest.id, 'withdrawn'],
            ]);
        });

        test('a withdrawn request cannot be approved', async () => {
            const joinRequest = await generator.createJoinRequest(body, applicant, {
                status: 'withdrawn',
            });

            const res = await request({
                path: `/bodies/${body.id}/join-requests/${joinRequest.id}/status`,
                method: 'PUT',
                headers: { 'X-Auth-Token': boardToken.value },
                body: { status: 'approved' },
            });

            expect(res.statusCode).toEqual(400);
            expect(res.body).toEqual({
                success: false,
                message: 'The join request was withdrawn.',
            });
            expect((await JoinRequest.findByPk(joinRequest.id)).status).toEqual('withdrawn');
        });
    });
});
