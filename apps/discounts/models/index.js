const Integration = require("./Integration");
const Code = require("./Code");
const Category = require("./Category");
const validators = require("../lib/validators");

Integration.hasMany(Code, { foreignKey: "integration_id" });
Code.belongsTo(Integration, { foreignKey: "integration_id" });

const models = {
  Integration,
  Code,
  Category,
};

for (const model of Object.values(models)) {
  validators.addTypeValidators(model);
}

module.exports = models;
