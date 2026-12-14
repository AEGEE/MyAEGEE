const errors = require('./errors');
const helpers = require('./helpers');
const { Application, VoteAuthorisation } = require('../models');

// A delegate can vote in a voting if, when the voting opens, the delegate is confirmed,
// registered on the event, not departed and not cancelled (the "on-event" delegates).
exports.PRESENT_DELEGATE_FILTER = {
    participant_type: 'delegate',
    confirmed: true,
    registered: true,
    departed: false,
    cancelled: false
};

const isPresent = (application) => application.registered && !application.departed;

// The confirmed delegates of each body of the event, present or not.
// Their votes only move to the present delegates of the body with a recorded authorisation.
exports.getDelegatesPerBody = async (eventId, transaction) => {
    const delegates = await Application.findAll({
        where: { event_id: eventId, participant_type: 'delegate', confirmed: true, cancelled: false },
        attributes: ['id', 'body_id', 'body_name', 'registered', 'departed'],
        order: [['body_id', 'ASC'], ['id', 'ASC']],
        transaction
    });

    const bodies = new Map();
    for (const delegate of delegates) {
        if (!bodies.has(delegate.body_id)) {
            bodies.set(delegate.body_id, { body_id: delegate.body_id, body_name: delegate.body_name, delegates: 0, present: 0 });
        }
        const body = bodies.get(delegate.body_id);
        body.delegates += 1;
        if (isPresent(delegate)) body.present += 1;
    }

    return bodies;
};

exports.listAuthorisations = async (req, res) => {
    if (!req.permissions.manage_votings) {
        return errors.makeForbiddenError(res, 'You cannot manage votings.');
    }

    const bodies = await exports.getDelegatesPerBody(req.event.id);
    const authorisations = await VoteAuthorisation.findAll({ where: { event_id: req.event.id } });
    const authorised = new Map(authorisations.map((authorisation) => [authorisation.body_id, authorisation]));

    // Only the bodies that need an authorisation: the ones with a delegate who is not present.
    const data = [...bodies.values()]
        .filter((body) => body.present < body.delegates)
        .map((body) => {
            const authorisation = authorised.get(body.body_id);
            return {
                ...body,
                authorised: Boolean(authorisation),
                confirmed_by: authorisation ? authorisation.confirmed_by : null,
                confirmed_at: authorisation ? authorisation.created_at : null
            };
        });

    return res.json({ success: true, data });
};

exports.findBody = async (req, res, next) => {
    if (!helpers.isNumber(req.params.body_id)) {
        return errors.makeBadRequestError(res, 'The body ID is invalid.');
    }

    if (!req.permissions.manage_votings) {
        return errors.makeForbiddenError(res, 'You cannot manage votings.');
    }

    req.bodyId = Number(req.params.body_id);
    return next();
};

exports.confirmAuthorisation = async (req, res) => {
    const bodies = await exports.getDelegatesPerBody(req.event.id);
    if (!bodies.has(req.bodyId)) {
        return errors.makeNotFoundError(res, 'This body has no confirmed delegates at this event.');
    }

    const [authorisation] = await VoteAuthorisation.findOrCreate({
        where: { event_id: req.event.id, body_id: req.bodyId },
        defaults: { confirmed_by: req.user.id }
    });

    return res.json({ success: true, data: authorisation });
};

exports.withdrawAuthorisation = async (req, res) => {
    const deleted = await VoteAuthorisation.destroy({ where: { event_id: req.event.id, body_id: req.bodyId } });
    if (deleted === 0) {
        return errors.makeNotFoundError(res, 'There is no authorisation recorded for this body.');
    }

    return res.json({ success: true, message: 'Authorisation is withdrawn.' });
};
