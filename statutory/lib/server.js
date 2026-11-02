const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const qs = require('qs');

const config = require('../config');
const queryBoolean = require('./query-boolean');
const log = require('./logger');
const morgan = require('./morgan');
const middlewares = require('./middlewares');
const db = require('./sequelize');
const events = require('./events');
const applications = require('./applications');
const memberslists = require('./memberslists');
const massmailer = require('./massmailer');
const paxLimits = require('./pax_limits');
const votesAmounts = require('./votes_amounts');
const positions = require('./positions');
const questionLines = require('./question_lines');
const questions = require('./questions');
const candidates = require('./candidates');
const plenaries = require('./plenaries');
const votings = require('./votings');
const voteAuthorisations = require('./vote_authorisations');
const proposals = require('./proposals');
const Bugsnag = require('./bugsnag');
const cron = require('./cron');
const imageserv = require('./imageserv');
const metrics = require('./metrics');
const endpointsMetrics = require('./endpoints_metrics');

const GeneralRouter = express.Router({ mergeParams: true });
const PaxLimitsRouter = express.Router({ mergeParams: true });
const EventsRouter = express.Router({ mergeParams: true });
const ApplicationsRouter = express.Router({ mergeParams: true });
const SingleApplicationRouter = express.Router({ mergeParams: true });
const MembersListsRouter = express.Router({ mergeParams: true });
const MassMailerRouter = express.Router({ mergeParams: true });
const VotesAmountRouter = express.Router({ mergeParams: true });
const PositionsRouter = express.Router({ mergeParams: true });
const CandidatesRouter = express.Router({ mergeParams: true });
const VotingsRouter = express.Router({ mergeParams: true });
const MyVoteRouter = express.Router({ mergeParams: true });
const VoteAuthorisationsRouter = express.Router({ mergeParams: true });
const ProposalsRouter = express.Router({ mergeParams: true });
const PlenariesRouter = express.Router({ mergeParams: true });
const QuestionLinesRouter = express.Router({ mergeParams: true });
const QuestionsRouter = express.Router({ mergeParams: true });

const server = express();
server.set('query parser', (str) => qs.parse(str, { arrayLimit: 100 }));
// Up to 1 MB: a members list of a few thousand members. Not strict, so that a body that is
// valid JSON but no object gets the message of checkRequestBody.
server.use(bodyParser.json({ limit: '1mb', strict: false }));
server.use(middlewares.checkRequestBody);
server.use(queryBoolean());
server.use(morgan);

process.on('unhandledRejection', (err) => {
    log.error({ err }, 'Unhandled rejection');

    if (process.env.NODE_ENV !== 'test') {
        Bugsnag.notify(err);
    }
});

const corsOptions = {
    origin: [/aegee\.eu|aegee\.org|app\.aegee-leiden\.nl/]
};

GeneralRouter.get('/healthcheck', middlewares.healthcheck);
GeneralRouter.get('/metrics', metrics.getMetrics);
GeneralRouter.get('/metrics/requests', endpointsMetrics.getEndpointMetrics);
GeneralRouter.use(middlewares.authenticateUser);
GeneralRouter.get('/', cors(corsOptions), events.listEvents);
GeneralRouter.use(middlewares.ensureAuthorized);
GeneralRouter.post('/', events.addEvent);
GeneralRouter.get('/tasks', middlewares.getTasksList);
GeneralRouter.get('/mine', events.listUserAppliedEvents);
GeneralRouter.get('/applications/future/:user_id', applications.listFutureApplicationsForUser);

GeneralRouter.get('/recents', events.listMostRecentEvents);

PaxLimitsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, paxLimits.checkEventType);
PaxLimitsRouter.get('/defaults', paxLimits.listAllDefaultLimits);
PaxLimitsRouter.get('/:body_id', paxLimits.getSingleLimit);
PaxLimitsRouter.delete('/:body_id', paxLimits.deleteSingleLimit);
PaxLimitsRouter.post('/', paxLimits.updateLimit);
PaxLimitsRouter.get('/', paxLimits.listAllLimits);

EventsRouter.use(middlewares.authenticateUser, middlewares.fetchEvent);
EventsRouter.get('/', cors(corsOptions), events.displayEvent);
EventsRouter.get('/fields/applications/all', events.getApplicationAllFields);
EventsRouter.get('/fields/applications/incoming', events.getApplicationIncomingFields);
EventsRouter.get('/fields/candidates', events.getCandidatesFields);
EventsRouter.use(middlewares.ensureAuthorized);
EventsRouter.put('/', events.editEvent);
EventsRouter.put('/status', events.changeEventStatus);
EventsRouter.post(
    '/image',
    imageserv.requirePermission('edit_event', 'You are not allowed to update events of this type.'),
    imageserv.uploadImage,
    events.updateEventImage
);

ApplicationsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent);
ApplicationsRouter.post('/', applications.postApplication);
ApplicationsRouter.get('/all', applications.listAllApplications);
ApplicationsRouter.get('/accepted', applications.listAcceptedApplications);
ApplicationsRouter.get('/juridical', applications.listJCApplications);
ApplicationsRouter.get('/incoming', applications.listIncomingApplications);
ApplicationsRouter.get('/network', applications.listNetworkApplications);
ApplicationsRouter.get('/stats', applications.getStats);
ApplicationsRouter.get('/export/openslides', applications.exportOpenslides);
ApplicationsRouter.get('/export/delegates_jc', applications.exportDelegatesJc);
ApplicationsRouter.get('/export/:prefix', applications.exportAll);
ApplicationsRouter.get('/boardview/:body_id', applications.listBoardView);
ApplicationsRouter.post('/boardview/:body_id', applications.setBoardForBody);

SingleApplicationRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, middlewares.fetchSingleApplication);
SingleApplicationRouter.put('/cancel', applications.setApplicationCancelled);
SingleApplicationRouter.put('/attended', applications.setApplicationAttended);
SingleApplicationRouter.put('/registered', applications.setApplicationRegistered);
SingleApplicationRouter.put('/departed', applications.setApplicationDeparted);
SingleApplicationRouter.put('/confirmed', applications.setApplicationConfirmed);
SingleApplicationRouter.put('/incoming', applications.setApplicationIncoming);
SingleApplicationRouter.put('/is_on_memberslist', applications.setApplicationIsOnMemberslist);
SingleApplicationRouter.put('/status', applications.setApplicationStatus);
SingleApplicationRouter.put('/board', applications.setApplicationBoard);
SingleApplicationRouter.get('/', applications.getApplication);
SingleApplicationRouter.put('/', applications.updateApplication);

MembersListsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, memberslists.checkIfAgora);
MembersListsRouter.get('/', memberslists.getAllMemberslists);
MembersListsRouter.get('/missing', memberslists.getMissingMemberslists);
MembersListsRouter.get('/without_fee', memberslists.getMemberslistsWithoutFee);
MembersListsRouter.get('/:body_id', memberslists.getMemberslist);
MembersListsRouter.post('/:body_id', memberslists.uploadMembersList);
MembersListsRouter.put('/:body_id/fee_paid', memberslists.setMemberslistFeePaid);

MassMailerRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent);
MassMailerRouter.post('/', massmailer.sendAll);

VotesAmountRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, memberslists.checkIfAgora);
VotesAmountRouter.get('/antenna', votesAmounts.getAllVotesPerAntenna);
VotesAmountRouter.get('/delegate', votesAmounts.getAllVotesPerDelegate);
VotesAmountRouter.get('/:body_id', votesAmounts.getVotesPerAntenna);

PositionsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, memberslists.checkIfAgora);
PositionsRouter.get('/', positions.listAllPositions);
PositionsRouter.get('/export', positions.exportAll);
PositionsRouter.get('/all', positions.listPositionsWithAllCandidates);
PositionsRouter.get('/approved', positions.listPositionsWithApprovedCandidates);
PositionsRouter.post('/', positions.createPosition);
PositionsRouter.put('/:position_id/status', positions.findPosition, positions.updatePositionStatus);
PositionsRouter.delete('/:position_id', positions.findPosition, positions.deletePosition);
PositionsRouter.put('/:position_id', positions.findPosition, positions.editPosition);
PositionsRouter.get('/candidates/mine', candidates.getMyCandidatures);

QuestionLinesRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent);
QuestionLinesRouter.get('/', questionLines.listAllQuestionLines);
QuestionLinesRouter.post('/', questionLines.createQuestionLine);
QuestionLinesRouter.put('/:question_line_id/status', questionLines.findQuestionLine, questionLines.updateQuestionLineStatus);
QuestionLinesRouter.put('/:question_line_id', questionLines.findQuestionLine, questionLines.editQuestionLine);
QuestionLinesRouter.delete('/:question_line_id', questionLines.findQuestionLine, questionLines.deleteQuestionLine);

QuestionsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, questionLines.findQuestionLine);
QuestionsRouter.post('/', questions.submitQuestion);
QuestionsRouter.get('/:question_id', questions.findQuestion, questions.getQuestion);
QuestionsRouter.put('/:question_id', questions.findQuestion, questions.editQuestion);
QuestionsRouter.delete('/:question_id', questions.findQuestion, questions.deleteQuestion);

CandidatesRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, memberslists.checkIfAgora, positions.findPosition);
CandidatesRouter.post('/', candidates.submitYourCandidature);
CandidatesRouter.get('/:candidate_id', candidates.findCandidate, candidates.getCandidature);
CandidatesRouter.put('/:candidate_id', candidates.findCandidate, candidates.editCandidature);
CandidatesRouter.post(
    '/:candidate_id/:image',
    candidates.findCandidate,
    imageserv.requirePermission('edit_candidature', 'You cannot edit this candidature.'),
    imageserv.uploadImage,
    candidates.updateCandidateImage
);
CandidatesRouter.put('/:candidate_id/status', candidates.findCandidate, candidates.setCandidatureStatus);

PlenariesRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, memberslists.checkIfAgora);
PlenariesRouter.get('/', plenaries.listAllPlenaries);
PlenariesRouter.post('/', plenaries.createPlenary);
PlenariesRouter.get('/stats', plenaries.listPlenariesStats);
PlenariesRouter.get('/local-attendance', plenaries.listLocalAttendance);
PlenariesRouter.put('/:plenary_id', plenaries.findPlenary, plenaries.editPlenary);
PlenariesRouter.get('/:plenary_id', plenaries.findPlenaryWithAttendances);
PlenariesRouter.post('/:plenary_id/attendance/mark', plenaries.findPlenary, plenaries.markPlenaryAttendance);

// The vote route of a delegate only asks core who the user is (no permissions, no fetchEvent),
// because all delegates of the Agora use it at the same moment.
MyVoteRouter.use(middlewares.authenticateMember, votings.findVotingForMember);
MyVoteRouter.get('/', votings.getMyVote);
MyVoteRouter.put('/', votings.submitMyVote);

VotingsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, votings.checkIfAgora);
VotingsRouter.get('/', votings.listVotings);
VotingsRouter.post('/', votings.createVoting);
VotingsRouter.get('/:voting_id', votings.findVoting, votings.getVoting);
VotingsRouter.put('/:voting_id', votings.findVoting, votings.editVoting);
VotingsRouter.delete('/:voting_id', votings.findVoting, votings.deleteVoting);
VotingsRouter.put('/:voting_id/publish', votings.findVoting, votings.publishVoting);
VotingsRouter.put('/:voting_id/amendment', votings.findVoting, votings.markAmendment);
VotingsRouter.get('/:voting_id/progress', votings.findVoting, votings.getProgress);
VotingsRouter.get('/:voting_id/result', votings.findVoting, votings.getResult);

VoteAuthorisationsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, votings.checkIfAgora);
VoteAuthorisationsRouter.get('/', voteAuthorisations.listAuthorisations);
VoteAuthorisationsRouter.put('/:body_id', voteAuthorisations.findBody, voteAuthorisations.confirmAuthorisation);
VoteAuthorisationsRouter.delete('/:body_id', voteAuthorisations.findBody, voteAuthorisations.withdrawAuthorisation);
ProposalsRouter.use(middlewares.authenticateUser, middlewares.ensureAuthorized, middlewares.fetchEvent, proposals.checkIfAgora);
ProposalsRouter.get('/', proposals.listProposals);
ProposalsRouter.post('/', proposals.submitProposal);
ProposalsRouter.get('/:proposal_id', proposals.findProposal, proposals.getProposal);
ProposalsRouter.put('/:proposal_id', proposals.findProposal, proposals.editProposal);
ProposalsRouter.put('/:proposal_id/status', proposals.findProposal, proposals.setProposalStatus);

server.use(endpointsMetrics.addEndpointMetrics);
server.use('/events/:event_id/massmailer', endpointsMetrics.recordMountPath('/events/:event_id/massmailer'), MassMailerRouter);
server.use('/events/:event_id/memberslists', endpointsMetrics.recordMountPath('/events/:event_id/memberslists'), MembersListsRouter);
server.use('/events/:event_id/question-lines', endpointsMetrics.recordMountPath('/events/:event_id/question-lines'), QuestionLinesRouter);
server.use('/events/:event_id/question-lines/:question_line_id/questions', endpointsMetrics.recordMountPath('/events/:event_id/question-lines/:question_line_id/questions'), QuestionsRouter);
server.use('/events/:event_id/applications', endpointsMetrics.recordMountPath('/events/:event_id/applications'), ApplicationsRouter);
server.use('/events/:event_id/applications/:application_id', endpointsMetrics.recordMountPath('/events/:event_id/applications/:application_id'), SingleApplicationRouter);
// Mounted before EventsRouter: its middlewares run for every path under /events/:event_id.
server.use('/events/:event_id/votings/:voting_id/my-vote', endpointsMetrics.recordMountPath('/events/:event_id/votings/:voting_id/my-vote'), MyVoteRouter);
server.use('/events/:event_id/votings', endpointsMetrics.recordMountPath('/events/:event_id/votings'), VotingsRouter);
server.use('/events/:event_id/vote-authorisations', endpointsMetrics.recordMountPath('/events/:event_id/vote-authorisations'), VoteAuthorisationsRouter);
server.use('/events/:event_id/proposals', endpointsMetrics.recordMountPath('/events/:event_id/proposals'), ProposalsRouter);
server.use('/events/:event_id', endpointsMetrics.recordMountPath('/events/:event_id'), EventsRouter);
server.use('/events/:event_id/votes-amounts', endpointsMetrics.recordMountPath('/events/:event_id/votes-amounts'), VotesAmountRouter);
server.use('/events/:event_id/plenaries', endpointsMetrics.recordMountPath('/events/:event_id/plenaries'), PlenariesRouter);
server.use('/events/:event_id/positions/:position_id/candidates', endpointsMetrics.recordMountPath('/events/:event_id/positions/:position_id/candidates'), CandidatesRouter);
server.use('/events/:event_id/positions', endpointsMetrics.recordMountPath('/events/:event_id/positions'), PositionsRouter);
server.use('/limits/:event_type', endpointsMetrics.recordMountPath('/limits/:event_type'), PaxLimitsRouter);
server.use('/', endpointsMetrics.recordMountPath('/'), GeneralRouter);

server.use(middlewares.notFound);
server.use(middlewares.errorHandler);

let app;
async function startServer() {
    return new Promise((res, rej) => {
        // Host, port and environment only: the configuration holds passwords and keys.
        log.info({ host: config.host, port: config.port, env: process.env.NODE_ENV }, 'Starting server');
        const localApp = server.listen(config.port, async (err) => {
            // Express 5 also calls this on startup errors (EADDRINUSE etc.).
            if (err) return rej(err);
            app = localApp;
            log.info({ host: 'http://localhost:' + config.port }, 'Up and running, listening');
            await db.authenticate();
            await cron.registerAllDeadlines();
            return res();
        });
        localApp.on('error', (err) => rej(new Error('Error starting server: ' + err.stack)));
    });
}

async function stopServer() {
    log.info('Stopping server...');
    app.close();
    if (process.env.NODE_ENV !== 'test') await db.close();
    app = null;
}

module.exports = {
    app,
    server,
    stopServer,
    startServer
};
