const Board = require("./Board");
const AntennaCriterion = require("./AntennaCriterion");
const Netcom = require("./Netcom");
const MailComponent = require("./MailComponent");
const helpers = require("../lib/helpers");

const models = { Board, AntennaCriterion, Netcom, MailComponent };

for (const model of Object.values(models)) {
  helpers.addTextValidators(model);
}

module.exports = models;
