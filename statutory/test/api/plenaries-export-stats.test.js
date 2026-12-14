const xlsx = require('node-xlsx');
const moment = require('moment');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const regularUser = require('../assets/core-valid.json').data;

// Only the delegates and envoys whose application is accepted and not cancelled take part.
const createApplication = (fields, event) => generator.createApplication({ status: 'accepted', ...fields }, event);

describe('Plenaries exports', () => {
    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mock.mockAll();
    });

    afterEach(async () => {
        mock.cleanAll();
        await generator.clearAll();
    });

    test('should return 403 if no permissions', async () => {
        mock.mockAll({ mainPermissions: { noPermissions: true } });

        const event = await generator.createEvent({ type: 'agora', applications: [] });

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(403);
        expect(res.body.success).toEqual(false);
        expect(res.body).toHaveProperty('message');
        expect(res.body).not.toHaveProperty('data');
    });

    test('should return right amount of sheets and sort plenaries', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        await generator.createPlenary({
            name: 'Test plenary 1',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(2, 'week').toDate(),
        }, event);
        await generator.createPlenary({
            name: 'Test plenary 3',
            starts: moment().add(5, 'week').toDate(),
            ends: moment().add(6, 'week').toDate(),
        }, event);
        await generator.createPlenary({
            name: 'Test plenary 2',
            starts: moment().add(3, 'week').toDate(),
            ends: moment().add(4, 'week').toDate(),
        }, event);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(5); // 1 general + + 1 bodies + 3 plenaries

        expect(data[0].name).toEqual('Stats (general)');
        expect(data[2].name).toEqual('1 - Test plenary 1');
        expect(data[3].name).toEqual('2 - Test plenary 2');
        expect(data[4].name).toEqual('3 - Test plenary 3');
    });

    test('should return right plenary details', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(3); // 1 general + + 1 bodies + 1 plenary

        const plenaryDetailsSheet = data[2];
        expect(plenaryDetailsSheet.name).toEqual('1 - Test plenary');

        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData[0][1]).toEqual(plenary.name); // B1
        expect(plenarySheetData[1][1]).toEqual(moment(plenary.starts).format('YYYY-MM-DD HH:mm:ss')); // B2
        expect(plenarySheetData[2][1]).toEqual(moment(plenary.ends).format('YYYY-MM-DD HH:mm:ss')); // B3
        expect(plenarySheetData[3][1]).toEqual(3600.0.toFixed(2)); // B4
    });

    test('should return right attendances details for plenary', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await createApplication({ participant_type: 'delegate', status: 'accepted', participant_order: 1 }, event);

        // second attendance in list, all the time should be tracked
        const secondAttendance = await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).add(1, 'minute').toDate(),
            ends: moment(plenary.starts).add(3, 'minute').toDate(),
        }, plenary);

        // first attendance in list, only 1 minute should be tracked
        const firstAttendance = await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(plenary.starts).add(1, 'minute').toDate(),
        }, plenary);

        // third attendance in list, only 1 minute should be tracked
        const thirdAttendance = await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.ends).subtract(1, 'minute').toDate(),
            ends: moment(plenary.ends).add(1, 'minute').toDate(),
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(3); // 1 general + 1 bodies + 1 plenary

        const plenaryDetailsSheet = data[2];
        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData.length).toEqual(9); // 4 plenary details, empty line, headers, 3 attendances

        expect(plenarySheetData[6][3]).toEqual(moment(firstAttendance.starts).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[6][4]).toEqual(moment(firstAttendance.ends).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[6][5]).toEqual(60.0.toFixed(2)); // only 60 seconds tracked
        expect(plenarySheetData[6][6]).toEqual(((60 / 3600) * 100).toFixed(2) + '%');

        expect(plenarySheetData[7][3]).toEqual(moment(secondAttendance.starts).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[7][4]).toEqual(moment(secondAttendance.ends).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[7][5]).toEqual(120.0.toFixed(2)); // all 2 minutes tracked
        expect(plenarySheetData[7][6]).toEqual(((120 / 3600) * 100).toFixed(2) + '%');

        expect(plenarySheetData[8][3]).toEqual(moment(thirdAttendance.starts).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[8][4]).toEqual(moment(thirdAttendance.ends).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[8][5]).toEqual(60.0.toFixed(2)); // 60 seconds tracked
        expect(plenarySheetData[8][6]).toEqual(((60 / 3600) * 100).toFixed(2) + '%');
    });

    test('should return 0 for attendance length if it\'s not finished', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await createApplication({ participant_type: 'delegate', status: 'accepted', participant_order: 1 }, event);

        // second attendance in list, all the time should be tracked
        const attendance = await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).add(1, 'minute').toDate(),
            ends: null
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(3); // 1 general + + 1 bodies + 1 plenary

        const plenaryDetailsSheet = data[2];
        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData.length).toEqual(7); // 4 plenary details, empty line, headers, 1 attendance

        expect(plenarySheetData[6][3]).toEqual(moment(attendance.starts).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[6][4]).toBeUndefined();
        expect(plenarySheetData[6][5]).toEqual('0.00'); // only 60 seconds tracked
        expect(plenarySheetData[6][6]).toEqual('0.00%');
    });

    test('should return 0 for attendance length if it\'s not overlapping plenary', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await createApplication({ participant_type: 'delegate', status: 'accepted', participant_order: 1 }, event);

        // second attendance in list, all the time should be tracked
        const attendance = await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).subtract(2, 'minute').toDate(),
            ends: moment(plenary.starts).subtract(1, 'minute').toDate(),
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(3); // 1 general + + 1 bodies + 1 plenary

        const plenaryDetailsSheet = data[2];
        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData.length).toEqual(7); // 4 plenary details, empty line, headers, 1 attendance

        expect(plenarySheetData[6][3]).toEqual(moment(attendance.starts).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[6][4]).toEqual(moment(attendance.ends).format('YYYY-MM-DD HH:mm:ss'));
        expect(plenarySheetData[6][5]).toEqual('0.00'); // only 60 seconds tracked
        expect(plenarySheetData[6][6]).toEqual('0.00%');
    });

    test('should calculate the total time for single plenary correctly', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await createApplication({ participant_type: 'delegate', status: 'accepted', participant_order: 1 }, event);

        // not tracked
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).subtract(2, 'minute').toDate(),
            ends: moment(plenary.starts).subtract(1, 'minute').toDate(),
        }, plenary);

        // tracked 1 minute
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(plenary.starts).add(1, 'minute').toDate(),
        }, plenary);

        // tracked 3 minute
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).add(1, 'minute').toDate(),
            ends: moment(plenary.starts).add(4, 'minute').toDate(),
        }, plenary);

        // tracked 1 minute
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.ends).subtract(1, 'minute').toDate(),
            ends: moment(plenary.ends).add(1, 'minute').toDate(),
        }, plenary);

        // not tracked
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.ends).add(1, 'minute').toDate(),
            ends: moment(plenary.ends).add(2, 'minute').toDate(),
        }, plenary);

        // total: 1 + 3 + 1 = 5 minutes

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(3); // 1 general + + 1 bodies + 1 plenary

        const plenaryDetailsSheet = data[0];
        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData.length).toEqual(2); // headers + 1 application

        const firstApplicationSheet = plenarySheetData[1];
        expect(firstApplicationSheet.length).toEqual(6); // application ID, first/last name, body name, plenary seconds, total, avg

        expect(firstApplicationSheet[0]).toEqual(application.id);
        expect(firstApplicationSheet[1]).toEqual(application.first_name + ' ' + application.last_name);
        expect(firstApplicationSheet[2]).toEqual(application.body_name);
        expect(firstApplicationSheet[3]).toEqual(300.0.toFixed(2)); // 5 minutes
        expect(firstApplicationSheet[4]).toEqual(((300 / 3600) * 100).toFixed(2) + '%'); // same in percents
        expect(firstApplicationSheet[5]).toEqual(((300 / 3600) * 100).toFixed(2) + '%'); // the avg for single plenary should be the same
    });

    test('should calculate the average time for all plenaries correctly', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const firstPlenary = await generator.createPlenary({
            name: 'First',
            starts: moment().add(1, 'week').toDate(),
            ends: moment().add(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        const secondPlenary = await generator.createPlenary({
            name: 'Second',
            starts: moment().add(2, 'week').toDate(),
            ends: moment().add(2, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        await generator.createPlenary({
            name: 'Third',
            starts: moment().add(2, 'week').toDate(),
            ends: moment().add(2, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await createApplication({ participant_type: 'delegate', status: 'accepted', participant_order: 1 }, event);

        // first plenary is fully attended
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(firstPlenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(firstPlenary.ends).add(1, 'minute').toDate(),
        }, firstPlenary);

        // second as well
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(secondPlenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(secondPlenary.ends).add(1, 'minute').toDate(),
        }, secondPlenary);

        // third is not attended at all.
        // total: 66.67%

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(5); // 1 general + + 1 bodies + 3 plenaries

        const plenaryDetailsSheet = data[0];
        const plenarySheetData = plenaryDetailsSheet.data;
        expect(plenarySheetData.length).toEqual(2); // headers + 1 application

        const firstApplicationSheet = plenarySheetData[1];
        expect(firstApplicationSheet.length).toEqual(10); // application ID, first/last name, body name, 3 plenary seconds, 3 plenary total, avg

        expect(firstApplicationSheet[0]).toEqual(application.id);
        expect(firstApplicationSheet[1]).toEqual(application.first_name + ' ' + application.last_name);
        expect(firstApplicationSheet[2]).toEqual(application.body_name);
        expect(firstApplicationSheet[3]).toEqual(3600.0.toFixed(2)); // first plenary in seconds
        expect(firstApplicationSheet[4]).toEqual(3600.0.toFixed(2)); // second plenary in seconds
        expect(firstApplicationSheet[5]).toEqual(0.0.toFixed(2)); // third plenary in seconds
        expect(firstApplicationSheet[6]).toEqual('100.00%'); // first plenary in percents
        expect(firstApplicationSheet[7]).toEqual('100.00%');// second plenary in percents
        expect(firstApplicationSheet[8]).toEqual('0.00%'); // third plenary in percents
        expect(firstApplicationSheet[9]).toEqual('66.67%'); // average
    });

    test('should calculate the average time for bodies', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const firstPlenary = await generator.createPlenary({
            name: 'First',
            starts: moment().subtract(2, 'week').toDate(),
            ends: moment().subtract(2, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        const secondPlenary = await generator.createPlenary({
            name: 'Second',
            starts: moment().subtract(1, 'week').toDate(),
            ends: moment().subtract(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        const thirdPlenary = await generator.createPlenary({
            name: 'Third',
            starts: moment().subtract(1, 'week').toDate(),
            ends: moment().subtract(1, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        // 3 applications from body, one attended everything, 2nd and 3rd - nothing
        const application = await createApplication({
            participant_type: 'delegate',
            status: 'accepted',
            participant_order: 1,
            user_id: regularUser.id,
            body_id: regularUser.bodies[0].id
        }, event);

        await createApplication({
            participant_type: 'delegate',
            status: 'accepted',
            participant_order: 2,
            user_id: 1337,
            body_id: regularUser.bodies[0].id
        }, event);

        await createApplication({
            participant_type: 'delegate',
            status: 'accepted',
            participant_order: 3,
            user_id: 1338,
            body_id: regularUser.bodies[0].id
        }, event);

        // all plenaries are fully attended
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(firstPlenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(firstPlenary.ends).add(1, 'minute').toDate(),
        }, firstPlenary);

        await generator.createAttendance({
            application_id: application.id,
            starts: moment(secondPlenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(secondPlenary.ends).add(1, 'minute').toDate(),
        }, secondPlenary);

        await generator.createAttendance({
            application_id: application.id,
            starts: moment(secondPlenary.starts).subtract(1, 'minute').toDate(),
            ends: moment(secondPlenary.ends).add(1, 'minute').toDate(),
        }, thirdPlenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(5); // 1 general + + 1 bodies + 3 plenaries

        const bodiesSheets = data[1];
        const bodiesSheetsData = bodiesSheets.data;

        expect(bodiesSheetsData[0]).toEqual([
            'Body ID',
            'Body code',
            'Body name',
            'Body type',
            'Amount of delegates',
            'Average attendance %',
            'Below 80%',
            'First (%)',
            'Second (%)',
            'Third (%)'
        ]);

        // finding the row with the body
        const row = bodiesSheetsData.find((r) => r[2] === regularUser.bodies[0].name);
        expect(row).toBeTruthy();
        expect(row.length).toEqual(10); // body ID, code, name, type, delegates count, avg%, below 80%, 3 plenaries %

        expect(row[0]).toEqual(regularUser.bodies[0].id);
        expect(row[1]).toEqual(regularUser.bodies[0].code);
        expect(row[2]).toEqual(regularUser.bodies[0].name);
        expect(row[3]).toEqual(regularUser.bodies[0].type);
        expect(row[4]).toEqual(3); // 3 delegates
        // The Local was represented by its first delegate the whole time, the other two delegates do not lower it.
        expect(row[5]).toEqual(100.0.toFixed(2) + '%');
        expect(row[6]).toEqual('No');
        expect(row[7]).toEqual(100.0.toFixed(2) + '%');
        expect(row[8]).toEqual(100.0.toFixed(2) + '%');
        expect(row[9]).toEqual(100.0.toFixed(2) + '%');
    });

    test('should count a moment for a Local once when several delegates are there', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().subtract(2, 'week').toDate(),
            ends: moment().subtract(2, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);

        const first = await generator.createApplication({
            participant_type: 'delegate', status: 'accepted', participant_order: 1, user_id: regularUser.id, body_id: regularUser.bodies[0].id
        }, event);
        const second = await generator.createApplication({
            participant_type: 'delegate', status: 'accepted', participant_order: 2, user_id: 1337, body_id: regularUser.bodies[0].id
        }, event);

        // The first delegate is there for the first 30 minutes, the second one from minute 20 to minute 40.
        await generator.createAttendance({
            application_id: first.id,
            starts: plenary.starts,
            ends: moment(plenary.starts).add(30, 'minute').toDate(),
        }, plenary);
        await generator.createAttendance({
            application_id: second.id,
            starts: moment(plenary.starts).add(20, 'minute').toDate(),
            ends: moment(plenary.starts).add(40, 'minute').toDate(),
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const row = xlsx.parse(res.body)[1].data.find((r) => r[2] === regularUser.bodies[0].name);
        expect(row[5]).toEqual(((40 / 60) * 100).toFixed(2) + '%'); // minutes 0-40 of 60
        expect(row[6]).toEqual('Yes'); // below 80%
        expect(row[7]).toEqual(((40 / 60) * 100).toFixed(2) + '%');
    });

    test('should show the attendance of a Local for a part of a plenary', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().subtract(2, 'week').toDate(),
            ends: moment().subtract(2, 'week').add(1, 'hour').toDate(), // so the plenary is 3600 seconds
        }, event);
        const application = await generator.createApplication({
            participant_type: 'delegate', status: 'accepted', participant_order: 1, user_id: regularUser.id, body_id: regularUser.bodies[0].id
        }, event);

        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).subtract(5, 'minute').toDate(),
            ends: moment(plenary.starts).add(30, 'minute').toDate(), // 30 minutes inside the plenary
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        const row = xlsx.parse(res.body)[1].data.find((r) => r[2] === regularUser.bodies[0].name);
        expect(row[5]).toEqual('50.00%');
        expect(row[7]).toEqual('50.00%');
    });

    test('should show only Antennae on bodies stats, with no row for a Contact Antenna', async () => {
        mock.cleanAll();
        mock.mockAll({
            bodies: {
                list: [
                    { id: 34, code: 'ALC', name: 'AEGEE-Alicante', type: 'antenna' },
                    { id: 35, code: 'BCN', name: 'AEGEE-Barcelona', type: 'contact antenna' }
                ]
            }
        });
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        await generator.createApplication({
            participant_type: 'envoy', participant_order: 1, user_id: 1337, body_id: 35
        }, event);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const rows = xlsx.parse(res.body)[1].data;
        expect(rows.length).toEqual(2); // headers + the Antenna
        expect(rows[1][2]).toEqual('AEGEE-Alicante');
    });

    test('should export the attendance of an envoy on the plenary sheet', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'Test plenary',
            starts: moment().subtract(2, 'week').toDate(),
            ends: moment().subtract(2, 'week').add(1, 'hour').toDate(),
        }, event);
        const envoy = await generator.createApplication({
            participant_type: 'envoy', participant_order: 1, user_id: regularUser.id, body_id: regularUser.bodies[0].id
        }, event);

        await generator.createAttendance({
            application_id: envoy.id,
            starts: plenary.starts,
            ends: plenary.ends,
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        const attendanceRow = data[2].data.find((r) => r[0] === envoy.id);
        expect(attendanceRow).toBeTruthy();
        expect(attendanceRow[6]).toEqual('100.00%');

        // An envoy is not a delegate, so the Local is not represented by the envoy.
        const bodyRow = data[1].data.find((r) => r[2] === regularUser.bodies[0].name);
        expect(bodyRow[4]).toEqual(0);
        expect(bodyRow[5]).toEqual('0.00%');
    });

    test('should count an unfinished attendance of a delegate until the end of the plenary for bodies', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });
        const plenary = await generator.createPlenary({
            name: 'First',
            starts: moment().subtract(2, 'week').toDate(),
            ends: moment().subtract(2, 'week').add(1, 'hour').toDate(),
        }, event);

        const application = await createApplication({
            participant_type: 'delegate',
            status: 'accepted',
            participant_order: 1,
            user_id: regularUser.id,
            body_id: regularUser.bodies[0].id
        }, event);

        // the attendance has started during the plenary but has no end
        await generator.createAttendance({
            application_id: application.id,
            starts: moment(plenary.starts).add(1, 'minute').toDate(),
            ends: null,
        }, plenary);

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        const row = data[1].data.find((r) => r[2] === regularUser.bodies[0].name);
        expect(row).toBeTruthy();
        expect(row[5]).toEqual(((59 / 60) * 100).toFixed(2) + '%'); // from minute 1 to the end of the plenary
        expect(row[6]).toEqual('No'); // below 80%
    });

    test('should not display non A/CAs on bodies stats', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(2); // 1 general + 1 bodies

        const bodiesSheets = data[1];
        const bodiesSheetsData = bodiesSheets.data;

        // finding the row with the body
        const row = bodiesSheetsData.find((r) => r[2] === regularUser.bodies[1].name); // Chair Team, not A/CA
        expect(row).toBeFalsy();
    });

    test('should display 0% if 0 delegates/envoys for bodies stats', async () => {
        const event = await generator.createEvent({ type: 'agora', applications: [] });

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            responseType: 'buffer', // make response body to Buffer.
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(200);

        const data = xlsx.parse(res.body);
        expect(data.length).toEqual(2); // 1 general + 1 bodies

        const bodiesSheets = data[1];
        const bodiesSheetsData = bodiesSheets.data;

        // finding the row with the body
        const row = bodiesSheetsData.find((r) => r[2] === regularUser.bodies[0].name);
        expect(row).toBeTruthy();

        expect(row.length).toEqual(7); // body ID, code, name, type, delegates count, avg%, below 80%, no plenaries

        expect(row[0]).toEqual(regularUser.bodies[0].id);
        expect(row[1]).toEqual(regularUser.bodies[0].code);
        expect(row[2]).toEqual(regularUser.bodies[0].name);
        expect(row[3]).toEqual(regularUser.bodies[0].type);
        expect(row[4]).toEqual(0); // 3 delegates
        expect(row[5]).toEqual(0.0.toFixed(2) + '%'); // avg% for all
        expect(row[6]).toEqual('No'); // no plenary, so nothing to judge
    });

    describe('envoys and events without plenaries', () => {
        const getStats = async (event) => {
            const res = await request({
                path: '/events/' + event.id + '/plenaries/stats',
                method: 'GET',
                responseType: 'buffer', // make response body to Buffer.
                headers: { 'X-Auth-Token': 'blablabla' }
            });

            expect(res.statusCode).toEqual(200);
            return xlsx.parse(res.body);
        };

        test('should include an envoy who attended a plenary', async () => {
            const event = await generator.createEvent({ type: 'agora', applications: [] });
            const plenary = await generator.createPlenary({
                name: 'First',
                starts: moment().add(1, 'week').toDate(),
                ends: moment().add(1, 'week').add(1, 'hour').toDate()
            }, event);
            const envoy = await createApplication({
                participant_type: 'envoy',
                status: 'accepted',
                participant_order: 1,
                first_name: 'Eve',
                last_name: 'Envoy',
                body_id: regularUser.bodies[0].id
            }, event);
            await generator.createAttendance({
                application_id: envoy.id,
                starts: plenary.starts,
                ends: plenary.ends
            }, plenary);

            const [general, bodies, plenarySheet] = await getStats(event);

            // header and the envoy
            expect(general.data.length).toEqual(2);
            expect(general.data[1][0]).toEqual(envoy.id);
            expect(general.data[1][1]).toEqual('Eve Envoy');
            expect(general.data[1][5]).toEqual('100.00%');

            const bodyRow = bodies.data.find((row) => row[0] === regularUser.bodies[0].id);
            // A Local is represented by its delegates, so an envoy does not count for the Local.
            expect(bodyRow[4]).toEqual(0);
            expect(bodyRow[5]).toEqual('0.00%');
            expect(bodyRow[6]).toEqual('No');

            // 5 lines of plenary details, the header and the attendance
            expect(plenarySheet.data.length).toEqual(7);
            expect(plenarySheet.data[6][0]).toEqual(envoy.id);
            expect(plenarySheet.data[6][1]).toEqual('Eve Envoy');
            expect(plenarySheet.data[6][6]).toEqual('100.00%');
        });

        test('should list the attendance of somebody who is not a delegate or an envoy any more', async () => {
            const event = await generator.createEvent({ type: 'agora', applications: [] });
            const plenary = await generator.createPlenary({
                name: 'First',
                starts: moment().add(1, 'week').toDate(),
                ends: moment().add(1, 'week').add(1, 'hour').toDate()
            }, event);
            // Was a delegate when the attendance was marked.
            const visitor = await createApplication({
                participant_type: 'visitor',
                participant_order: 1,
                first_name: 'Vic',
                last_name: 'Visitor'
            }, event);
            await generator.createAttendance({
                application_id: visitor.id,
                starts: plenary.starts,
                ends: plenary.ends
            }, plenary);

            const [general, , plenarySheet] = await getStats(event);

            // The general stats are about delegates and envoys.
            expect(general.data.length).toEqual(1);

            expect(plenarySheet.data.length).toEqual(7);
            expect(plenarySheet.data[6][0]).toEqual(visitor.id);
            expect(plenarySheet.data[6][1]).toEqual('Vic Visitor');
        });

        test('should display 0% for an event without plenaries', async () => {
            const event = await generator.createEvent({ type: 'agora', applications: [] });
            const delegate = await createApplication({
                participant_type: 'delegate',
                status: 'accepted',
                participant_order: 1,
                body_id: regularUser.bodies[0].id
            }, event);

            const data = await getStats(event);
            expect(data.length).toEqual(2); // general and bodies

            const [general, bodies] = data;
            expect(general.data[1][0]).toEqual(delegate.id);
            expect(general.data[1][3]).toEqual('0.00%'); // total percent

            const bodyRow = bodies.data.find((row) => row[0] === regularUser.bodies[0].id);
            expect(bodyRow[4]).toEqual(1);
            expect(bodyRow[5]).toEqual('0.00%');
            expect(bodyRow[6]).toEqual('No');
        });
    });

    describe('sheet names', () => {
        const getSheetNames = async (event) => {
            const res = await request({
                path: '/events/' + event.id + '/plenaries/stats',
                method: 'GET',
                responseType: 'buffer', // make response body to Buffer.
                headers: { 'X-Auth-Token': 'blablabla' }
            });

            expect(res.statusCode).toEqual(200);
            return xlsx.parse(res.body).map((sheet) => sheet.name);
        };

        test('should shorten the name of a plenary to what a sheet name can hold', async () => {
            const event = await generator.createEvent({ type: 'agora', applications: [] });
            await generator.createPlenary({
                name: 'Opening plenary and reports of the Comité Directeur',
                starts: moment().add(1, 'week').toDate(),
                ends: moment().add(2, 'week').toDate()
            }, event);

            const names = await getSheetNames(event);

            // A sheet name holds 31 characters.
            expect(names[2]).toEqual('1 - Opening plenary and reports');
            expect(names[2].length).toBeLessThanOrEqual(31);
        });

        test('should replace the characters a sheet name cannot hold', async () => {
            const event = await generator.createEvent({ type: 'agora', applications: [] });
            await generator.createPlenary({
                name: 'Q&A: CD/JC [part 1]?*\\',
                starts: moment().add(1, 'week').toDate(),
                ends: moment().add(2, 'week').toDate()
            }, event);

            const names = await getSheetNames(event);

            expect(names[2]).toEqual('1 - Q&A- CD-JC -part 1----');
        });
    });

    // The plenaries are for the Agora only: the type of the event is checked before anything else.
    test.each(['epm', 'spm'])('answers 400 for an %s event', async (type) => {
        const event = await generator.createEvent({ type, applications: [] });

        const res = await request({
            path: '/events/' + event.id + '/plenaries/stats',
            method: 'GET',
            headers: { 'X-Auth-Token': 'blablabla' }
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty('data');
        expect(res.body.message).toContain('Agora');
    });

    describe('who may export the statistics', () => {
        test.each([
            'global:see_plenaries:agora',
            'global:manage_plenaries:agora'
        ])('lets a holder of %s alone download the file plenary.xlsx', async (permission) => {
            mock.mockAll({ mainPermissions: { permissions: [permission] } });
            const event = await generator.createEvent({ type: 'agora', applications: [] });

            const res = await request({
                path: '/events/' + event.id + '/plenaries/stats',
                method: 'GET',
                responseType: 'buffer',
                headers: { 'X-Auth-Token': 'blablabla' }
            });

            expect(res.statusCode).toEqual(200);
            expect(res.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            expect(res.headers['content-disposition']).toEqual('attachment; filename=plenary.xlsx');
            expect(xlsx.parse(res.body).map((sheet) => sheet.name)).toEqual(['Stats (general)', 'Stats (bodies)']);
        });

        test.each([
            ['the permission to mark attendance', ['global:mark_attendance:agora']],
            ['the permissions named after another event type', ['global:see_plenaries:epm', 'global:manage_plenaries:epm', 'global:see_plenaries:spm']],
            ['the other permissions for an Agora', ['global:manage_event:agora', 'global:manage_applications:agora', 'global:manage_incoming:agora']]
        ])('refuses %s', async (description, permissions) => {
            mock.mockAll({ mainPermissions: { permissions } });
            const event = await generator.createEvent({ type: 'agora', applications: [] });

            const res = await request({
                path: '/events/' + event.id + '/plenaries/stats',
                method: 'GET',
                headers: { 'X-Auth-Token': 'blablabla' }
            });

            expect(res.statusCode).toEqual(403);
            expect(res.body).toEqual({ success: false, message: 'You cannot see stats.' });
        });
    });

    describe('what the sheets hold', () => {
        // A plenary on a fixed day, two hours long.
        const STARTS = new Date('2030-03-01T10:00:00.000Z');
        const ENDS = new Date('2030-03-01T12:00:00.000Z');
        const body = regularUser.bodies[0];
        let event;

        beforeEach(async () => {
            mock.mockAll({ mainPermissions: { permissions: ['global:see_plenaries:agora'] } });
            event = await generator.createEvent({ type: 'agora', applications: [] });
        });

        const getSheets = async (targetEvent = event) => {
            const res = await request({
                path: '/events/' + targetEvent.id + '/plenaries/stats',
                method: 'GET',
                responseType: 'buffer',
                headers: { 'X-Auth-Token': 'blablabla' }
            });

            expect(res.statusCode).toEqual(200);
            return xlsx.parse(res.body);
        };

        // The file shows the times in the time zone of the server.
        const shown = (date) => moment(date).format('YYYY-MM-DD HH:mm:ss');

        test('names the columns of the three kinds of sheets and describes the plenary on its own sheet', async () => {
            await generator.createPlenary({ name: 'Opening', starts: STARTS, ends: ENDS }, event);

            const [general, bodies, plenarySheet] = await getSheets();

            expect(general.data[0]).toEqual([
                'Application ID', 'First and last name', 'Body name', 'Opening (seconds)', 'Opening (%)', 'Total percent'
            ]);
            expect(bodies.data[0]).toEqual([
                'Body ID', 'Body code', 'Body name', 'Body type', 'Amount of delegates', 'Average attendance %', 'Below 80%',
                'Opening (%)'
            ]);
            expect(plenarySheet.name).toEqual('1 - Opening');
            expect(plenarySheet.data).toEqual([
                ['Name', 'Opening'],
                ['Starts at', shown(STARTS)],
                ['Ends at', shown(ENDS)],
                ['Duration in seconds', '7200.00'],
                [],
                ['Application ID', 'First and last name', 'Body name', 'Starts', 'Ends', 'Time in seconds', 'Time in percent']
            ]);
        });

        test('counts an attendance that started before the plenary and ended after it as the whole plenary', async () => {
            const plenary = await generator.createPlenary({ name: 'Opening', starts: STARTS, ends: ENDS }, event);
            const delegate = await createApplication({
                participant_type: 'delegate', participant_order: 1, first_name: 'Dee', last_name: 'Delegate', body_name: 'Example body'
            }, event);
            const attendance = await generator.createAttendance({
                application_id: delegate.id,
                starts: new Date('2030-03-01T09:30:00.000Z'),
                ends: new Date('2030-03-01T12:45:00.000Z')
            }, plenary);

            const [general, , plenarySheet] = await getSheets();

            expect(general.data[1]).toEqual([delegate.id, 'Dee Delegate', 'Example body', '7200.00', '100.00%', '100.00%']);
            // The sheet of the plenary shows when the member really came and went.
            expect(plenarySheet.data[6]).toEqual([
                delegate.id, 'Dee Delegate', 'Example body', shown(attendance.starts), shown(attendance.ends), '7200.00', '100.00%'
            ]);
        });

        test('adds up the attendances of one member at a plenary', async () => {
            const plenary = await generator.createPlenary({ name: 'Opening', starts: STARTS, ends: ENDS }, event);
            const delegate = await createApplication({
                participant_type: 'delegate', participant_order: 1, first_name: 'Dee', last_name: 'Delegate', body_name: 'Example body'
            }, event);
            // 30 minutes and 15 minutes of the 120.
            await generator.createAttendance({
                application_id: delegate.id,
                starts: new Date('2030-03-01T10:00:00.000Z'),
                ends: new Date('2030-03-01T10:30:00.000Z')
            }, plenary);
            await generator.createAttendance({
                application_id: delegate.id,
                starts: new Date('2030-03-01T11:00:00.000Z'),
                ends: new Date('2030-03-01T11:15:00.000Z')
            }, plenary);

            const [general, , plenarySheet] = await getSheets();

            expect(general.data[1]).toEqual([delegate.id, 'Dee Delegate', 'Example body', '2700.00', '37.50%', '37.50%']);
            expect(plenarySheet.data.slice(6).map((row) => [row[5], row[6]])).toEqual([
                ['1800.00', '25.00%'],
                ['900.00', '12.50%']
            ]);
        });

        // The sheet of the bodies is about Locals: a moment counts when a delegate of the Local is there,
        // and envoys and observers do not count. The plenaries are in the past, so that they are judged.
        test('gives a body the share of the plenary time that one of its delegates was there, per plenary and on average', async () => {
            const first = await generator.createPlenary({
                name: 'Opening',
                starts: new Date('2020-03-01T10:00:00.000Z'),
                ends: new Date('2020-03-01T12:00:00.000Z')
            }, event);
            const second = await generator.createPlenary({
                name: 'Closing',
                starts: new Date('2020-03-02T10:00:00.000Z'),
                ends: new Date('2020-03-02T12:00:00.000Z')
            }, event);
            const delegate = await createApplication({
                participant_type: 'delegate', status: 'accepted', participant_order: 1, body_id: body.id
            }, event);
            const envoy = await createApplication({
                participant_type: 'envoy', status: 'accepted', participant_order: 1, body_id: body.id
            }, event);
            await createApplication({ participant_type: 'observer', participant_order: 1, body_id: body.id }, event);
            // The delegate was there for the first half of the first plenary and not at the second one, the envoy all the time.
            await generator.createAttendance({
                application_id: delegate.id,
                starts: first.starts,
                ends: new Date('2020-03-01T11:00:00.000Z')
            }, first);
            await generator.createAttendance({ application_id: envoy.id, starts: first.starts, ends: first.ends }, first);
            await generator.createAttendance({ application_id: envoy.id, starts: second.starts, ends: second.ends }, second);

            const [, bodies] = await getSheets();

            expect(bodies.data.find((row) => row[0] === body.id)).toEqual([
                body.id, body.code, body.name, body.type, 1, '25.00%', 'Yes', '50.00%', '0.00%'
            ]);
        });

        test('leaves out the plenaries, the applicants and the attendances of another Agora', async () => {
            const otherEvent = await generator.createEvent({ type: 'agora', applications: [] });
            const otherPlenary = await generator.createPlenary({ name: 'Elsewhere', starts: STARTS, ends: ENDS }, otherEvent);
            const otherDelegate = await createApplication({ participant_type: 'delegate', participant_order: 1, body_id: body.id }, otherEvent);
            await generator.createAttendance({ application_id: otherDelegate.id, starts: STARTS, ends: ENDS }, otherPlenary);

            const sheets = await getSheets();

            expect(sheets.map((sheet) => sheet.name)).toEqual(['Stats (general)', 'Stats (bodies)']);
            // The header only.
            expect(sheets[0].data.length).toEqual(1);
            expect(sheets[1].data.find((row) => row[0] === body.id)[4]).toEqual(0);
        });

        test('gives two plenaries with the same name a sheet each, the first to take place first', async () => {
            await generator.createPlenary({
                name: 'Plenary',
                starts: new Date('2030-03-02T10:00:00.000Z'),
                ends: new Date('2030-03-02T11:00:00.000Z')
            }, event);
            await generator.createPlenary({ name: 'Plenary', starts: STARTS, ends: ENDS }, event);

            const sheets = await getSheets();

            expect(sheets.map((sheet) => sheet.name)).toEqual(['Stats (general)', 'Stats (bodies)', '1 - Plenary', '2 - Plenary']);
            expect(sheets[2].data[3]).toEqual(['Duration in seconds', '7200.00']);
            expect(sheets[3].data[3]).toEqual(['Duration in seconds', '3600.00']);
        });

        // Only the applications that take part: accepted and not cancelled.
        test('leaves out a delegate whose application is rejected and cancelled', async () => {
            const plenary = await generator.createPlenary({
                name: 'Opening',
                starts: new Date('2020-03-01T10:00:00.000Z'),
                ends: new Date('2020-03-01T12:00:00.000Z')
            }, event);
            const delegate = await createApplication({
                participant_type: 'delegate', participant_order: 1, body_id: body.id, status: 'accepted'
            }, event);
            const cancelled = await createApplication({
                participant_type: 'delegate', participant_order: 2, body_id: body.id, status: 'rejected', cancelled: true
            }, event);
            await generator.createAttendance({ application_id: delegate.id, starts: plenary.starts, ends: plenary.ends }, plenary);

            const [general, bodies] = await getSheets();

            expect(general.data.slice(1).map((row) => [row[0], row[5]])).toEqual([
                [delegate.id, '100.00%']
            ]);
            expect(general.data.slice(1).map((row) => row[0])).not.toContain(cancelled.id);
            expect(bodies.data.find((row) => row[0] === body.id).slice(4)).toEqual([1, '100.00%', 'No', '100.00%']);
        });
    });
});
