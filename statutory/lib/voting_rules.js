// Pure rules of a voting. The database enforces the same division rule with constraints
// (see migrations/20261029120000-create-votings.js); these functions compute the numbers
// that the snapshot stores and that the API shows to a delegate.

// Divides the votes of a body over its delegates as equally as possible.
// Every delegate surely has min_votes. The extra_votes that are left over go to the first
// delegates who use them, one extra vote each, so the difference is never more than 1.
// Example: 5 votes and 3 delegates give min_votes 1 and extra_votes 2, so max_votes 2.
exports.splitVotes = (votesTotal, delegatesCount) => {
    const minVotes = Math.floor(votesTotal / delegatesCount);
    const extraVotes = votesTotal % delegatesCount;

    return {
        min_votes: minVotes,
        extra_votes: extraVotes,
        max_votes: extraVotes > 0 ? minVotes + 1 : minVotes
    };
};

// The votes that the present delegates of a body can cast, given how many delegates it has in all.
// With the authorisation of the Antenna the present delegates share all votes.
// Without it the votes are divided over all delegates, and the share of every delegate who is
// not present is not cast; the extra votes stay for the present delegates.
exports.splitVotesOverPresent = (votesTotal, delegatesCount, presentCount, authorised) => {
    if (authorised || presentCount >= delegatesCount) {
        return { ...exports.splitVotes(votesTotal, presentCount), votes_total: votesTotal };
    }

    const split = exports.splitVotes(votesTotal, delegatesCount);
    const extraVotes = Math.min(split.extra_votes, presentCount);

    return {
        min_votes: split.min_votes,
        extra_votes: extraVotes,
        max_votes: extraVotes > 0 ? split.min_votes + 1 : split.min_votes,
        votes_total: split.min_votes * presentCount + extraVotes
    };
};

// How many votes a delegate who did not vote yet can cast now, given the counters of the body.
exports.votesAvailable = (bodyAllotment, delegateVote) => {
    if (delegateVote.submitted_at) {
        return 0;
    }

    const extraVoteLeft = bodyAllotment.delegates_above_min < bodyAllotment.extra_votes;
    const delegateLimit = extraVoteLeft ? delegateVote.max_votes : bodyAllotment.min_votes;
    const bodyLimit = bodyAllotment.votes_total - bodyAllotment.votes_cast;

    return Math.max(0, Math.min(delegateLimit, bodyLimit));
};

// The share of part in total, in percent and rounded to 2 decimals; 0 when total is 0.
// Used for the share of the votes cast in all votes of a voting, as OMS showed it to the JC.
exports.percentage = (part, total) => {
    if (total === 0) {
        return 0;
    }

    return Math.round((part / total) * 10000) / 100;
};

// The majorities that a voting can require, as the old OMS JC module counted them:
// - simple: more votes in favour than against;
// - absolute: more votes in favour than against and abstentions together;
// - two_thirds: more than two thirds of all votes cast are in favour.
exports.isAccepted = (majority, { in_favour: inFavour, against, abstention }) => {
    switch (majority) {
    case 'simple':
        return inFavour > against;
    case 'absolute':
        return inFavour > against + abstention;
    case 'two_thirds':
        return inFavour > 2 * (against + abstention);
    default:
        throw new Error('Unknown majority: ' + majority);
    }
};

// The quorum of a Pre-Agora voting: 50% of the Antennae,
// rounded up. The database checks the same number (constraint quorum_is_half).
exports.quorumRequired = (antennaeTotal) => Math.ceil(antennaeTotal / 2);

// Pre-Agora Voting happens "between the days 14 and 9 before the Agora",
// counted from the moment the Agora starts.
exports.PRE_AGORA_OPENS_DAYS_BEFORE = 14;
exports.PRE_AGORA_CLOSES_DAYS_BEFORE = 9;

exports.preAgoraWindow = (agoraStarts) => {
    const starts = new Date(agoraStarts).getTime();
    const day = 24 * 60 * 60 * 1000;

    return {
        earliest_opening: new Date(starts - exports.PRE_AGORA_OPENS_DAYS_BEFORE * day),
        latest_closing: new Date(starts - exports.PRE_AGORA_CLOSES_DAYS_BEFORE * day)
    };
};

// What a closed Pre-Agora voting means for the Agora:
// - decided: accepted with quorum; the result is binding and the Agora does not vote again;
// - to_agora: the Agora votes again, for the first reason that applies, in this order:
//   no_quorum, rejected, statutes (a change of the Statutes or the Convention d'Adhesion),
//   amendment (submitted at least five days before the Agora).
exports.preAgoraOutcome = ({
    result,
    quorum_reached: quorumReached,
    concerns_statutes: concernsStatutes,
    amendment_submitted: amendmentSubmitted
}) => {
    let reason = null;
    if (!quorumReached) {
        reason = 'no_quorum';
    } else if (result !== 'accepted') {
        reason = 'rejected';
    } else if (concernsStatutes) {
        reason = 'statutes';
    } else if (amendmentSubmitted) {
        reason = 'amendment';
    }

    return reason ? { outcome: 'to_agora', outcome_reason: reason } : { outcome: 'decided', outcome_reason: null };
};

// The majority of a voting on a proposal, from the part of the CIA that the proposal changes:
// the Statutes or the Convention d'Adhesion 2/3 (Statutes Art. 36), other proposals a simple majority
// (Working Format of the Agora, Art. 17(1)), and before the Agora always 2/3 (Art. 20(3)).
// The database checks the same (trigger guard_proposal_voting, majority_matches_proposal).
exports.proposalMajority = (ciaPart, phase) => (phase === 'pre_agora' || ciaPart === 'statutes' ? 'two_thirds' : 'simple');

// Whether a voting on a proposal concerns the Statutes: a Pre-Agora voting on a change of the Statutes
// or the Convention d'Adhesion, which always goes to the Agora again (Art. 20(5)).
// The database checks the same (statutes_flag_matches_proposal).
exports.proposalConcernsStatutes = (ciaPart, phase) => phase === 'pre_agora' && ciaPart === 'statutes';

// The thresholds of an election. ballots: all ballots cast, blank ones included; possible: the votes
// of all bodies in the snapshot; candidates: the candidates on the ballot. Whole numbers only, so there
// is no rounding question at the boundary. A candidate without votes never reaches a threshold,
// also when nobody voted.
// - absolute_majority: more than half of the votes cast (for the Comite Directeur);
// - half_of_votes_cast: at least half of the votes cast (for the Chair Team);
// - commission: with no more candidates than seats, at least half of the votes cast;
//   with at least twice as many candidates as seats, at least 25% of the possible votes;
//   in between, at least (seats / 2) / candidates of the possible votes.
exports.ELECTION_RULES = ['absolute_majority', 'half_of_votes_cast', 'commission'];

exports.reachesThreshold = (rule, votes, {
    ballots,
    possible,
    seats,
    candidates
}) => {
    if (!exports.ELECTION_RULES.includes(rule)) {
        throw new Error('Unknown election rule: ' + rule);
    }
    if (votes <= 0) {
        return false;
    }

    switch (rule) {
    case 'absolute_majority':
        return 2 * votes > ballots;
    case 'half_of_votes_cast':
        return 2 * votes >= ballots;
    default:
        if (candidates <= seats) {
            return 2 * votes >= ballots;
        }
        if (candidates >= 2 * seats) {
            return 4 * votes >= possible;
        }
        return 2 * candidates * votes >= seats * possible;
    }
};

// Who is elected, per option on the ballot: among the candidates who reach the threshold, the most
// votes win until the seats are full. Candidates who tie for the last seat get 'tie': the system does
// not decide it, the JC does (for example with a new round). votesPerOption maps option ID to votes.
exports.electionOutcomes = (rule, votesPerOption, { ballots, possible, seats }) => {
    const numbers = {
        ballots,
        possible,
        seats,
        candidates: Object.keys(votesPerOption).length
    };
    const passing = Object.entries(votesPerOption)
        .filter(([, votes]) => exports.reachesThreshold(rule, votes, numbers))
        .sort((a, b) => b[1] - a[1]);

    const outcomes = Object.fromEntries(Object.keys(votesPerOption).map((option) => [option, 'not_elected']));
    if (passing.length <= seats) {
        for (const [option] of passing) outcomes[option] = 'elected';
        return outcomes;
    }

    const lastSeatVotes = passing[seats - 1][1];
    const above = passing.filter(([, votes]) => votes > lastSeatVotes);
    const atLastSeat = passing.filter(([, votes]) => votes === lastSeatVotes);
    const seatsLeft = seats - above.length;
    for (const [option] of above) outcomes[option] = 'elected';
    for (const [option] of atLastSeat) outcomes[option] = atLastSeat.length > seatsLeft ? 'tie' : 'elected';
    return outcomes;
};
