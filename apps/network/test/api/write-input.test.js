const { startServer, stopServer } = require("../../lib/server");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock");
const generator = require("../scripts/generator");
const mailer = require("../../lib/mailer");
const { AntennaCriterion, Board, Netcom, MailComponent } = require("../../models");

// The upserts of NetCom assignments, mail texts and Antenna Criteria take only their own
// fields and check them all before storing. Every write route refuses a body that is not
// an object.
const PAST = "2000-01-01T00:00:00.000Z";

const routes = {
  netcom: {
    path: "/netcom",
    model: Netcom,
    valid: () => ({ body_id: 34, netcom_id: 7 }),
    required: [
      ["body_id", "Body should be set."],
      ["netcom_id", "NetCom should be set."],
    ],
  },
  mailComponent: {
    path: "/mailComponent",
    model: MailComponent,
    valid: () => ({ agora_id: 5, mail_component: "closing", text: "Best regards" }),
    required: [
      ["agora_id", "Agora should be set."],
      ["text", "Text should be set."],
    ],
  },
  antennaCriteria: {
    path: "/antennaCriteria",
    model: AntennaCriterion,
    valid: () => ({ agora_id: 5, body_id: 34, antenna_criterion: "events", value: "true" }),
    required: [
      ["agora_id", "Agora should be set."],
      ["body_id", "Body should be set."],
    ],
  },
};

const put = (route, body) =>
  request({
    path: route.path,
    method: "PUT",
    headers: { "X-Auth-Token": "blablabla" },
    body,
  });

describe("Input of the upserts", () => {
  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(async () => {
    mock.mockAll();
  });

  afterEach(async () => {
    await generator.clearAll();
    mock.cleanAll();
  });

  describe.each(Object.entries(routes))("PUT %s", (_, route) => {
    test.each(route.required)(
      "should answer 422 with a message if %s is missing",
      async (field, message) => {
        const body = route.valid();
        delete body[field];

        const res = await put(route, body);

        expect(res.statusCode).toEqual(422);
        expect(res.body.success).toEqual(false);
        expect(res.body.errors).toEqual({ [field]: [message] });
        expect(await route.model.count()).toEqual(0);
      },
    );

    test("should answer 422 with a message per field if several are missing", async () => {
      const body = route.valid();
      for (const [field] of route.required) {
        delete body[field];
      }

      const res = await put(route, body);

      expect(res.statusCode).toEqual(422);
      expect(res.body.errors).toEqual(
        Object.fromEntries(route.required.map(([field, message]) => [field, [message]])),
      );
    });

    test.each(["created_at", "updated_at"])("should ignore a malformed %s", async (field) => {
      const res = await put(route, { ...route.valid(), [field]: "garbage" });

      expect(res.statusCode).toEqual(200);
      expect(await route.model.count()).toEqual(1);
    });

    test("should keep its own timestamps on create", async () => {
      const res = await put(route, { ...route.valid(), created_at: PAST, updated_at: PAST });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.created_at).not.toEqual(PAST);
      expect(res.body.data.updated_at).not.toEqual(PAST);

      const [row] = await route.model.findAll();
      expect(row.created_at.toISOString()).not.toEqual(PAST);
      expect(row.updated_at.toISOString()).not.toEqual(PAST);
    });

    test("should keep its own timestamps on update", async () => {
      expect((await put(route, route.valid())).statusCode).toEqual(200);

      const res = await put(route, { ...route.valid(), updated_at: PAST });

      expect(res.statusCode).toEqual(200);
      const [row] = await route.model.findAll();
      expect(row.updated_at.toISOString()).not.toEqual(PAST);
    });

    test("should answer 422 if the request has no body", async () => {
      const res = await put(route);

      expect(res.statusCode).toEqual(422);
      expect(res.body.success).toEqual(false);
      expect(await route.model.count()).toEqual(0);
    });

    test("should refuse a list as the body with 400", async () => {
      const res = await put(route, [route.valid()]);

      expect(res.statusCode).toEqual(400);
      expect(res.body).toEqual({ success: false, message: "The body should be an object." });
      expect(await route.model.count()).toEqual(0);
    });
  });

  describe("values that are not a single value", () => {
    test.each([
      ["netcom", "body_id", [34], "Body ID should be a number."],
      ["netcom", "netcom_id", { id: 7 }, "NetCom ID should be a number."],
      ["netcom", "netcom_id", [7], "NetCom ID should be a number."],
      ["mailComponent", "agora_id", [5], "Agora ID should be a number."],
      ["antennaCriteria", "agora_id", [5], "Agora ID should be a number."],
      ["antennaCriteria", "body_id", { id: 34 }, "Body ID should be a number."],
      [
        "antennaCriteria",
        "value",
        ["true"],
        'Value must be one of these: "true", "false", "exception", or null.',
      ],
    ])("PUT %s should refuse %s set to %p with 422", async (name, field, value, message) => {
      const route = routes[name];

      const res = await put(route, { ...route.valid(), [field]: value });

      expect(res.statusCode).toEqual(422);
      expect(res.body.errors).toEqual({ [field]: [message] });
      expect(await route.model.count()).toEqual(0);
    });
  });

  // Without a check, Postgres stores `true` and 5 as the texts "true" and "5".
  describe("values that are not a text", () => {
    const WRONG_TEXTS = [true, false, 5, 0, ["text"], { a: 1 }];

    test.each([
      ["mailComponent", "text", "Text should be a text."],
      ["antennaCriteria", "comment", "Comment should be a text."],
    ])("PUT %s should refuse a %s that is not a text with 422", async (name, field, message) => {
      const route = routes[name];

      for (const value of WRONG_TEXTS) {
        const res = await put(route, { ...route.valid(), [field]: value });

        expect(res.statusCode).toEqual(422);
        expect(Object.keys(res.body.errors)).toEqual([field]);
        expect(res.body.errors[field]).toContain(message);
      }

      expect(await route.model.count()).toEqual(0);
    });

    test("PUT antennaCriteria should still accept an empty comment and none", async () => {
      for (const comment of ["", null, undefined]) {
        const res = await put(routes.antennaCriteria, {
          ...routes.antennaCriteria.valid(),
          comment,
        });

        expect(res.statusCode).toEqual(200);
      }
    });

    test.each([
      ["name", "Name should be a text."],
      ["message", "Message should be a text."],
    ])("a board should refuse a %s that is not a text with 422", async (field, message) => {
      const board = await generator.createBoard({ body_id: 34, [field]: "some text" });

      for (const value of WRONG_TEXTS) {
        for (const route of [
          { method: "POST", path: "/bodies/34/boards" },
          { method: "PUT", path: "/bodies/34/boards/" + board.id },
        ]) {
          const res = await request({
            ...route,
            headers: { "X-Auth-Token": "blablabla" },
            body: generator.generateBoard({ body_id: 34, [field]: value }),
          });

          expect(res.statusCode).toEqual(422);
          expect(Object.keys(res.body.errors)).toEqual([field]);
          expect(res.body.errors[field]).toContain(message);
        }
      }

      expect(await Board.count()).toEqual(1);
      expect((await Board.findByPk(board.id))[field]).toEqual("some text");
    });
  });

  describe("values that no route can take", () => {
    const createBoard = (fields) =>
      request({
        path: "/bodies/34/boards",
        method: "POST",
        headers: { "X-Auth-Token": "blablabla" },
        body: generator.generateBoard({ body_id: 34, ...fields }),
      });

    test("the character U+0000 answers 400, also inside a list", async () => {
      for (const fields of [
        { name: "a\u0000b" },
        { other_members: [{ function: "a\u0000b", user_id: 5 }] },
      ]) {
        const res = await createBoard(fields);

        expect(res.statusCode).toEqual(400);
        expect(res.body.message).toEqual("The body should not contain the character U+0000.");
      }

      expect(await Board.count()).toEqual(0);
    });

    test("a body that is nested too deeply answers 400", async () => {
      let nested = [];
      for (let depth = 0; depth < 100; depth++) {
        nested = [nested];
      }

      const res = await createBoard({ other_members: nested });

      expect(res.statusCode).toEqual(400);
      expect(res.body.message).toEqual("The body is nested too deeply.");
    });

    test("an object that cannot be read as a text answers without an error of JavaScript", async () => {
      const res = await createBoard({ name: { toString: 1, valueOf: 1 } });

      expect(res.statusCode).toEqual(422);
      expect(Object.keys(res.body.errors)).toEqual(["name"]);
      expect(res.body.errors.name).toContain("Name should be a text.");
      expect(res.body.errors.name.join(" ")).not.toMatch(/cannot convert/i);
    });
  });

  describe("other write routes", () => {
    test("POST a board should refuse a list as the body with 400", async () => {
      const res = await request({
        path: "/bodies/34/boards",
        method: "POST",
        headers: { "X-Auth-Token": "blablabla" },
        body: [generator.generateBoard({ body_id: 34 })],
      });

      expect(res.statusCode).toEqual(400);
      expect(res.body).toEqual({ success: false, message: "The body should be an object." });
      expect(await Board.count()).toEqual(0);
    });

    test("PUT a board should refuse a list as the body with 400", async () => {
      const board = await generator.createBoard({ body_id: 34, message: "some text" });

      const res = await request({
        path: "/bodies/34/boards/" + board.id,
        method: "PUT",
        headers: { "X-Auth-Token": "blablabla" },
        body: [{ message: "a new text" }],
      });

      expect(res.statusCode).toEqual(400);
      expect(res.body).toEqual({ success: false, message: "The body should be an object." });
      expect((await Board.findByPk(board.id)).message).toEqual("some text");
    });

    test("POST the fulfilment mail should refuse a list as the body with 400", async () => {
      const sendMailSpy = jest.spyOn(mailer, "sendMail");

      const res = await request({
        path: "/antennaCriteria/sendFulfilmentMail",
        method: "POST",
        headers: { "X-Auth-Token": "blablabla" },
        body: [{ to: "board@example.org", subject: "Check", body: "<p>Text</p>" }],
      });

      expect(res.statusCode).toEqual(400);
      expect(res.body).toEqual({ success: false, message: "The body should be an object." });
      expect(sendMailSpy).not.toHaveBeenCalled();
      sendMailSpy.mockRestore();
    });
  });
});
