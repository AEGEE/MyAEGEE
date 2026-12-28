const { default: nock } = require("nock");

const { startServer, stopServer } = require("../../lib/server");
const { sequelize } = require("../../lib/sequelize");
const login = require("../../middlewares/login");
const { rateLimitStore } = require("../../middlewares/bug-report");
const config = require("../../config");
const { request } = require("../scripts/helpers");
const generator = require("../scripts/generator");
const mock = require("../scripts/mock");
const { ROUTES, createFixtures } = require("../scripts/body-routes");

// Each sweep sends a few hundred requests per route, and every response is checked against the
// OpenAPI file; a shared runner takes longer than the default 5 seconds for the slowest route.
jest.setTimeout(60 * 1000);

describe("Request bodies", () => {
  let data;

  const send = (route, body) =>
    request({
      path: route.path(data),
      method: route.method,
      headers: { "X-Auth-Token": data.token.value },
      body,
    });

  // For the sweeps that send whatever a client should not send. The server takes some of it
  // (a wrong value in a field that the route does not read), which the request check of the
  // OpenAPI file would report: that file says what a client should send. The response is still checked.
  const sendUnusual = (route, body) =>
    request({
      path: route.path(data),
      method: route.method,
      headers: { "X-Auth-Token": data.token.value },
      body,
      skipRequestCheck: "the sweep sends values a client should not send",
    });

  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(async () => {
    mock.mockAll();
    rateLimitStore.resetAll();
    data = await createFixtures();
  });

  afterEach(async () => {
    await login.waitForPasswordResets();
    await generator.clearAll();
    mock.cleanAll();
  });

  describe("a request without any body", () => {
    test.each(ROUTES)("$title answers $noBody", async (route) => {
      const res = await send(route);

      expect({ status: res.statusCode, body: res.body }).toEqual({
        status: route.noBody,
        body: expect.any(Object),
      });
      expect(res.body.success).toEqual(route.noBody === 200);
    });

    // Not the routes that take no fields: a body is not for them.
    test.each(ROUTES.filter((route) => !route.multipart && !route.noFields))(
      "$title answers the same for an empty JSON object",
      async (route) => {
        const res = await send(route, {});

        expect(res.statusCode).toEqual(route.noBody);
      },
    );

    // A list has no fields either. One route stands for all: the body is replaced before any route sees it.
    test("POST /circles answers the same for a JSON list", async () => {
      const route = ROUTES.find((item) => item.title === "POST /circles");
      const res = await send(route, []);

      expect(res.statusCode).toEqual(route.noBody);
    });
  });

  // Whatever type a field has, the route answers: with a success if it can use the value,
  // with a 4xx if it can't. Each field is tried on its own, in a body that is valid otherwise.
  describe("a field with a value of another type", () => {
    const VALUES = [
      5,
      true,
      null,
      "",
      "abc",
      [1],
      { a: 1 },
      2_147_483_648,
      -1,
      0,
      1.5,
      1e300,
      12_345_678,
      "0000-01-01",
      "0000-01-01T00:00:00Z",
      "2001-02-30",
      Array.from({ length: 300 }, () => "a"),
      ["a".repeat(300)],
      ["\u0000"],
    ];

    test.each(ROUTES.filter((route) => !route.multipart))(
      "$title never answers with a server error",
      async (route) => {
        const valid = route.body(data);
        const failures = [];

        for (const field of Object.keys(valid)) {
          for (const value of VALUES) {
            const res = await sendUnusual(route, { ...route.body(data), [field]: value });

            if (res.statusCode >= 500) {
              failures.push({ field, value, status: res.statusCode, message: res.body.message });
            }
          }
        }

        expect(failures).toEqual([]);
      },
    );
  });

  // A value nested 10,000 levels deep, as an object and as a list, in each field and in a
  // field that the route does not know.
  describe("a value nested 10,000 levels deep", () => {
    const DEPTH = 10_000;
    const DEEP_VALUES = {
      object: '{"a":'.repeat(DEPTH) + '"text"' + "}".repeat(DEPTH),
      list: "[".repeat(DEPTH) + '"text"' + "]".repeat(DEPTH),
    };

    test.each(ROUTES.filter((route) => !route.multipart))(
      "$title never answers with a server error",
      async (route) => {
        // With a field it does not know, the subscription to a mailing list goes out.
        nock(config.listserv_endpoint).persist().post("").reply(200, "OK");
        const failures = [];

        for (const field of [...Object.keys(route.body(data)), "unknown_field"]) {
          for (const [kind, deep] of Object.entries(DEEP_VALUES)) {
            const rawBody = JSON.stringify({ ...route.body(data), [field]: "DEEP" }).replace(
              '"DEEP"',
              deep,
            );
            const res = await request({
              path: route.path(data),
              method: route.method,
              headers: { "X-Auth-Token": data.token.value },
              rawBody,
              skipRequestCheck: "the sweep sends values a client should not send",
            });

            if (res.statusCode >= 500) {
              failures.push({ field, kind, status: res.statusCode, message: res.body.message });
            }
          }
        }

        expect(failures).toEqual([]);
      },
    );
  });

  // The values that only the database refused: they are validation errors on their field.
  describe("a date, a yes or no, or a choice that is not one", () => {
    const route = (title) => ROUTES.find((item) => item.title === title);

    test.each([
      ["POST /signup/:campaign_id", "date_of_birth", "abc"],
      ["POST /signup/:campaign_id", "date_of_birth", true],
      ["POST /signup/:campaign_id", "privacy_consent", "abc"],
      ["POST /signup/:campaign_id", "privacy_consent", false],
      ["POST /bodies/:body_id/create-member", "date_of_birth", "Invalid date"],
      ["PUT /members/:user_id", "date_of_birth", "Invalid date"],
      ["PUT /members/:user_id", "privacy_consent", {}],
      ["PUT /members/:user_id", "primary_email", "work"],
      ["PUT /members/:user_id", "primary_email", ["personal"]],
      ["PUT /members/:user_id/active", "active", [1]],
      ["PUT /members/:user_id/superadmin", "superadmin", [1]],
      ["POST /bodies", "founded_at", "abc"],
      ["POST /bodies", "pays_fees", "abc"],
      ["PUT /bodies/:body_id", "founded_at", "Invalid date"],
      ["PUT /bodies/:body_id", "pays_fees", 5],
      ["POST /campaigns", "active", "abc"],
      ["POST /campaigns", "activate_user", null],
      ["PUT /campaigns/:campaign_id", "activate_user", {}],
      ["POST /bodies/:body_id/campaigns", "active", []],
      ["PUT /bodies/:body_id/campaigns/:campaign_id", "activate_user", "abc"],
      ["POST /permissions", "filters", "name"],
      ["POST /permissions", "filters", [1]],
      ["PUT /permissions/:permission_id", "filters", { a: 1 }],
    ])("%s answers 422 for %s: %j", async (title, field, value) => {
      const res = await send(route(title), { ...route(title).body(data), [field]: value });

      expect(res.statusCode).toEqual(422);
      expect(res.body.success).toEqual(false);
      expect(Object.keys(res.body.errors)).toEqual([field]);
    });

    test.each([
      ["POST /signup/:campaign_id", "date_of_birth", null],
      ["POST /signup/:campaign_id", "privacy_consent", null],
      ["PUT /members/:user_id", "date_of_birth", ""],
      ["POST /bodies", "pays_fees", false],
      ["POST /campaigns", "active", false],
      ["POST /permissions", "filters", []],
    ])("%s still accepts %s: %j", async (title, field, value) => {
      const res = await send(route(title), { ...route(title).body(data), [field]: value });

      expect(res.statusCode).toEqual(200);
    });
  });

  // A text that is longer than its column.
  describe("a text of 300 characters", () => {
    const LONG = "a".repeat(300);
    const variants = (field) =>
      [LONG, `${LONG}@example.com`, `https://example.com/${LONG}`].map((value) => ({
        field,
        value,
      }));

    test.each(ROUTES.filter((route) => !route.multipart))(
      "$title never answers with a server error",
      async (route) => {
        const valid = route.body(data);
        const failures = [];

        for (const { field, value } of Object.keys(valid).flatMap(variants)) {
          const res = await sendUnusual(route, { ...route.body(data), [field]: value });

          if (res.statusCode >= 500) {
            failures.push({
              field,
              value: value.slice(0, 20),
              status: res.statusCode,
              message: res.body.message,
            });
          }
        }

        expect(failures).toEqual([]);
      },
    );

    // One column per model.
    test.each([
      ["PUT /members/:user_id", "first_name", "First name should be at most 255 characters long."],
      ["POST /bodies", "name", "Name should be at most 255 characters long."],
      ["POST /circles", "name", "Name should be at most 255 characters long."],
      ["POST /permissions", "action", "Action should be at most 255 characters long."],
      ["POST /campaigns", "url", "Url should be at most 255 characters long."],
      [
        "POST /bodies/:body_id/payments",
        "currency",
        "Currency should be at most 255 characters long.",
      ],
      ["POST /resources/links", "title", "Title should be at most 100 characters long."],
    ])("%s answers 422 for a %s that is too long", async (title, field, message) => {
      const route = ROUTES.find((item) => item.title === title);
      const res = await send(route, { ...route.body(data), [field]: LONG });

      expect(res.statusCode).toEqual(422);
      expect(res.body).toEqual({ success: false, errors: { [field]: [message] } });
    });

    test("PUT /members/:user_id accepts a text of exactly the length of its column", async () => {
      const route = ROUTES.find((item) => item.title === "PUT /members/:user_id");
      const res = await send(route, { ...route.body(data), phone: "1".repeat(255) });

      expect(res.statusCode).toEqual(200);
    });
  });

  // A value of the wrong kind is never stored as something else: `true` is no text, and 1 or
  // "true" is no yes. Tried in every field that takes a text, or a yes or no, of every route.
  describe("a value of the wrong kind", () => {
    // The last one cannot be read as a text: the validators of Sequelize run into a TypeError.
    const WRONG_TEXTS = [5, 0, true, false, ["abc"], { a: 1 }, { toString: 1, valueOf: 1 }];
    // Fields that the fixtures have, but that the route does not take.
    const IGNORED_FIELDS = {
      "POST /signup/:campaign_id": ["primary_email"],
      "POST /bodies/:body_id/create-member": ["primary_email", "password"],
    };
    const WRONG_BOOLEANS = ["true", "false", "yes", "", 1, 0, [true], { a: 1 }];

    // Answers with the values that were taken, and those that got an answer with an error of
    // JavaScript in it.
    const sendWrongValues = async (route) => {
      const valid = route.body(data);
      const wrong = [];

      const ignored = IGNORED_FIELDS[route.title] || [];
      for (const field of Object.keys(valid).filter((name) => !ignored.includes(name))) {
        const kinds = {
          string: [...WRONG_TEXTS, [valid[field]]],
          boolean: WRONG_BOOLEANS,
        };

        for (const value of kinds[typeof valid[field]] || []) {
          const res = await sendUnusual(route, { ...route.body(data), [field]: value });
          const answer = JSON.stringify(res.body);

          if (
            res.statusCode < 400 ||
            res.statusCode >= 500 ||
            /is not a function|is not iterable|cannot (read|convert)|call stack/i.test(answer)
          ) {
            wrong.push({ field, value, status: res.statusCode, answer });
          }
        }
      }

      return wrong;
    };

    test.each(ROUTES.filter((route) => !route.multipart))(
      "$title refuses it with a readable answer",
      async (route) => {
        expect(await sendWrongValues(route)).toEqual([]);
      },
    );

    const route = (title) => ROUTES.find((item) => item.title === title);

    test.each([
      ["PUT /members/:user_id", "phone", true, "Phone should be a text."],
      ["POST /signup/:campaign_id", "email", true, "Email should be a text."],
      ["POST /bodies", "type", ["antenna"], "Type should be a text."],
      ["PUT /bodies/:body_id/status", "status", ["deleted"], "Status should be a text."],
      ["POST /permissions", "scope", ["global"], "Scope should be a text."],
      ["POST /bodies/:body_id/payments", "amount", [10], "Amount should be a number."],
      ["PUT /bodies/:body_id", "pays_fees", "true", "Pays fees should be true or false."],
      ["PUT /members/:user_id/active", "active", 0, "Active should be valid."],
    ])("%s answers 422 for %s: %j", async (title, field, value, message) => {
      const res = await sendUnusual(route(title), {
        ...route(title).body(data),
        [field]: value,
      });

      expect(res.statusCode).toEqual(422);
      expect(res.body).toEqual({
        success: false,
        errors: { [field]: expect.arrayContaining([message]) },
      });
    });

    // What the forms send for a field that is left empty, and an amount as a text.
    test.each([
      ["PUT /members/:user_id", "phone", ""],
      ["PUT /members/:user_id", "about_me", null],
      ["PUT /bodies/:body_id", "postal_address", ""],
      ["PUT /bodies/:body_id", "country", null],
      ["PUT /circles/:circle_id/members/:membership_id", "position", null],
      ["POST /bodies/:body_id/payments", "invoice_name", ""],
      ["POST /bodies/:body_id/payments", "amount", 12.5],
      ["POST /bodies/:body_id/payments", "amount", "12.50"],
      ["PUT /campaigns/:campaign_id", "active", false],
    ])("%s still accepts %s: %j", async (title, field, value) => {
      const res = await send(route(title), { ...route(title).body(data), [field]: value });

      expect(res.statusCode).toEqual(200);
    });

    // The first cannot be read back, and Postgres refuses the others.
    test.each([
      ["400 digits", "1".repeat(400)],
      ["17,000 decimals", `0.${"1".repeat(17_000)}`],
      ["an exponent", "1e-20000"],
    ])("POST /bodies/:body_id/payments refuses an amount with %s", async (description, amount) => {
      const payments = route("POST /bodies/:body_id/payments");

      const res = await sendUnusual(payments, { ...payments.body(data), amount });

      expect(res.statusCode).toEqual(422);
      expect(res.body).toEqual({
        success: false,
        errors: {
          amount: ["Amount should have at most 10 digits before the decimal point and 4 after it."],
        },
      });
    });

    test("a list nested 10,000 levels deep answers without an error of JavaScript", async () => {
      const circles = route("POST /circles");
      const deep = "[".repeat(10_000) + "]".repeat(10_000);

      const res = await request({
        path: circles.path(data),
        method: circles.method,
        headers: { "X-Auth-Token": data.token.value },
        rawBody: JSON.stringify({ ...circles.body(data), name: "DEEP" }).replace('"DEEP"', deep),
        skipRequestCheck: "the test sends a value a client should not send",
      });

      expect(res.statusCode).toEqual(422);
      expect(res.body.errors.name).toContain("Name should be a text.");
      expect(JSON.stringify(res.body)).not.toMatch(/call stack/i);
    });

    // An amount like this one was stored before there was a limit.
    test("PUT /bodies/:body_id/payments/:payment_id still saves a payment with an old amount", async () => {
      await sequelize.query("UPDATE payments SET amount = 50000000000 WHERE id = :id", {
        replacements: { id: data.payment.id },
      });

      const res = await send(route("PUT /bodies/:body_id/payments/:payment_id"), {
        comment: "New",
      });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data).toEqual(
        expect.objectContaining({ comment: "New", amount: 50_000_000_000 }),
      );
    });

    test("PUT /bodies/:body_id/payments/:payment_id still compares a new start with the end", async () => {
      const res = await send(route("PUT /bodies/:body_id/payments/:payment_id"), {
        starts: "2999-01-01",
      });

      expect(res.statusCode).toEqual(422);
      expect(res.body).toEqual({
        success: false,
        errors: { expires: ["Expiration date should be after the start date."] },
      });
    });

    // Such values were stored before there was a check for them.
    test("PUT /members/:user_id still saves a member with an old value that was no text", async () => {
      await sequelize.query("UPDATE users SET phone = 'true', address = '5' WHERE id = :id", {
        replacements: { id: data.member.id },
      });

      const res = await send(route("PUT /members/:user_id"), { first_name: "New" });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data).toEqual(
        expect.objectContaining({ first_name: "New", phone: "true", address: "5" }),
      );
    });
  });

  describe("the answer to a changed membership", () => {
    test("PUT /bodies/:body_id/members/:membership_id still answers with the member and their computed fields", async () => {
      const route = ROUTES.find(
        (item) => item.title === "PUT /bodies/:body_id/members/:membership_id",
      );

      const res = await send(route, { comment: "A comment" });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.comment).toEqual("A comment");
      expect(res.body.data.user).toEqual(
        expect.objectContaining({
          id: data.member.id,
          email: "member@example.com",
          notification_email: "member@example.com",
        }),
      );
      expect(res.body.data.user).not.toHaveProperty("password");
    });
  });

  // A date comes as a date (2020-01-31) or as a full ISO timestamp. Nothing else is read
  // as one: not a number, and not a text that only looks like a date to a lenient parser.
  describe("a date in another notation", () => {
    const DATE_FIELDS = [
      ["POST /signup/:campaign_id", "date_of_birth"],
      ["POST /signup/:campaign_id", "privacy_consent"],
      ["PUT /members/:user_id", "date_of_birth"],
      ["PUT /members/:user_id", "privacy_consent"],
      ["POST /bodies/:body_id/create-member", "date_of_birth"],
      ["POST /bodies", "founded_at"],
      ["PUT /bodies/:body_id", "founded_at"],
      ["POST /bodies/:body_id/payments", "starts"],
      ["PUT /bodies/:body_id/payments/:payment_id", "starts"],
    ];

    // The end of a payment is also checked against its start, so it is only refused here.
    const REFUSING_FIELDS = [
      ...DATE_FIELDS,
      ["POST /bodies/:body_id/payments", "expires"],
      ["PUT /bodies/:body_id/payments/:payment_id", "expires"],
    ];

    test.each(REFUSING_FIELDS)("%s refuses a %s that is not an ISO date", async (title, field) => {
      const route = ROUTES.find((item) => item.title === title);

      for (const value of [
        1,
        "1",
        "2001",
        "12/31/2001",
        "31-12-2001",
        "January 1, 2001",
        "2001-13-45",
        "2001-02-30",
        "0000-01-01",
        "0000-01-01T00:00:00Z",
        "2001-01-01 10:00",
        true,
      ]) {
        const res = await sendUnusual(route, { ...route.body(data), [field]: value });

        expect({
          value,
          status: res.statusCode,
          fields: Object.keys(res.body.errors || {}),
        }).toEqual({ value, status: 422, fields: [field] });
      }
    });

    const ISO_VALUES = ["2001-01-31", "2001-01-31T10:00:00.000Z", "2001-01-31T10:00:00+01:00"];

    test.each(
      DATE_FIELDS.flatMap(([title, field]) => ISO_VALUES.map((value) => [title, field, value])),
    )("%s takes a %s like %s", async (title, field, value) => {
      const route = ROUTES.find((item) => item.title === title);

      const res = await sendUnusual(route, { ...route.body(data), [field]: value });

      expect(res.statusCode).toEqual(200);
    });
  });
});
