const Moment = require('moment');
const MomentRange = require('moment-range');
const xlsx = require('node-xlsx');

const moment = MomentRange.extendMoment(Moment);

const core = require('./core');
const errors = require('./errors');
const constants = require('./constants');
const helpers = require('./helpers');
const { Plenary, Attendance, Application } = require('../models');
const { Sequelize } = require('./sequelize');

// A sheet name holds at most 31 characters and none of \ / ? * [ ] :
const toSheetName = (name) =>
    name
        .replaceAll(/[\\/?*[\]:]/g, '-')
        .slice(0, 31)
        .trim();

// The average of the numbers, 0 if there are none.
const average = (numbers) =>
    numbers.length > 0 ? numbers.reduce((acc, val) => acc + val, 0) / numbers.length : 0;

exports.findPlenary = async (req, res, next) => {
    if (!helpers.isNumber(req.params.plenary_id)) {
        return errors.makeBadRequestError(res, 'The plenary ID is invalid.');
    }

    // Only a plenary of the event in the URL.
    const plenary = await Plenary.findOne({
        where: { id: Number(req.params.plenary_id), event_id: req.event.id },
    });
    if (!plenary) {
        return errors.makeNotFoundError(res, 'Plenary is not found.');
    }

    req.plenary = plenary;
    return next();
};

exports.listAllPlenaries = async (req, res) => {
    if (!req.permissions.see_plenaries) {
        return errors.makeForbiddenError(res, 'You cannot manage plenaries.');
    }

    const plenaries = await Plenary.findAll({
        where: { event_id: req.event.id },
        // By ID for rows that were created in the same millisecond.
        order: [
            ['created_at', 'ASC'],
            ['id', 'ASC'],
        ],
    });
    return res.json({
        success: true,
        data: plenaries,
    });
};

exports.createPlenary = async (req, res) => {
    if (!req.permissions.manage_plenaries) {
        return errors.makeForbiddenError(res, 'You cannot manage plenaries.');
    }

    // Only the fields of the plenary form are saved, anything else in the request is ignored.
    req.body = helpers.whitelistObject(req.body, constants.PLENARY_FORM_FIELDS);
    req.body.event_id = req.event.id;

    const newPlenary = await Plenary.create(req.body);

    return res.json({
        success: true,
        data: newPlenary,
    });
};

exports.editPlenary = async (req, res) => {
    if (!req.permissions.manage_plenaries) {
        return errors.makeForbiddenError(res, 'You cannot manage plenaries.');
    }

    // Only the fields of the plenary form are saved, anything else in the request is ignored.
    req.body = helpers.whitelistObject(req.body, constants.PLENARY_FORM_FIELDS);
    // returning: the answer has the values as they were stored, not as they were sent.
    await req.plenary.update(req.body, {
        returning: true,
        fields: helpers.changedFields(req.plenary, req.body, constants.PERIOD_FIELDS),
    });

    return res.json({
        success: true,
        data: req.plenary,
    });
};

exports.findPlenaryWithAttendances = async (req, res) => {
    if (!req.permissions.see_plenaries) {
        return errors.makeForbiddenError(res, 'You cannot see this plenary.');
    }

    if (!helpers.isNumber(req.params.plenary_id)) {
        return errors.makeBadRequestError(res, 'The plenary ID is invalid.');
    }

    // Preloading values.
    const plenary = await Plenary.findOne({
        where: { id: Number(req.params.plenary_id), event_id: req.event.id },
        include: [
            {
                model: Attendance,
                include: [
                    {
                        model: Application,
                        attributes: constants.ALLOWED_PLENARY_ATTENDANCE_FIELDS,
                    },
                ],
            },
        ],
        order: [
            ['created_at', 'ASC'],
            [Attendance, 'starts', 'DESC'],
        ],
    });
    if (!plenary) {
        return errors.makeNotFoundError(res, 'Plenary is not found.');
    }

    return res.json({
        success: true,
        data: plenary,
    });
};

exports.listPlenariesStats = async (req, res) => {
    if (!req.permissions.see_plenaries) {
        return errors.makeForbiddenError(res, 'You cannot see stats.');
    }

    const plenaries = await Plenary.findAll({
        where: { event_id: req.event.id },
        order: [
            ['starts', 'ASC'],
            [Attendance, 'starts', 'ASC'],
        ],
        include: [Attendance],
    });

    // The statistics are about those who can be marked as attending: delegates and envoys
    // whose application is accepted and not cancelled.
    const applications = await Application.findAll({
        where: {
            event_id: req.event.id,
            participant_type: { [Sequelize.Op.in]: ['delegate', 'envoy'] },
            status: 'accepted',
            cancelled: false,
        },
        order: [['id', 'ASC']],
        attributes: constants.ALLOWED_PLENARY_ATTENDANCE_FIELDS,
    });

    // Everybody who was marked at a plenary, also if their participant type has changed since.
    const attendeeIds = plenaries.flatMap((plenary) =>
        plenary.attendances.map((attendance) => attendance.application_id),
    );
    const attendees = await Application.findAll({
        where: { event_id: req.event.id, id: { [Sequelize.Op.in]: attendeeIds } },
        attributes: constants.ALLOWED_PLENARY_ATTENDANCE_FIELDS,
    });

    const bodies = await core.getBodies(req);

    // First sheet with general status with all the info.
    const firstSheet = {
        name: 'Stats (general)',
        data: [
            // headers
            [
                'Application ID',
                'First and last name',
                'Body name',
                ...plenaries.map((plenary) => `${plenary.name} (seconds)`),
                ...plenaries.map((plenary) => `${plenary.name} (%)`),
                'Total percent',
            ],
            // the actual data
            ...applications.map((application) => {
                // calculating how much time in total this participant has attended
                // for each plenary, in seconds
                const plenariesAttendanceInSeconds = plenaries.map((plenary) => {
                    return plenary.attendances
                        .filter((a) => a.application_id === application.id)
                        .map((attendance) => helpers.calculateTimeForPlenary(attendance, plenary))
                        .reduce((acc, val) => acc + val, 0);
                });

                // same, but in percents
                const plenariesAttendanceInPercents = plenariesAttendanceInSeconds.map(
                    (attendanceLength, index) => {
                        // we need the plenary...
                        const plenary = plenaries[index];

                        // and its total plenary duration in seconds
                        return (attendanceLength / plenary.duration) * 100;
                    },
                );

                // aaaand the average percent
                const avgPercentPerApplication = average(plenariesAttendanceInPercents);

                return [
                    application.id,
                    application.first_name + ' ' + application.last_name,
                    application.body_name,
                    ...plenariesAttendanceInSeconds.map((attendance) => attendance.toFixed(2)),
                    ...plenariesAttendanceInPercents.map(
                        (attendance) => attendance.toFixed(2) + '%',
                    ),
                    avgPercentPerApplication.toFixed(2) + '%',
                ];
            }),
        ],
    };

    // Second sheet with all the locals and their stats
    const bodiesSheet = {
        name: 'Stats (bodies)',
        data: [
            // headers
            [
                'Body ID',
                'Body code',
                'Body name',
                'Body type',
                'Amount of delegates/envoys',
                'Average attendance %',
                'Delegate/envoy 1 %',
                'Delegate/envoy 2 %',
                'Delegate/envoy 3 %',
            ],
            // the actual data
            ...bodies
                .filter((body) => ['antenna', 'contact antenna'].includes(body.type))
                .map((body) => {
                    // Getting applications for body.
                    const applicationsForBody = applications.filter((a) => a.body_id === body.id);

                    // Calculating avg% of visiting for each local.
                    const applicationsAttendances = applicationsForBody.map((application) => {
                        // Calculate avg% per each plenary per each delegate/envoy,
                        // then calculating avg% for all of them to display the avg% per local.
                        return average(
                            plenaries.map((plenary) => {
                                const plenaryAttendancesForBody = plenary.attendances.filter(
                                    (a) => a.application_id === application.id,
                                );

                                // Return array of avg% per each plenary.
                                return (
                                    (plenaryAttendancesForBody
                                        .map((attendance) =>
                                            helpers.calculateTimeForPlenary(attendance, plenary),
                                        )
                                        .reduce((acc, val) => acc + val, 0) *
                                        100) /
                                    plenary.duration
                                );
                            }),
                        );
                    });

                    // Calculating avg% of the whole body.
                    const totalAverageAttendance = average(applicationsAttendances);

                    return [
                        body.id,
                        body.code,
                        body.name,
                        body.type,
                        applicationsForBody.length,
                        totalAverageAttendance.toFixed(2) + '%',
                        ...applicationsAttendances.map((attendance) => attendance.toFixed(2) + '%'),
                    ];
                }),
        ],
    };

    const plenariesSheets = plenaries.map((plenary, index) => {
        return {
            // The number prevents duplicate sheets when there's 2 plenaries with the same name.
            name: toSheetName(`${index + 1} - ${plenary.name}`),
            data: [
                ['Name', plenary.name],
                ['Starts at', helpers.beautify(plenary.starts)],
                ['Ends at', helpers.beautify(plenary.ends)],
                ['Duration in seconds', plenary.duration.toFixed(2)],
                [], // an empty line,
                // headers
                [
                    'Application ID',
                    'First and last name',
                    'Body name',
                    'Starts',
                    'Ends',
                    'Time in seconds',
                    'Time in percent',
                ],
                // attendances data
                ...plenary.attendances.map((attendance) => {
                    const attendanceDuration = helpers.calculateTimeForPlenary(attendance, plenary);
                    const application = attendees.find((a) => a.id === attendance.application_id);

                    return [
                        application.id,
                        application.first_name + ' ' + application.last_name,
                        application.body_name,
                        helpers.beautify(attendance.starts),
                        helpers.beautify(attendance.ends),
                        attendanceDuration.toFixed(2),
                        ((attendanceDuration / plenary.duration) * 100).toFixed(2) + '%',
                    ];
                }),
            ],
        };
    });

    const resultBuffer = xlsx.build([firstSheet, bodiesSheet, ...plenariesSheets]);

    res.setHeader(
        'Content-type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-disposition', 'attachment; filename=plenary.xlsx');

    return res.send(resultBuffer);
};

exports.markPlenaryAttendance = async (req, res) => {
    if (!req.permissions.mark_attendance) {
        return errors.makeForbiddenError(res, 'You cannot manage plenaries.');
    }

    if (moment().isAfter(req.plenary.ends)) {
        return errors.makeForbiddenError(
            res,
            'The plenary is over already, cannot mark any more members.',
        );
    }

    const whereClause = {
        event_id: req.event.id,
    };

    if (helpers.isNumber(req.body.application_id)) {
        whereClause.id = Number(req.body.application_id);
    } else {
        whereClause.statutory_id = String(req.body.application_id);
    }

    // First, fetch application.
    const found = await Application.findOne({
        where: whereClause,
        attributes: [...constants.ALLOWED_PLENARY_ATTENDANCE_FIELDS, 'status', 'cancelled'],
    });

    if (!found) {
        return errors.makeNotFoundError(res, 'The application is not found.');
    }

    // Only delegates and envoys (of CAs) are allowed.
    if (!['delegate', 'envoy'].includes(found.participant_type)) {
        return errors.makeForbiddenError(res, 'The applicant is not a delegate or envoy.');
    }

    // Who takes part: the application is accepted and not cancelled.
    if (found.status !== 'accepted' || found.cancelled) {
        return errors.makeForbiddenError(
            res,
            'The application is not accepted, or it is cancelled.',
        );
    }

    const application = helpers.whitelistObject(
        found.toJSON(),
        constants.ALLOWED_PLENARY_ATTENDANCE_FIELDS,
    );

    // Second, there can be 2 cases:
    // 1) there is the attendance for this user where ends = null, if so, updating it (marking user as left)
    // 2) there's no attendance where ends = null (either there are no attendances at all or
    // there are a few where ends != null), if so, creating a new with start = current time.
    let attendance = await Attendance.findOne({
        where: {
            ends: null,
            plenary_id: req.plenary.id,
            application_id: application.id,
        },
    });

    if (attendance) {
        // case 1.
        await attendance.update({ ends: new Date() });
    } else {
        // case 2. A member has at most one open attendance at a plenary (a unique index): when
        // another mark of the same member opened one at the same moment, nothing is added and
        // this mark answers with that attendance (or with it closed, when a third mark closed
        // it in the meantime).
        const ofThisMember = {
            application_id: application.id,
            plenary_id: req.plenary.id,
        };
        await Attendance.bulkCreate([{ ...ofThisMember, ends: null, starts: new Date() }], {
            ignoreDuplicates: true,
        });
        attendance = await Attendance.findOne({
            where: ofThisMember,
            order: [
                ['ends', 'DESC NULLS FIRST'],
                ['id', 'DESC'],
            ],
        });
    }

    const attendanceToReturn = attendance.toJSON();
    attendanceToReturn.application = application;

    return res.json({
        success: true,
        data: attendanceToReturn,
    });
};
