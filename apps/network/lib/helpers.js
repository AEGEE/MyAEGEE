const moment = require("moment");

const { Sequelize } = require("./sequelize");

// The largest Postgres INTEGER, which is the type of the IDs.
const MAX_ID = 2_147_483_647;
exports.MAX_ID = MAX_ID;

// Figure out if the value is an integer or a string containing only digits, within the ID range
exports.isNumber = (value) => {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 0 && value <= MAX_ID;
  }

  if (typeof value === "string") {
    return /^\d+$/.test(value) && Number(value) <= MAX_ID;
  }

  return false;
};

// A date (2021-01-10) or a full ISO 8601 timestamp with a time zone, such as
// 2021-01-10T16:00:00.000Z. The format check leaves out partial forms (2021, 20210110);
// the strict parse, values that are no real date or time (2021-02-30, T25:00).
const DATE_OR_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2}))?$/;
exports.isDateOrTimestamp = (value) =>
  typeof value === "string" &&
  DATE_OR_TIMESTAMP.test(value) &&
  moment.parseZone(value, moment.ISO_8601, true).isValid();

// The Sequelize validator of an ID column: a whole number, sent as a number or as a
// string of digits, within the column's range. A list or an object is no ID, even one
// that reads as a number ([7] would be stored as 7). One message per value. Sequelize
// runs it for null too, which allowNull decides on.
const WHOLE_NUMBER = /^[-+]?[0-9]+$/;
exports.idValidators = (label, min = 0) => ({
  isId(value) {
    if (value === null || value === undefined) {
      return;
    }

    if (!["number", "string"].includes(typeof value) || !WHOLE_NUMBER.test(String(value))) {
      throw new Error(`${label} should be a number.`);
    }

    if (Number(value) < min || Number(value) > MAX_ID) {
      throw new Error(`${label} should be between ${min} and ${MAX_ID}.`);
    }
  },
});

// The Sequelize validator of an ENUM column. Unlike isIn, which compares the value as a
// string, it refuses a list (["true"] reads as "true", and Postgres refuses it). Null is
// left to allowNull.
exports.oneOf = (values, message) =>
  function isOneOf(value) {
    if (value !== null && value !== undefined && !values.includes(value)) {
      throw new Error(message);
    }
  };

// Gives every text column of a model a validator for a text: without it, Postgres stores `true`
// and 5 as the texts "true" and "5". Called for all models in models/index.js, so a new column
// gets one as well.
exports.addTextValidators = (model) => {
  for (const [field, attribute] of Object.entries(model.rawAttributes)) {
    if (!(attribute.type instanceof Sequelize.STRING || attribute.type instanceof Sequelize.TEXT)) {
      continue;
    }

    const label = field.charAt(0).toUpperCase() + field.slice(1).replaceAll("_", " ");
    attribute.validate = {
      // Null is left to allowNull.
      isText(value) {
        if (value !== null && value !== undefined && typeof value !== "string") {
          throw new Error(`${label} should be a text.`);
        }
      },
      ...attribute.validate,
    };
  }

  model.refreshAttributes();
};

// A JSON object, not a list.
exports.isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// The body of a write request: a JSON object, or none (Express leaves req.body unset),
// which reads as an empty one.
exports.isBodyObject = (body) => body === undefined || exports.isObject(body);

// A setter for a DATEONLY column. Without it, Sequelize turns any input into a date
// through moment's lenient parse first ("1" becomes 2001-01-01). A date or timestamp is
// stored as the day it is written with; anything else stays as sent, for the validator.
exports.dateSetter = (field) =>
  function setDate(value) {
    this.setDataValue(field, exports.isDateOrTimestamp(value) ? value.slice(0, 10) : value);
  };

// A Sequelize validator for a DATEONLY column. Sequelize runs it for null too, which
// allowNull decides on.
exports.dateValidator = (label) =>
  function isDateValue(value) {
    if (value !== null && value !== undefined && !exports.isDateOrTimestamp(value)) {
      throw new Error(`${label} should be a date (YYYY-MM-DD).`);
    }
  };

const SORT_FIELDS = new Set(["id", "body_id", "elected_date", "start_date", "end_date"]);

exports.getSorting = (query) => {
  const result = [["id", "ASC"]];

  if (typeof query.sort === "string" && SORT_FIELDS.has(query.sort)) {
    result[0][0] = query.sort;
  }

  if (typeof query.direction === "string" && ["desc", "asc"].includes(query.direction)) {
    result[0][1] = query.direction;
  }

  return result;
};

// A helper to determine if user has permission.
function hasPermission(permissionsList, combinedPermission) {
  if (!Array.isArray(permissionsList)) {
    return false;
  }

  return permissionsList.some(
    (permission) =>
      permission &&
      typeof permission.combined === "string" &&
      permission.combined.endsWith(combinedPermission),
  );
}

// Viewing boards is granted by the global permission only.
function hasGlobalPermission(permissionsList, combinedPermission) {
  if (!Array.isArray(permissionsList)) {
    return false;
  }

  return permissionsList.some(
    (permission) => permission && permission.combined === combinedPermission,
  );
}

// A helper to get bodies list where I have some permission
// from POST /my_permissions
function getBodiesListFromPermissions(result) {
  if (!Array.isArray(result)) {
    return [];
  }

  return result
    .filter((elt) => elt.body_id)
    .map((elt) => elt.body_id)
    .filter((elt, index, array) => array.indexOf(elt) === index);
}

exports.getPermissions = (user, corePermissions, managePermissions) => {
  const permissions = {
    view_board: hasGlobalPermission(corePermissions, "global:view:board"),
    manage_antenna_criteria: hasPermission(
      corePermissions,
      "global:manage_network:antenna_criteria",
    ),
    manage_netcom_assignment: hasPermission(
      corePermissions,
      "global:manage_network:netcom_assignment",
    ),
    send_mails: hasPermission(corePermissions, "global:manage_network:fulfilment_email"),
    manage_boards: {
      global: hasPermission(corePermissions, "global:manage_network:boards"),
    },
  };

  const manageBoardsList = getBodiesListFromPermissions(managePermissions);
  const userBodies = user && Array.isArray(user.bodies) ? user.bodies : [];
  for (const body of userBodies) {
    permissions.manage_boards[body.id] = manageBoardsList.includes(body.id);
  }

  permissions.antenna_criteria = {
    communication: hasPermission(corePermissions, "global:manage_network:communication"),
    communication_exception: hasPermission(
      corePermissions,
      "global:manage_network:communication_exception",
    ),
    board_election: hasPermission(corePermissions, "global:manage_network:board_election"),
    members_list: hasPermission(corePermissions, "global:manage_network:members_list"),
    membership_fee: hasPermission(corePermissions, "global:manage_network:membership_fee"),
    events: hasPermission(corePermissions, "global:manage_network:events"),
    agora_attendance: hasPermission(corePermissions, "global:manage_network:agora_attendance"),
    development_plan: hasPermission(corePermissions, "global:manage_network:development_plan"),
    fulfilment_report: hasPermission(corePermissions, "global:manage_network:fulfilment_report"),
  };

  return permissions;
};

// A helper to add data to gauge Prometheus metric.
exports.addGaugeData = (gauge, array) => {
  // reset gauge...
  gauge.reset();

  // and set it with values
  for (const element of array) {
    const { value, ...data } = element;

    gauge.set(data, value);
  }
};
