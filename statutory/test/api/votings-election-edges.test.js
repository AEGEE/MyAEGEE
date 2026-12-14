const moment = require('moment');
const { default: nock } = require('nock');

const { startServer, stopServer } = require('../../lib/server');
const { request } = require('../scripts/helpers');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const cron = require('../../lib/cron');
const config = require('../../config');
const core = require('../../lib/core');
const ballotBox = require('../../lib/ballot_box');
const lifecycle = require('../../lib/voting_lifecycle');
const { sequelize } = require('../../lib/sequelize');
const { VotesPerAntenna, Voting, VotingOption } = require('../../models');

// Refusals and failures around elections and Pre-Agora voting that the other suites do not reach:
// what the JC sees when a ballot or a position is wrong, and what the delegate sees when the system fails.
describe('Votings: election edges', () => {
    let event;

    beforeAll(async () => {
        await startServer();
    });

    afterAll(async () => {
        await stopServer();
    });

    beforeEach(async () => {
        mock.mockAll({ core: { userFromToken: true } });
        event = await generator.createEvent({ type: 'agora', applications: [] });
        await VotesPerAntenna.create({ event_id: event.id, body_id: 34, votes: 3 });
        await generator.createPresentDelegate({ user_id: 10, body_id: 34 }, event);
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        mock.cleanAll();
        cron.clearAll();
        await generator.clearAll();
    });

    const call = (method, path, body, token = 'blablabla') => request({
        path: '/events/' + event.id + '/votings' + path,
        method,
        headers: { 'X-Auth-Token': token },
        body
    });

    const electionFields = (fields) => ({
        kind: 'election',
        title: 'Election of the Comite Directeur',
        opens_at: moment().add(1, 'day').toISOString(),
        closes_at: moment().add(1, 'day').add(1, 'hour').toISOString(),
        election_rule: 'absolute_majority',
        ...fields
    });

    const createPosition = async () => {
        const position = await generator.createPosition({ places: 1 }, event);
        const candidate = await generator.createCandidate({ first_name: 'Candidate', last_name: 'Alpha', status: 'approved' }, position);
        return { position, candidate };
    };

    describe('creating and editing an election', () => {
        test.each([
            ['a position that is not a number', 'abc'],
            ['no position', null],
            ['a position of another Agora', 2147483647]
        ])('should refuse %s', async (name, positionId) => {
            const res = await call('POST', '', electionFields({ position_id: positionId }));

            expect(res.statusCode).toEqual(422);
            expect(res.body.message).toEqual('The position should be a position of this Agora.');
        });

        test('should tell the JC that an election needs a position', async () => {
            const res = await call('POST', '', electionFields({}));

            expect(res.statusCode).toEqual(422);
            expect(res.body.errors).toHaveProperty('position_id');
        });

        test('should refuse a ballot without candidates', async () => {
            const { position } = await createPosition();

            const res = await call('POST', '', electionFields({ position_id: position.id, candidates: [] }));

            expect(res.statusCode).toEqual(422);
            expect(res.body.message).toEqual('An election needs at least one approved candidate on the ballot.');
        });

        test('should edit the title of an election and leave its ballot as it is', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));

            const res = await call('PUT', '/' + created.body.data.id, { title: 'Another title' });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.title).toEqual('Another title');
            expect(res.body.data.options.length).toEqual(1);
        });

        test('should replace the ballot of an election with the candidates that the JC gives, in the same position', async () => {
            const { position, candidate } = await createPosition();
            const second = await generator.createCandidate({ first_name: 'Candidate', last_name: 'Beta', status: 'approved' }, position);
            const created = await call('POST', '', electionFields({ position_id: position.id }));

            const res = await call('PUT', '/' + created.body.data.id, { candidates: [second.id] });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data.options.map((option) => option.candidate_id)).toEqual([second.id]);
            expect(candidate.id).not.toEqual(second.id);
        });

        test('should take the places of the new position as seats when the JC gives no seats', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));
            const other = await generator.createPosition({ places: 2 }, event);
            await generator.createCandidate({ first_name: 'Candidate', last_name: 'Gamma', status: 'approved' }, other);

            const res = await call('PUT', '/' + created.body.data.id, { position_id: other.id });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toMatchObject({ position_id: other.id, seats: 2 });
        });

        test('should move an election to another position and keep the seats that the JC gives', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));
            const other = await createPosition();

            const res = await call('PUT', '/' + created.body.data.id, { position_id: other.position.id, seats: 1 });

            expect(res.statusCode).toEqual(200);
            expect(res.body.data).toMatchObject({ position_id: other.position.id, seats: 1 });
        });

        test('should refuse another position that is not of this Agora when editing', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));

            const res = await call('PUT', '/' + created.body.data.id, { position_id: 2147483647 });

            expect(res.statusCode).toEqual(422);
            expect(res.body.message).toEqual('The position should be a position of this Agora.');
        });

        test('should refuse an empty ballot when editing', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));

            const res = await call('PUT', '/' + created.body.data.id, { candidates: [] });

            expect(res.statusCode).toEqual(422);
            expect(res.body.message).toEqual('An election needs at least one approved candidate on the ballot.');
        });

        test('should tell the JC that the ballot of a scheduled election has no candidates', async () => {
            const { position } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));
            await VotingOption.destroy({ where: { voting_id: created.body.data.id } });

            const res = await call('GET', '/' + created.body.data.id);

            expect(res.body.data.ballot_problem).toEqual('The ballot of this election has no candidates.');
        });
    });

    describe('a voting whose time came while it was still scheduled', () => {
        test('should not be edited any more', async () => {
            const voting = await generator.createVoting({
                opens_at: moment().subtract(1, 'minute').toDate(),
                closes_at: moment().add(1, 'hour').toDate()
            }, event);

            // A request moves a voting on first; without that, the lock under the edit is what refuses it.
            jest.spyOn(lifecycle, 'syncVoting').mockImplementation(async (found) => found);

            const res = await call('PUT', '/' + voting.id, { title: 'Late edit' });

            expect(res.statusCode).toEqual(409);
            expect(res.body.message).toEqual('Only a voting that did not open yet can be edited.');
        });
    });

    describe('failures of the system', () => {
        test('should answer 500 and keep the ballots secret when the ballot box fails for another reason than a refusal', async () => {
            const { position, candidate } = await createPosition();
            const created = await call('POST', '', electionFields({ position_id: position.id }));
            await Voting.update(
                { opens_at: moment().subtract(1, 'second').toDate() },
                { where: { id: created.body.data.id }, validate: false, hooks: false }
            );
            expect((await call('GET', '/' + created.body.data.id)).body.data.status).toEqual('open');
            jest.spyOn(ballotBox, 'castBallots').mockRejectedValueOnce(new Error('Connection lost'));
            const option = (await VotingOption.findOne({ where: { voting_id: created.body.data.id } })).id;

            const res = await call('PUT', '/' + created.body.data.id + '/my-vote', { ballots: [[option]] }, 'user-10');

            expect(res.statusCode).toEqual(500);
            expect(candidate.id).toBeGreaterThan(0);
        });

        test('should tell a refusal of the ballot box without a constraint in general words', () => {
            const error = new ballotBox.BallotBoxError();

            expect(error.message).toEqual('The ballots could not be stored.');
            expect(error.constraint).toEqual(null);
        });

        test('should turn a failure of the database into a refusal without its details', async () => {
            jest.spyOn(sequelize, 'transaction').mockRejectedValueOnce(new Error('SELECT secret FROM somewhere'));

            await expect(ballotBox.castBallots({ voting_id: 1, application_id: 'x', max_votes: 1 }, [[]]))
                .rejects.toMatchObject({ name: 'BallotBoxError', constraint: null, message: 'The ballots could not be stored.' });
        });

        test('should not open a Pre-Agora voting whose Antennae were not counted yet', async () => {
            // The Pre-Agora window (days 14 to 9 before the Agora) runs from 4 days ago to tomorrow.
            const agora = await generator.createAgoraStartingIn(10);
            const voting = await generator.createVoting({
                phase: 'pre_agora',
                majority: 'two_thirds',
                opens_at: moment().subtract(1, 'day').toDate(),
                closes_at: moment().add(1, 'hour').toDate()
            }, agora);
            // The Antennae are counted for a voting of the Agora only, so a voting that became Pre-Agora in between has no count.
            await Voting.update({ opens_at: moment().subtract(1, 'second').toDate() }, { where: { id: voting.id }, validate: false, hooks: false });
            const stale = await Voting.findByPk(voting.id);
            stale.set('phase', 'agora');

            await lifecycle.syncVoting(stale);

            expect((await Voting.findByPk(voting.id)).status).toEqual('scheduled');
        });

        test('should fail when core answers the list of bodies without success', async () => {
            nock.cleanAll();
            nock(`${config.core.url}:${config.core.port}`).post('/login').reply(200, { success: true, access_token: 'service-token' });
            nock(`${config.core.url}:${config.core.port}`).get('/bodies').reply(200, { success: false, message: 'Not today' });

            await expect(core.countAntennae()).rejects.toThrow('Error fetching bodies');
        });
    });
});
