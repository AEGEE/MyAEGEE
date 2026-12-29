const { request } = require("./http");

const core = require("./core");
const errors = require("./errors");
const helpers = require("./helpers");
const logger = require("./logger");
const config = require("../config");
const Bugsnag = require("./bugsnag");
const packageInfo = require("../package.json");

exports.authenticateUser = async (req, res, next) => {
  const token = req.header("x-auth-token");
  if (!token) {
    return errors.makeError(res, 401, "No auth token provided");
  }

  const [userBody, permissionsBody] = await Promise.all([
    core.getMyProfile(req),
    core.getMyPermissions(req),
  ]);

  if (typeof userBody !== "object") {
    throw new TypeError("Malformed response when fetching user: " + userBody);
  }

  // We only check user body here and not in the core helper
  // because if not authorized, we need to return 401.
  if (!userBody.success) {
    // We are not authenticated
    return errors.makeUnauthorizedError(res, "Error fetching user: user is not authenticated.");
  }

  if (typeof permissionsBody !== "object") {
    throw new TypeError("Malformed response when fetching permissions: " + permissionsBody);
  }

  // Same store as with user body request.
  if (!permissionsBody.success) {
    return errors.makeUnauthorizedError(
      res,
      "Error fetching permissions: user is not authenticated.",
    );
  }

  // Fetching permissions for board management, the list of bodies
  // where do you have the 'manage_network:boards' permission for it.
  const manageRequest = await request({
    url: config.core.url + ":" + config.core.port + "/my_permissions",
    method: "POST",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      "X-Auth-Token": req.headers["x-auth-token"],
      "X-Service": "network",
    },
    body: {
      action: "manage_network",
      object: "boards",
    },
    fullResponse: true,
  });

  req.user = userBody.data;
  req.corePermissions = permissionsBody.data;
  if (manageRequest.body && manageRequest.body.success) {
    req.managePermissions = manageRequest.body.data;
  }
  req.permissions = helpers.getPermissions(req.user, req.corePermissions, req.managePermissions);

  return next();
};

// The deepest nesting a body may have: an object or list in the body is one level.
const BODY_DEPTH_MAX = 64;

// The message for the first value of the body that no route can take, or null. Postgres refuses
// U+0000 in a JSON column, and a deeply nested body can make the validation run out of stack.
// The body is walked with a stack of its own, so that no nesting can overflow this check.
const findBodyProblem = (body) => {
  const stack = [[body, 1]];
  while (stack.length > 0) {
    const [value, depth] = stack.pop();
    if (typeof value === "string" && value.includes("\u0000")) {
      return "The body should not contain the character U+0000.";
    }

    if (typeof value === "object" && value !== null) {
      if (depth > BODY_DEPTH_MAX) {
        return "The body is nested too deeply.";
      }

      for (const [key, item] of Object.entries(value)) {
        stack.push([key, depth], [item, depth + 1]);
      }
    }
  }

  return null;
};

exports.checkBody = (req, res, next) => {
  const problem = findBodyProblem(req.body);
  return problem ? errors.makeBadRequestError(res, problem) : next();
};

exports.healthcheck = (req, res) =>
  res.json({
    success: true,
    data: {
      name: packageInfo.name,
      description: packageInfo.description,
      version: packageInfo.version,
    },
  });

/* oxlint-disable no-unused-vars */
exports.notFound = (req, res, next) =>
  errors.makeNotFoundError(res, "No such API endpoint: " + req.method + " " + req.originalUrl);

/* oxlint-disable no-unused-vars */
exports.errorHandler = (err, req, res, next) => {
  // Handling invalid JSON
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return errors.makeBadRequestError(res, "Invalid JSON.");
  }

  // Handling validation errors
  if (
    err.name &&
    ["SequelizeValidationError", "SequelizeUniqueConstraintError"].includes(err.name)
  ) {
    return errors.makeValidationError(res, err);
  }

  if (process.env.NODE_ENV !== "test") {
    Bugsnag.notify(err);
  }

  logger.error({ err }, "Unhandled error");
  return errors.makeInternalError(res, err);
};
