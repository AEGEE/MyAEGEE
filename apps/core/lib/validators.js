const moment = require("moment");

const { Sequelize } = require("./sequelize");

// Validators for the fields of the models. Without one, Sequelize passes a value on as it
// comes, and the database refuses it with an error that is not a validation error.
// Custom validators also run for null, which is for `allowNull` to judge.
const isSet = (value) => value !== null && value !== undefined;

// For a BOOLEAN field.
exports.isBoolean = (message) =>
  function isBoolean(value) {
    if (isSet(value) && typeof value !== "boolean") {
      throw new Error(message);
    }
  };

// For a STRING, TEXT or ENUM field. Without it, `true` is stored as the text "true", and a
// list with one of the values of an ENUM as the text "{antenna}": `isIn` compares it as a text.
exports.isText = (message) =>
  function isText(value) {
    if (isSet(value) && typeof value !== "string") {
      throw new Error(message);
    }
  };

// For a DATE or DATEONLY field. Sequelize has made a date of the value by now, which is
// an invalid one (or the text 'Invalid date') if the value was not a date. The year has
// to be 1 or later: Postgres takes no year 0, and Sequelize sends a timestamp in UTC.
exports.isDate = (message) =>
  function isDate(value) {
    if (!isSet(value)) {
      return;
    }

    const date =
      value instanceof Date ? moment.utc(value) : moment.utc(value, moment.ISO_8601, true);
    if (!date.isValid() || date.year() < 1) {
      throw new Error(message);
    }
  };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

// The setter of a DATE or DATEONLY field that clients fill in. Sequelize reads much more as a
// date than a client should send ('1' becomes the year 2001, a number a timestamp), and does
// so before any validator sees the value. So a value that is not a date (2020-01-31), a full
// ISO timestamp, a Date or nothing is replaced by one that the date validator of the field refuses.
exports.setDate = (field) =>
  function setDate(value) {
    const isDate =
      value instanceof Date ||
      moment.isMoment(value) ||
      (typeof value === "string" && (ISO_DATE.test(value) || ISO_TIMESTAMP.test(value)));
    const isNothing = value === null || value === undefined || value === "";

    this.setDataValue(field, isDate || isNothing ? value : "Invalid date");
  };

// For an ARRAY(STRING) field.
exports.isListOfTexts = (message) =>
  function isListOfTexts(value) {
    if (isSet(value) && (!Array.isArray(value) || value.some((item) => typeof item !== "string"))) {
      throw new Error(message);
    }
  };

// For an ENUM field: one of the values, as a text.
exports.isOneOf = (values, message) =>
  function isOneOf(value) {
    if (isSet(value) && !values.includes(value)) {
      throw new Error(message);
    }
  };

// For an INTEGER field: a whole number that fits in the column, or a text of digits.
const MAX_INTEGER = 2_147_483_647;
exports.isWholeNumber = (message) =>
  function isWholeNumber(value) {
    if (!isSet(value)) {
      return;
    }

    const isNumber =
      Number.isInteger(value) || (typeof value === "string" && /^-?\d+$/.test(value));
    if (!isNumber || Math.abs(Number(value)) > MAX_INTEGER) {
      throw new Error(message);
    }
  };

// For a DECIMAL field. Other validators read a list with one number in it as that number, and
// take a number that cannot be stored or read back. Whether a text is a number at all is for
// `isDecimal` to judge.
const FITTING_NUMBER = /^[-+]?\d{0,10}(\.\d{1,4})?$/;
exports.isNumber = (label) =>
  function isNumber(value) {
    if (!isSet(value)) {
      return;
    }

    if (!["number", "string"].includes(typeof value)) {
      throw new Error(`${label} should be a number.`);
    }

    const isReadable = String(value).trim() !== "" && !Number.isNaN(Number(value));
    if (isReadable && !FITTING_NUMBER.test(String(value))) {
      throw new Error(
        `${label} should have at most 10 digits before the decimal point and 4 after it.`,
      );
    }
  };

// 'first_name' -> 'First name'
const toLabel = (field) => (field.charAt(0).toUpperCase() + field.slice(1)).replaceAll("_", " ");

// Gives every STRING column of a model a validator for the length of its column, unless it has
// one already. Called for all models in models/index.js, so a new column gets one as well.
exports.addLengthValidators = (model) => {
  for (const [field, attribute] of Object.entries(model.rawAttributes)) {
    const hasMaxLength =
      attribute.validate && attribute.validate.len && attribute.validate.len.args.length > 1;
    if (!(attribute.type instanceof Sequelize.STRING) || hasMaxLength) {
      continue;
    }

    const maxLength = attribute.type._length; // oxlint-disable-line no-underscore-dangle
    attribute.validate = {
      ...attribute.validate,
      isShortEnough(value) {
        if (typeof value === "string" && value.length > maxLength) {
          throw new Error(`${toLabel(field)} should be at most ${maxLength} characters long.`);
        }
      },
    };
  }

  model.refreshAttributes();
};

// The setter of a BOOLEAN field: it keeps the value as it was sent, for the validator. Without
// it, Sequelize would make true or false of 'true', 'false', 1 and 0.
const setAsSent = (field) =>
  function setValue(value) {
    this.setDataValue(field, value);
  };

// What a column needs, by its type: the validators, and the setter if Sequelize would change
// the value before a validator sees it.
const forType = (type, field) => {
  const label = toLabel(field);

  if ([Sequelize.STRING, Sequelize.TEXT, Sequelize.ENUM].some((kind) => type instanceof kind)) {
    return { validate: { isText: exports.isText(`${label} should be a text.`) } };
  }

  if (type instanceof Sequelize.BOOLEAN) {
    return {
      validate: { isBoolean: exports.isBoolean(`${label} should be true or false.`) },
      set: setAsSent(field),
    };
  }

  if (type instanceof Sequelize.INTEGER) {
    return {
      validate: { isWholeNumber: exports.isWholeNumber(`${label} should be a whole number.`) },
    };
  }

  if (type instanceof Sequelize.DECIMAL) {
    return { validate: { isNumber: exports.isNumber(label) } };
  }

  if (type instanceof Sequelize.DATE || type instanceof Sequelize.DATEONLY) {
    return {
      validate: { isDate: exports.isDate(`${label} should be a valid date.`) },
      set: exports.setDate(field),
    };
  }

  if (type instanceof Sequelize.ARRAY && type.type instanceof Sequelize.STRING) {
    return {
      validate: { isListOfTexts: exports.isListOfTexts(`${label} should be a list of texts.`) },
    };
  }

  throw new Error(`There is no validator for the type of the column ${field}.`);
};

// Gives every column that the service writes the validator for its type, so that a value of the wrong kind
// is a validation error on its field. A validator or setter that the model has under the same
// name stays. Called for all models in models/index.js, so a new column gets one as well.
exports.addTypeValidators = (model) => {
  for (const [field, attribute] of Object.entries(model.rawAttributes)) {
    // Sequelize fills in the ID and the timestamps itself, and a setter would make a timestamp
    // writable.
    const isAutomatic = attribute._autoGenerated; // oxlint-disable-line no-underscore-dangle
    if (isAutomatic || attribute.type instanceof Sequelize.VIRTUAL) {
      continue;
    }

    const { validate, set } = forType(attribute.type, field);
    attribute.validate = { ...validate, ...attribute.validate };
    attribute.set ||= set;
  }

  model.refreshAttributes();
};
