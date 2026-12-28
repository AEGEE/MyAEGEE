const bunyan = require("bunyan");

const configFile = require("../config");
const packageInfo = require("../package.json");

const logger = bunyan.createLogger({
  name: packageInfo.name,
  level: configFile.logger.silent ? bunyan.FATAL + 1 : configFile.logger.level,
  serializers: bunyan.stdSerializers,
});

// A helper to flatten the nested object. Copypasted from Google.
function flattenObject(obj, prefix = "") {
  return Object.keys(obj).reduce((acc, k) => {
    const pre = prefix.length > 0 ? prefix + "." : "";
    if (
      typeof obj[k] === "object" &&
      obj[k] !== null &&
      Object.prototype.toString.call(obj[k]) !== "[object Date]"
    ) {
      Object.assign(acc, flattenObject(obj[k], pre + k));
    } else {
      acc[pre + k] = obj[k];
    }

    return acc;
  }, {});
}

// What the key before keys[index + 1] holds: a list if that next key is a number, an object if
// it is a name, and the value itself if there is no next key.
function levelBefore(keys, index, value) {
  if (!Number.isNaN(Number(keys[index + 1]))) {
    return [];
  }
  return keys.length - 1 === index ? value : {};
}

/* oxlint-disable guard-for-in, logical-assignment-operators */
function unflattenObject(data) {
  const result = {};

  for (const i in data) {
    const keys = i.split(".");
    keys.reduce((r, e, j) => r[e] || (r[e] = levelBefore(keys, j, data[i])), result);
  }
  return result;
}
/* oxlint-enable guard-for-in, logical-assignment-operators */

const filterFields = (body) => {
  const flatten = flattenObject(body);
  for (const field in flatten) {
    if (configFile.filter_fields.some((filterField) => field.includes(filterField))) {
      flatten[field] = "*".repeat(flatten[field].length);
    }
  }

  return unflattenObject(flatten);
};

logger.addSerializers({
  body: (body) => filterFields(body),
  headers: (headers) => filterFields(headers),
});

module.exports = logger;
