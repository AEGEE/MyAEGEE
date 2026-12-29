const { request } = require("./http");

const config = require("../config");
const logger = require("./logger");

const makeRequest = (options) => {
  const requestOptions = {
    url: options.url,
    method: options.method || "GET",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      "X-Auth-Token": options.token,
      "X-Service": "statutory",
    },
    fullResponse: options.fullResponse || false,
    timeout: config.core.timeout,
  };

  if (options.body) {
    requestOptions.body = options.body;
  }

  if (options.qs) {
    requestOptions.qs = options.qs;
  }

  return request(requestOptions);
};

// Returns the member, or null if core does not know them (any more). Every other answer is an
// error: core may only be out of reach.
const getMember = async (req, id) => {
  const response = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/members/" + id,
    token: req.headers["x-auth-token"],
    fullResponse: true,
  });
  const { body } = response;

  if (!body || typeof body !== "object") {
    throw new Error("Malformed response when fetching member: " + body);
  }

  if (response.statusCode === 404) {
    return null;
  }

  if (!body.success) {
    throw new Error("Error fetching member: " + JSON.stringify(body));
  }

  return body.data;
};

// Returns the notification emails core gives for these users: [{ id, notification_email }].
// The list is empty when core refuses the lookup or fails, and lacks the users core does
// not know, so the callers work with the addresses they get.
const getMails = async (req, ids) => {
  const response = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/members_email?query=" + ids,
    token: req.headers["x-auth-token"],
    fullResponse: true,
  });
  const mails = response.body;

  if (!mails || !mails.success || !Array.isArray(mails.data)) {
    logger.warn({ status: response.statusCode }, "Could not fetch notification emails");
    return [];
  }

  return mails.data;
};

// Returns the body, or null if core does not know it.
const getBody = async (req, id) => {
  const response = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/bodies/" + encodeURIComponent(id),
    token: req.headers["x-auth-token"],
    fullResponse: true,
  });
  const { body } = response;

  if (!body || typeof body !== "object") {
    throw new Error("Malformed response when fetching bodies: " + body);
  }

  if (response.statusCode === 404) {
    return null;
  }

  if (!body.success) {
    throw new Error("Error fetching body: " + JSON.stringify(body));
  }

  return body.data;
};

const getApprovePermissions = async (req, event) => {
  // Fetching permissions for members approval, the list of bodies
  // where do you have the 'approve_members:<event_type>' permission for it.
  const approveRequest = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/my_permissions",
    method: "POST",
    token: req.headers["x-auth-token"],
    fullResponse: true,
    body: {
      action: "approve_members",
      object: event.type,
    },
  });

  return approveRequest;
};

const getMemberslistPermissions = async (req, event) => {
  // Fetching permissions for memberslist management, the list of bodies
  // where do you have the 'manage_memberslist:<event_type>' permission for it.
  const memberslistRequest = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/my_permissions",
    method: "POST",
    token: req.headers["x-auth-token"],
    fullResponse: true,
    body: {
      action: "manage_memberslist",
      object: event.type,
    },
  });

  return memberslistRequest;
};

const getBodies = async (req) => {
  const bodies = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/bodies",
    token: req.headers["x-auth-token"],
  });

  return bodies.data;
};

const getMyProfile = async (req) => {
  const myProfileBody = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/members/me",
    method: "GET",
    token: req.headers["x-auth-token"],
    fullResponse: true,
  });

  return myProfileBody;
};

const getMyPermissions = async (req) => {
  const permissionsBody = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/my_permissions",
    method: "GET",
    token: req.headers["x-auth-token"],
    fullResponse: true,
  });

  return permissionsBody;
};

const getBodyUsersForPermission = async (permission, bodyId) => {
  // Getting access and refresh token.
  const authRequest = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/login",
    method: "POST",
    body: {
      username: config.core.user.login,
      password: config.core.user.password,
    },
  });

  if (typeof authRequest !== "object") {
    throw new TypeError("Malformed response when fetching auth request: " + authRequest);
  }

  if (!authRequest.success) {
    throw new Error("Error fetching auth request: " + JSON.stringify(authRequest));
  }

  // Fetching members.
  const membersResponse = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/bodies/" + bodyId + "/members",
    token: authRequest.access_token,
    qs: {
      holds_permission: { action: permission.action, object: permission.object },
    },
  });

  if (typeof membersResponse !== "object") {
    throw new TypeError(
      "Malformed response when fetching members for permission: " + membersResponse,
    );
  }

  if (!membersResponse.success) {
    throw new Error("Error fetching members for permission: " + JSON.stringify(membersResponse));
  }

  return membersResponse.data;
};

// Returns the member, fetched as the service itself, or null if core does not know them (any
// more). Every other answer is an error: core may only be out of reach.
const fetchApplicationUser = async (user) => {
  // Getting access and refresh token.
  const authRequest = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/login",
    method: "POST",
    body: {
      username: config.core.user.login,
      password: config.core.user.password,
    },
  });

  if (typeof authRequest !== "object") {
    throw new TypeError("Malformed response when fetching auth request: " + authRequest);
  }

  if (!authRequest.success) {
    throw new Error("Error fetching auth request: " + JSON.stringify(authRequest));
  }

  // Fetching user
  const response = await makeRequest({
    url: config.core.url + ":" + config.core.port + "/members/" + user,
    token: authRequest.access_token,
    fullResponse: true,
  });
  const { body: userResponse } = response;

  if (!userResponse || typeof userResponse !== "object") {
    throw new TypeError("Malformed response when fetching user: " + userResponse);
  }

  if (response.statusCode === 404) {
    return null;
  }

  if (!userResponse.success) {
    throw new Error("Error fetching user: " + JSON.stringify(userResponse));
  }

  return userResponse.data;
};

module.exports = {
  fetchApplicationUser,
  getMember,
  getMails,
  getBody,
  getApprovePermissions,
  getMemberslistPermissions,
  getBodies,
  getMyProfile,
  getMyPermissions,
  getBodyUsersForPermission,
};
