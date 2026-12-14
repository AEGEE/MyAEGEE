const moment = require('moment');

const { startServer, stopServer } = require('../../lib/server');
const mock = require('../scripts/mock-core-registry');
const generator = require('../scripts/generator');
const cron = require('../../lib/cron');
const lifecycle = require('../../lib/voting_lifecycle');
const proposals = require('../../lib/proposals');
const { Voting, Proposal } = require('../../models');

// Edges of voting on a proposal that the API suites do not reach: a withdrawal that comes in while a
// voting opens, a proposal that is decided already and a voting that is not closed yet.
describe('Proposals: edges', () => {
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
    });

    afterEach(async () => {
        jest.restoreAllMocks();
        mock.cleanAll();
        cron.clearAll();
        await generator.clearAll();
    });

    test('should leave a voting scheduled when its proposal is withdrawn while the voting opens', async () => {
        const proposal = await generator.createProposal({ status: 'admissible' }, event);
        const voting = await generator.createVoting({
            kind: 'proposal',
            proposal_id: proposal.id,
            majority: 'simple',
            opens_at: moment().subtract(1, 'second').toDate(),
            closes_at: moment().add(1, 'hour').toDate()
        }, event);

        // The first check, before the transaction, still sees an admissible proposal.
        const check = jest.spyOn(proposals, 'proposalProblem');
        check.mockResolvedValueOnce(null);
        await proposal.update({ status: 'withdrawn' });

        await lifecycle.syncVoting(voting);

        expect((await Voting.findByPk(voting.id)).status).toEqual('scheduled');
        expect(check).toHaveBeenCalledTimes(2);
    });

    test('should tell that the Agora decided on a proposal already', async () => {
        const proposal = await generator.createProposal({ status: 'admissible' }, event);
        const decided = await generator.createVoting({
            kind: 'proposal', proposal_id: proposal.id, majority: 'simple'
        }, event);
        await generator.endVotingTime(decided);
        const closed = await Voting.findByPk(decided.id);
        await closed.update({ status: 'closed', result: 'accepted', published: true, opened_at: new Date(), closed_at: new Date() });
        await proposals.copyDecision(await closed.reload());

        expect((await Proposal.findByPk(proposal.id)).decision).toEqual('accepted');
        expect(await proposals.proposalProblem({ kind: 'proposal', proposal_id: proposal.id }))
            .toEqual('The Agora already decided on the proposal of this voting.');
    });

    test('should store no decision for a voting that is not closed', async () => {
        const proposal = await generator.createProposal({ status: 'admissible' }, event);
        const voting = await generator.createVoting({ kind: 'proposal', proposal_id: proposal.id, majority: 'simple' }, event);

        await proposals.copyDecision(voting);

        expect((await Proposal.findByPk(proposal.id)).decision).toBeNull();
    });

    test('should refuse an election that follows a Pre-Agora voting', async () => {
        const voting = Voting.build(generator.generateVoting({ kind: 'election', phase: 'agora', follows_voting_id: 1 }, event));

        await expect(voting.validate()).rejects.toThrow('An election cannot follow a Pre-Agora voting.');
    });

    test('should not check the window of a Pre-Agora voting of an event that is gone', async () => {
        const voting = Voting.build(generator.generateVoting({ phase: 'pre_agora', majority: 'two_thirds' }, event));
        voting.event_id = 2147483647;

        await expect(voting.validate()).resolves.toBeDefined();
    });
});
