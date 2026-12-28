const moment = require('moment');
const errors = require('./errors');
const merge = require('./merge');
const constants = require('./constants');
const helpers = require('./helpers');
const schedule = require('./schedule');
const { Application, Event, Season } = require('../models');
const { Sequelize, sequelize } = require('./sequelize');
const core = require('./core');
const mailer = require('./mailer');
const config = require('../config');

// Fields that can't be set through the generic event create and edit.
// The application period and the open call have their own endpoints,
// and the participant counters and the timestamps are maintained by the system.
const BLOCKED_EVENT_FIELDS = [
    'id',
    'created_at',
    'updated_at',
    'image',
    'status',
    'deleted',
    'published',
    'application_starts',
    'application_ends',
    'open_call',
    'accepted_participants',
    'available_spots',
    'application_status',
    'current_publication',
    'has_own_application_period'
];

const removeBlockedFields = (data) => {
    for (const field of BLOCKED_EVENT_FIELDS) {
        delete data[field];
    }
};

const findSeasons = async () => {
    const seasons = await Season.findAll();
    return { seasons, seasonOf: (event) => seasons.find((season) => season.year === event.season) || null };
};

const findSeason = (event) => Season.findOne({ where: { year: event.season } });

// A Summer University as its organizers and SUCT get it: every field, with `published` as SUCT
// prepared it and `current_publication` as others see it now.
const eventForStaff = (event, season) => ({ ...event.toJSON(), ...schedule.scheduledFields(event, season) });

// A Summer University as everybody else gets it: the fields of its current publication.
const eventForPublic = (event, season) => {
    const data = eventForStaff(event, season);
    const fields = data.current_publication === 'full' ? constants.EVENT_FULL_FIELDS : constants.EVENT_MINIMAL_FIELDS;
    return helpers.whitelistObject({ ...data, published: data.current_publication }, fields);
};

// The conditions that leave out what the seasons do not show yet.
const releasedConditions = (seasons, publication) => {
    const years = schedule.unreleasedYears(seasons, publication);
    return years.length === 0
        ? []
        : [{ season: { [Sequelize.Op.or]: [{ [Sequelize.Op.notIn]: years }, { [Sequelize.Op.is]: null }] } }];
};

exports.listEvents = async (req, res) => {
    const queryError = helpers.validateListQuery(req.query);
    if (queryError) {
        return errors.makeValidationError(res, queryError);
    }

    // Get default query obj.
    const defaultQueryObj = helpers.getDefaultQuery(req);
    const { seasons, seasonOf } = await findSeasons();

    // Applying custom filter: deleted = false, published != none and released by the season.
    const queryObj = merge(defaultQueryObj, {
        where: {
            deleted: false,
            published: { [Sequelize.Op.not]: 'none' }
        }
    });
    queryObj.where[Sequelize.Op.and].push(...releasedConditions(seasons, 'minimal'));

    const events = (await Event.findAll(queryObj)).map((event) => eventForPublic(event, seasonOf(event)));
    const statuses = req.query.application_status ? [].concat(req.query.application_status) : null;

    return res.json({
        success: true,
        data: events.filter((event) => !statuses || statuses.includes(event.application_status)),
        meta: {
            offset: queryObj.offset,
            limit: queryObj.limit
        }
    });
};

exports.listMostRecentEvents = async (req, res) => {
    const queryError = helpers.validateListQuery(req.query);
    if (queryError) {
        return errors.makeValidationError(res, queryError);
    }

    const { seasons } = await findSeasons();
    const queryObj = {
        where: {
            deleted: false,
            published: 'full',
            [Sequelize.Op.and]: releasedConditions(seasons, 'full')
        },
        group: 'organizing_bodies',
        attributes: [
            'organizing_bodies',
            [Sequelize.fn('MAX', Sequelize.col('ends')), 'latest_event']
        ]
    };

    if (req.query.ends) queryObj.where[Sequelize.Op.and].push({ ends: { [Sequelize.Op.lte]: moment(req.query.ends, 'YYYY-MM-DD').endOf('day').toDate() } });

    const events = await Event.findAll(queryObj);

    return res.json({
        success: true,
        data: events
    });
};

const BOARDVIEW_EVENT_FIELDS = [
    ...constants.EVENT_MINIMAL_FIELDS.filter((field) => field !== 'application_status'),
    'questions'
];

// All applications for bodies, including events.
exports.listBodyApplications = async (req, res) => {
    const bodyId = Number(req.params.body_id);
    if (Number.isNaN(bodyId)) {
        return errors.makeBadRequestError(res, 'bodyId is not a number.');
    }

    // Only visible to board members and admins
    if (!req.permissions.see_boardview.global && !req.permissions.see_boardview[bodyId]) {
        return errors.makeForbiddenError(res, 'You are not allowed to see this');
    }

    // A board needs to know which event an application is for and its questions (to read
    // the answers), not its internal fields. application_status is left out: it is
    // computed from the application period and the season, which this list does not load.
    const applications = await Application.findAll({
        where: { body_id: bodyId },
        include: [{ model: Event, attributes: BOARDVIEW_EVENT_FIELDS }]
    });
    const { seasonOf } = await findSeasons();
    for (const { event } of applications) {
        event.setDataValue('published', schedule.currentPublication(event, seasonOf(event)));
    }

    return res.json({
        success: true,
        data: applications,
    });
};

// Returns all events the user is organizer on
exports.listUserOrganizedEvents = async (req, res) => {
    const queryError = helpers.validateListQuery(req.query);
    if (queryError) {
        return errors.makeValidationError(res, queryError);
    }

    const defaultQueryObj = helpers.getDefaultQuery(req);
    const queryObj = merge(defaultQueryObj, {
        where: {
            deleted: false,
            organizers: { [Sequelize.Op.contains]: [{ user_id: req.user.id }] }
        }
    });

    const [events, { seasonOf }] = await Promise.all([Event.findAll(queryObj), findSeasons()]);

    return res.json({
        success: true,
        data: events.map((event) => eventForStaff(event, seasonOf(event))),
    });
};

// List all the event where the user is participant at.
exports.listUserAppliedEvents = async (req, res) => {
    const queryError = helpers.validateListQuery(req.query);
    if (queryError) {
        return errors.makeValidationError(res, queryError);
    }

    const defaultQueryObj = helpers.getDefaultQuery(req);
    const queryObj = merge(defaultQueryObj, {
        where: {
            deleted: false,
            '$applications.user_id$': req.user.id
        },
        // The last three are not part of the answer: application_status is computed from them.
        attributes: [...constants.EVENT_MINIMAL_FIELDS.filter((field) => field !== 'application_status'), 'application_starts', 'application_ends', 'open_call'],
        subQuery: false,
        include: [{
            model: Application,
            attributes: ['user_id', 'status'], // pass along user_id, as well as the status of the application
            required: true
        }]
    });

    // The subQuery: false line is super important as if we'll remove it,
    // the query will fail with `missing FROM-clause entry for table "applications"`
    // error. It's a regression bug in Sequelize, more info
    // here: https://github.com/sequelize/sequelize/issues/9869

    const [events, { seasonOf }] = await Promise.all([Event.findAll(queryObj), findSeasons()]);

    return res.json({
        success: true,
        // TODO: check if these fields are enough or too much
        data: events.map((event) => helpers.whitelistObject({
            ...eventForStaff(event, seasonOf(event)),
            published: schedule.currentPublication(event, seasonOf(event))
        }, [...constants.EVENT_MINIMAL_FIELDS, 'applications'])),
    });
};

exports.listApprovableEvents = async (req, res) => {
    const allowedEventTypes = Object.keys(req.permissions.approve_summeruniversity)
        .filter((key) => req.permissions.approve_summeruniversity[key]);

    const [events, { seasonOf }] = await Promise.all([
        Event.findAll({
            where: {
                deleted: false,
                type: { [Sequelize.Op.in]: allowedEventTypes }
            }
        }),
        findSeasons()
    ]);

    return res.json({
        success: true,
        data: events.map((event) => eventForStaff(event, seasonOf(event))),
    });
};

const MAX_ORGANIZERS = 50;

// Whether the user may manage Summer Universities of all the given types (e.g. the old and the new type).
const canManageTypes = (permissions, types) => types
    .filter(Boolean)
    .every((type) => permissions.manage_summeruniversity[type] === true);

// The active season, which new events belong to by default.
const getActiveSeason = () => Season.findOne({ where: { active: true } });

const asArray = (value) => (Array.isArray(value) ? value : []);

// Every organizing body appoints a main organizer; the other tasks are appointed once.
// Returns an error message for the user, or null if every role is filled.
const checkRoles = (organizers, organizingBodies) => {
    const required = [
        ['main_coordinator', 'main organiser', Math.max(organizingBodies.length, 1)],
        ['content_manager', 'content manager', 1],
        ['treasurer', 'treasurer', 1],
        ['incoming_responsible', 'incoming responsible', 1]
    ];
    const missing = required
        .filter(([role, , count]) => organizers.filter((organizer) => organizer.role === role).length < count)
        .map(([, name, count]) => `${count} ${name}${count > 1 ? 's' : ''}`);

    return missing.length > 0
        ? `These organisers are missing: at least ${missing.join(', ')}. There should be a main organiser for every organising body.`
        : null;
};

// Organizers have to be members of one of the organizing or cooperation bodies.
// Only organizers that aren't in `existingOrganizers` are checked, so events created
// before this rule can still be edited. People who can manage this event type may add anyone.
// Returns an error message for the user, or null if the organizers are fine.
async function checkOrganizers({ organizers, organizingBodies, cooperation, existingOrganizers = [], canManage }) {
    const isValidOrganizer = (organizer) => typeof organizer === 'object'
        && organizer !== null
        && Number.isSafeInteger(organizer.user_id)
        && organizer.user_id > 0;
    if (!organizers.every(isValidOrganizer)) {
        return 'Every organizer should have a valid user_id.';
    }

    const userIds = organizers.map((organizer) => organizer.user_id);
    if (new Set(userIds).size !== userIds.length) {
        return 'Organizers should not be listed twice.';
    }

    if (organizers.length > MAX_ORGANIZERS) {
        return `A Summer University can have at most ${MAX_ORGANIZERS} organizers.`;
    }

    if (canManage) {
        return null;
    }

    const rolesError = checkRoles(organizers, organizingBodies);
    if (rolesError) {
        return rolesError;
    }

    const existingIds = existingOrganizers.map((organizer) => organizer.user_id);
    const newOrganizers = organizers.filter((organizer) => !existingIds.includes(organizer.user_id));
    if (newOrganizers.length === 0) {
        return null;
    }

    const bodyIds = [...organizingBodies, ...cooperation].filter(Boolean).map((body) => body.body_id);
    const adminToken = await core.getAdminToken();
    const fetched = await Promise.all(newOrganizers.map((organizer) => core.fetchUser(organizer, adminToken)));
    const outside = fetched.filter((organizer) => !organizer.body_ids.some((id) => bodyIds.includes(id)));

    if (outside.length === 0) {
        return null;
    }

    const ids = outside.map((organizer) => organizer.user_id).join(', ');
    return `Organizers should be members of one of the organizing or cooperation bodies (user ID ${ids}).`;
}

// The type can only be chosen by holders of edit:su_type: on create, anything but the
// default type, and on edit, any value other than the stored type.
const DEFAULT_TYPE = 'regular';
const changesType = (newType, currentType) => typeof newType !== 'undefined' && newType !== currentType;

// The fee is free for the organizers until the Summer University is submitted. After that,
// changing it needs edit:su_fee. The stored fee is a DECIMAL string, so compare as numbers.
const changesFee = (newFee, currentFee) => typeof newFee !== 'undefined' && Number(newFee) !== Number(currentFee);

// The type and the fee are validated before their permissions are checked, so a value that
// is not valid answers 422 (as the model would) whoever sends it.
const validateTypeAndFee = async (data) => {
    const fields = ['type', 'fee'].filter((field) => typeof data[field] !== 'undefined');
    if (fields.length > 0) {
        await Event.build(Object.fromEntries(fields.map((field) => [field, data[field]]))).validate({ fields });
    }
};

// Fetches the names of the bodies in `bodies` from core. Bodies core does not know or does
// not show (deleted ones) are listed in `missing` instead of failing the request. Malformed
// entries (null among them) are kept as they are, for the Event model to refuse.
async function fetchBodies(bodies, token) {
    const fetched = await Promise.all(bodies.map((body) => core.fetchBody(body, token)));
    const missing = bodies.filter((body, index) => body !== null && fetched[index] === null).map((body) => body.body_id);
    return { bodies: fetched, missing };
}

const missingBodiesMessage = (ids) => `These bodies do not exist: ${ids.join(', ')}.`;

// Replaces the bodies in the given fields of `target` (the new event or the edit) with the
// ones fetched from core. Returns the validation errors for bodies that do not exist, or null.
async function resolveBodies(target, fields, token) {
    const bodyErrors = {};
    for (const field of fields) {
        if (Array.isArray(target[field])) {
            const { bodies, missing } = await fetchBodies(target[field], token);
            target[field] = bodies;
            if (missing.length > 0) {
                bodyErrors[field] = [missingBodiesMessage(missing)];
            }
        }
    }

    return Object.keys(bodyErrors).length > 0 ? bodyErrors : null;
}

const BODY_FIELDS = ['organizing_bodies', 'cooperation'];

const makeOrganizersError = (res, message) => helpers.makeFieldError(res, 'organizers', message);

exports.addEvent = async (req, res) => {
    if (!req.permissions.create_summeruniversity) {
        return errors.makeForbiddenError(res, 'You are not allowed to create summer university events.');
    }

    // Make sure the user doesn't insert malicious stuff
    const data = req.body;
    removeBlockedFields(data);

    data.status = 'first submission';

    await validateTypeAndFee(data);
    if (changesType(data.type, DEFAULT_TYPE) && !req.permissions.edit_su_type) {
        return errors.makeForbiddenError(res, 'You are not allowed to set the type of this Summer University.');
    }

    const event = new Event(data);
    const activeSeason = await getActiveSeason();
    const canManage = canManageTypes(req.permissions, [event.type]);

    // Managers can submit a Summer University at any time.
    if (!canManage && !schedule.isSubmissionOpen(activeSeason)) {
        return errors.makeForbiddenError(res, 'Summer Universities cannot be submitted at the moment: the submission is not open.');
    }

    // Only managers can choose the season, other events get the active one.
    if (!event.season || !canManage) {
        event.season = activeSeason ? activeSeason.year : null;
    }

    // we'll catch these on validation inside the Event model.
    if (Array.isArray(event.organizers)) {
        if (!event.organizers.some((org) => org && org.user_id === req.user.id)) {
            return errors.makeForbiddenError(res, 'User creating the event should be one of the organizers.');
        }
    }

    // Malformed bodies are caught by the Event model validation; unknown ones here.
    const bodyErrors = await resolveBodies(event, BODY_FIELDS, req.headers['x-auth-token']);
    if (bodyErrors) {
        return helpers.makeFieldErrors(res, bodyErrors);
    }

    if (Array.isArray(event.organizers)) {
        const organizersError = await checkOrganizers({
            organizers: event.organizers,
            organizingBodies: asArray(event.organizing_bodies),
            cooperation: asArray(event.cooperation),
            canManage
        });
        if (organizersError) {
            return makeOrganizersError(res, organizersError);
        }
    }

    await sequelize.transaction(async (t) => {
        // Creating the event in a transaction, so if mail sending fails, the update would be reverted.
        await event.save({ transaction: t });

        const adminToken = await core.getAdminToken();
        const organizers = await Promise.all(event.organizers.map((organizer) =>
            core.fetchUser(organizer, adminToken)));

        // Sending the mail to a user.
        await mailer.sendMail({
            to: organizers.map((organizer) => organizer.notification_email),
            subject: 'The event was created',
            template: 'summeruniversity_event_created.html',
            parameters: {
                event
            }
        });

        await mailer.sendMail({
            to: config.new_event_notifications,
            subject: 'A new event was submitted.',
            template: 'summeruniversity_submitted.html',
            parameters: {
                event
            }
        });
    });

    return res.status(201).json({
        success: true,
        message: 'Event successfully created',
        data: eventForStaff(event, await findSeason(event)),
    });
};

exports.eventDetails = async (req, res) => {
    if (!req.permissions.see_summeruniversity) {
        return errors.makeForbiddenError(res, 'You cannot see this event.');
    }

    // Some fields shouldn't be public and only should be displayed to EQAC/CD/admins/organizers.
    const isStaff = helpers.isOrganizer(req.event, req.user)
        || req.permissions.manage_summeruniversity[req.event.type]
        || req.permissions.approve_summeruniversity[req.event.type];

    return res.json({
        success: true,
        data: isStaff ? eventForStaff(req.event, req.season) : eventForPublic(req.event, req.season),
        permissions: req.permissions
    });
};

// The status an event gets when its organizers save it.
const SUBMITTED_STATUS = {
    'first draft': 'first submission',
    'first approval': 'second submission',
    'second draft': 'second submission'
};

exports.editEvent = async (req, res) => {
    // If user can't edit anything, return error right away
    if (!req.permissions.edit_summeruniversity) {
        return errors.makeForbiddenError(res, 'You cannot edit this event');
    }

    const data = req.body;
    const event = req.event;
    const oldStatus = event.status;

    removeBlockedFields(data);

    // Only managers can change the season.
    if (!data.season || !canManageTypes(req.permissions, [event.type, data.type])) {
        delete data.season;
    }

    if (Object.keys(data).length === 0) {
        return errors.makeValidationError(res, 'No valid field changes requested');
    }

    await validateTypeAndFee(data);
    if (changesType(data.type, event.type) && !req.permissions.edit_su_type) {
        return errors.makeForbiddenError(res, 'You are not allowed to change the type of this Summer University.');
    }

    if (event.status !== 'first draft' && changesFee(data.fee, event.fee) && !req.permissions.edit_su_fee) {
        return errors.makeForbiddenError(res, 'You are not allowed to change the fee of this Summer University.');
    }

    // Malformed bodies are caught by the Event model validation; unknown ones here.
    const bodyErrors = await resolveBodies(data, BODY_FIELDS, req.headers['x-auth-token']);
    if (bodyErrors) {
        return helpers.makeFieldErrors(res, bodyErrors);
    }

    // Other organizing bodies need other main organisers.
    if (Array.isArray(data.organizers) || Array.isArray(data.organizing_bodies)) {
        const organizingBodies = Array.isArray(data.organizing_bodies) ? data.organizing_bodies : event.organizing_bodies;
        const cooperation = Array.isArray(data.cooperation) ? data.cooperation : event.cooperation;
        const organizersError = await checkOrganizers({
            organizers: Array.isArray(data.organizers) ? data.organizers : event.organizers,
            organizingBodies: asArray(organizingBodies),
            cooperation: asArray(cooperation),
            existingOrganizers: event.organizers,
            // When the type changes, the override needs both the old and the new type.
            canManage: canManageTypes(req.permissions, [event.type, data.type])
        });
        if (organizersError) {
            return makeOrganizersError(res, organizersError);
        }
    }

    // Organizers submit their event by saving it. When SUCT changes something in it, it stays
    // where it is: the organizers may still be working on it. That is also so when SUCT is listed
    // as organizer; it can submit the event by changing its status.
    const isSubmitting = oldStatus in SUBMITTED_STATUS
        && helpers.isOrganizer(event, req.user)
        && !canManageTypes(req.permissions, [event.type])
        && schedule.isEditingOpen(event, req.season);
    if (isSubmitting) {
        data.status = SUBMITTED_STATUS[oldStatus];
    }

    await sequelize.transaction(async (t) => {
        // Updating the event in a transaction, so if mail sending fails, the update would be reverted.
        await event.update(data, { transaction: t });

        const adminToken = await core.getAdminToken();
        const organizers = Array.isArray(data.organizers) ? data.organizers : event.organizers;
        data.organizers = await Promise.all(organizers.map((organizer) =>
            core.fetchUser(organizer, adminToken)));

        // Sending the mail to a user.
        await mailer.sendMail({
            to: data.organizers.map((organizer) => organizer.notification_email),
            subject: 'The event was updated',
            template: 'summeruniversity_event_updated.html',
            parameters: {
                event
            }
        });

        if (isSubmitting) {
            await mailer.sendMail({
                to: config.new_event_notifications,
                subject: 'A event was submitted.',
                template: 'summeruniversity_submitted.html',
                parameters: {
                    event
                }
            });
        }
    });

    // Answer with what was stored: a value sent as a string ("25") is an integer in the database.
    await event.reload();

    return res.json({
        success: true,
        data: eventForStaff(event, await findSeason(event))
    });
};

exports.deleteEvent = async (req, res) => {
    if (!req.permissions.delete_summeruniversity) {
        return errors.makeForbiddenError(res, 'You are not permitted to delete this event.');
    }

    // Deletion is only setting the 'deleted' field to true.
    await req.event.update({ deleted: true });

    return res.json({
        success: true,
        message: 'Event successfully deleted',
    });
};

const EVENT_STATUSES = ['first draft', 'first submission', 'first approval', 'second draft', 'second submission', 'second approval'];

exports.setApprovalStatus = async (req, res) => {
    if (!EVENT_STATUSES.includes(req.body.status)) {
        return errors.makeValidationError(res, `The status should be one of: ${EVENT_STATUSES.join(', ')}.`);
    }

    if (!req.permissions.change_status[req.body.status.replace(' ', '_')]) {
        return errors.makeForbiddenError(res, 'You are not allowed to change status.');
    }

    const oldStatus = req.event.status;

    await sequelize.transaction(async (t) => {
        const event = req.event;
        const adminToken = await core.getAdminToken();
        event.organizers = await Promise.all(event.organizers.map((organizer) =>
            core.fetchUser(organizer, adminToken)));

        // Moving back from an approval to the submission stage also unpublishes the event.
        const isRegression = (oldStatus === 'first approval' && req.body.status === 'first submission')
            || (oldStatus === 'second approval' && req.body.status === 'second submission');
        const changes = isRegression
            ? { status: req.body.status, published: 'none' }
            : { status: req.body.status };

        await req.event.update(changes, { transaction: t });

        // Send the mail to all organizers.
        await mailer.sendMail({
            to: event.organizers.map((organizer) => organizer.notification_email),
            subject: 'Your event\'s status was changed',
            template: 'summeruniversity_status_changed.html',
            parameters: {
                event: req.event,
                old_status: oldStatus
            }
        });

        if (['first submission', 'second submission'].includes(req.event.status)) {
            await mailer.sendMail({
                to: config.new_event_notifications,
                subject: 'A new event was submitted.',
                template: 'summeruniversity_submitted.html',
                parameters: {
                    event: req.event
                }
            });
        }
    });

    return res.json({
        success: true,
        message: 'Successfully changed approval status',
    });
};

exports.setPublished = async (req, res) => {
    if (!req.permissions.manage_summeruniversity[req.event.type]) {
        return errors.makeForbiddenError(res, 'You are not allowed to set the publication.');
    }

    if (!['none', 'minimal', 'full'].includes(req.body.published)) {
        return errors.makeBadRequestError(res, 'The wanted event publication status is not valid.');
    }

    if (['first draft', 'first submission'].includes(req.event.status) && req.body.published === 'minimal') {
        return errors.makeForbiddenError(res, 'This event status does not allow a minimal publication');
    }

    if (req.event.status !== 'second approval' && req.body.published === 'full') {
        return errors.makeForbiddenError(res, 'This event status does not allow a full publication');
    }

    await req.event.update({ published: req.body.published });

    return res.json({
        success: true,
        message: 'Successfully changed publication status',
        data: eventForStaff(req.event, req.season)
    });
};

exports.setApplicationPeriod = async (req, res) => {
    if (!req.permissions.manage_summeruniversity[req.event.type]) {
        return errors.makeForbiddenError(res, 'You are not allowed to set the application period.');
    }

    if (req.event.published !== 'full') {
        return errors.makeForbiddenError(res, 'This event status does not allow changing the application period');
    }

    const applicationStarts = typeof req.body.application_starts === 'undefined'
        ? new Date()
        : req.body.application_starts;

    // Without a period of its own (both null), the period of the season applies.
    const event = await req.event.update({
        application_starts: applicationStarts,
        application_ends: req.body.application_ends
    });

    return res.json({
        success: true,
        message: 'Successfully changed application period',
        data: eventForStaff(event, req.season)
    });
};

exports.setOpenCallPeriod = async (req, res) => {
    if (!req.permissions.edit_summeruniversity_open_call) {
        return errors.makeForbiddenError(res, 'You are not allowed to change the open call period.');
    }

    // Closing the call is also possible while the season holds the event back.
    const publication = req.body.open_call === false ? req.event.published : schedule.currentPublication(req.event, req.season);
    if (publication !== 'full') {
        return errors.makeForbiddenError(res, 'This event publication does not allow changing the open call period');
    }

    // Sequelize would read "true" or 1 as true, past the free-spot check below.
    if (typeof req.body.open_call !== 'boolean') {
        return helpers.makeFieldError(res, 'open_call', 'The value should be true or false.');
    }

    // Locked like the application changes that take a spot, so that the call is not opened
    // while an acceptance fills the last spot.
    const answered = await helpers.changeWithLockedEvent(req, res, async (event, t) => {
        if (req.body.open_call === true && schedule.hasStarted(event)) {
            throw new helpers.FieldError('open_call', 'The Summer University has started, so there cannot be an open call any more.');
        }

        const acceptedParticipants = await Application.count({
            where: { event_id: event.id, status: 'accepted', cancelled: false },
            transaction: t
        });

        // Opening the call needs a free spot; without one the call would close again at once.
        // A maximum that is not a number of at least 0 is left to the model validation.
        const maxParticipants = req.body.max_participants || event.max_participants;
        const isFull = maxParticipants !== null && Number(maxParticipants) >= 0 && Number(maxParticipants) <= acceptedParticipants;
        if (req.body.open_call === true && isFull) {
            throw new helpers.FieldError('open_call', `The open call needs a free spot: max_participants should be more than the ${acceptedParticipants} accepted participants.`);
        }

        const changes = req.body.max_participants
            ? { max_participants: req.body.max_participants, open_call: req.body.open_call, accepted_participants: acceptedParticipants }
            : { open_call: req.body.open_call };
        await event.update(changes, { transaction: t });
    });
    if (answered) {
        return undefined;
    }

    return res.json({
        success: true,
        message: 'Successfully changed open call period',
    });
};
