// What the dates of a season mean for its Summer Universities. SUCT sets the dates once; from
// then on submissions, editing, publication and applications open and close by themselves.
//
// A season's date that is not set holds nothing back, except the start of the first submission:
// without it nobody but SUCT can submit a Summer University. `season` is null for a Summer
// University without a (known) season, which works like a season without dates.
const isReached = (date) => !date || new Date(date) <= new Date();
const isOver = (date) => Boolean(date) && new Date(date) < new Date();

exports.isSubmissionOpen = (season) => Boolean(season && season.first_submission_starts)
    && isReached(season.first_submission_starts)
    && !isOver(season.first_submission_ends);

// Whether the season's dates allow the organizers to edit their Summer University. What SUCT
// sent back can be changed at any time, and so can the second submission of a Summer University
// that was late for its first one: only what was already submitted is locked by a deadline.
exports.isEditingOpen = (event, season) => {
    switch (event.status) {
    case 'first submission':
        return !season || !isOver(season.first_submission_ends);
    case 'first approval':
        return !season || isReached(season.second_submission_starts);
    case 'second submission':
        return !season || !isOver(season.second_submission_ends);
    case 'second approval':
        return false;
    default: // the drafts
        return true;
    }
};

const isMinimalReleased = (season) => !season || isReached(season.minimal_publication_starts);
const isFullReleased = (season) => isMinimalReleased(season) && (!season || isReached(season.full_publication_starts));

// `published` is what SUCT prepared. This is what others see of it now.
exports.currentPublication = (event, season) => {
    if (event.published === 'none' || !isMinimalReleased(season)) {
        return 'none';
    }

    return event.published === 'full' && isFullReleased(season) ? 'full' : 'minimal';
};

// The years of the seasons of which nothing, or not everything, is shown yet. For list queries.
exports.unreleasedYears = (seasons, publication) => seasons
    .filter((season) => !(publication === 'full' ? isFullReleased(season) : isMinimalReleased(season)))
    .map((season) => season.year);

const hasOwnPeriod = (event) => Boolean(event.application_starts || event.application_ends);

// Applications have to end before the event starts. A period of its own is validated to do so,
// that of the season ends a minute before the start.
const endBeforeStart = (ends, event) => {
    const last = new Date(new Date(event.starts).getTime() - 60 * 1000);
    return ends && new Date(ends) > last ? last : ends;
};

// A Summer University's own application period, or that of its season if it has none.
const applicationPeriod = (event, season) => (hasOwnPeriod(event) || !season
    ? { application_starts: event.application_starts, application_ends: event.application_ends }
    : { application_starts: season.application_period_starts, application_ends: endBeforeStart(season.application_period_ends, event) });

// Applications need the full publication, as the questions are part of it.
const applicationStatus = (event, season) => {
    const { application_starts: starts, application_ends: ends } = applicationPeriod(event, season);
    const isInPeriod = Boolean(starts && ends) && isReached(starts) && !isOver(ends);
    const isOpen = exports.currentPublication(event, season) === 'full' && (isInPeriod || event.open_call === true);

    return isOpen ? 'open' : 'closed';
};

// The fields of a Summer University that follow from its season.
exports.scheduledFields = (event, season) => ({
    ...applicationPeriod(event, season),
    has_own_application_period: hasOwnPeriod(event),
    application_status: applicationStatus(event, season),
    current_publication: exports.currentPublication(event, season)
});
