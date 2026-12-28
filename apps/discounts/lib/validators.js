const { Sequelize } = require("./sequelize");

// No value is left to the validators that say that a field should be set.
const isEmpty = (value) => value === null || value === undefined || value === "";

// 'quota_amount' -> 'Quota amount'
const toLabel = (field) => (field.charAt(0).toUpperCase() + field.slice(1)).replaceAll("_", " ");

// Without it, Postgres stores `true` and 5 as the texts "true" and "5", and a list with one
// valid value passes `isIn`, which compares it as a text.
const isText = (label) =>
  function validateText(value) {
    if (!isEmpty(value) && typeof value !== "string") {
      throw new Error(`${label} should be a text.`);
    }
  };

// A whole number that fits in the column, or a text of digits. `isInt` reads a list with one
// number in it as that number, and does not know what fits.
const MAX_INTEGER = 2_147_483_647;
const isWholeNumber = (label) =>
  function validateWholeNumber(value) {
    if (isEmpty(value)) {
      return;
    }

    const isNumber =
      Number.isInteger(value) || (typeof value === "string" && /^-?\d+$/.test(value));
    if (!isNumber || Math.abs(Number(value)) > MAX_INTEGER) {
      throw new Error(`${label} should be a whole number of at most ${MAX_INTEGER}.`);
    }
  };

// Gives every text and whole number column of a model a validator for its type. Called for all
// models in models/index.js, so a new column gets one as well.
exports.addTypeValidators = (model) => {
  for (const [field, attribute] of Object.entries(model.rawAttributes)) {
    const { type } = attribute;

    if (type instanceof Sequelize.STRING || type instanceof Sequelize.TEXT) {
      attribute.validate = { isText: isText(toLabel(field)), ...attribute.validate };
    } else if (type instanceof Sequelize.INTEGER) {
      attribute.validate = { isWholeNumber: isWholeNumber(toLabel(field)), ...attribute.validate };
    }
  }

  model.refreshAttributes();
};
