const xlsx = require("node-xlsx");

const { startServer, stopServer } = require("../../lib/server");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock-core-registry");
const generator = require("../scripts/generator");
const regularUser = require("../assets/core-valid.json").data;
const bodies = require("../assets/core-bodies.json").data;

const { Application } = require("../../models");

const [{ id: bodyId }, { id: otherBodyId }] = regularUser.bodies;
const coreBody = bodies.find((body) => body.id === bodyId);

// A member can be deleted from core after applying. The application stays, and those who
// manage the applications can still work with it.
describe("Applications of a member who no longer exists", () => {
  let event;
  let application;

  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(async () => {
    mock.mockAll({ member: { notFound: true } });

    event = await generator.createEvent({ type: "agora", applications: [] });
    // Not one of the users the mails mock knows.
    application = await generator.createApplication(
      {
        user_id: 1337,
        body_id: bodyId,
        body_name: "AEGEE-Before",
        first_name: "Anna",
        last_name: "Applicant",
        status: "accepted",
        participant_type: "delegate",
        participant_order: 1,
        meals: "Vegan",
      },
      event,
    );
  });

  afterEach(async () => {
    await generator.clearAll();
    mock.cleanAll();
  });

  const send = (method, path, options = {}) =>
    request({
      path: "/events/" + event.id + "/applications/" + path,
      method,
      headers: { "X-Auth-Token": "blablabla" },
      ...options,
    });

  const open = () => send("GET", application.id);
  const edit = (body) => send("PUT", application.id, { body });

  // Collects the templates of the mails that are sent.
  const trackMails = (stubs) => {
    const templates = [];
    stubs.mailerStub.on("request", (req, interceptor, body) =>
      templates.push(JSON.parse(body).template),
    );
    return templates;
  };

  describe("opening one", () => {
    // Core gives no address of a user it doesn't know.
    const unknown = { member: { notFound: true }, mails: { empty: true } };

    beforeEach(() => {
      mock.mockAll(unknown);
    });

    test("should show it, with the body it is from as the only one to choose", async () => {
      const res = await open();

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.id).toEqual(application.id);
      expect(res.body.data.first_name).toEqual("Anna");
      expect(res.body.data).not.toHaveProperty("notification_email");
      expect(res.body.data.editable_bodies).toEqual([
        { id: bodyId, name: coreBody.name, type: coreBody.type, code: coreBody.code },
      ]);
    });

    test("should show it without a body to choose when core does not list that body either", async () => {
      mock.mockAll({ ...unknown, bodies: { empty: true } });

      const res = await open();

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.id).toEqual(application.id);
      expect(res.body.data.editable_bodies).toEqual([]);
    });
  });

  describe("editing one", () => {
    test("should save the form and keep what comes from the member's profile", async () => {
      const templates = trackMails(mock.mockAll({ member: { notFound: true } }));
      // The edit form sends the body along with every edit.
      const res = await edit({ body_id: bodyId, meals: "Vegetarian" });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.meals).toEqual("Vegetarian");

      const updated = await Application.findByPk(application.id);
      expect(updated.meals).toEqual("Vegetarian");
      for (const field of [
        "first_name",
        "last_name",
        "gender",
        "date_of_birth",
        "body_id",
        "body_name",
        "participant_type",
        "participant_order",
        "board_comment",
      ]) {
        expect(updated[field]).toEqual(application[field]);
      }

      // The board of the body hears about it, the member has no address any more.
      expect(templates).toEqual(["statutory_board_edited.html"]);
    });

    test("should save an edit without a body", async () => {
      const res = await edit({ meals: "Vegetarian" });

      expect(res.statusCode).toEqual(200);
      const updated = await Application.findByPk(application.id);
      expect(updated.meals).toEqual("Vegetarian");
      expect(updated.body_id).toEqual(bodyId);
      expect(updated.first_name).toEqual("Anna");
    });

    test("should refuse another body, as nobody knows whether they were a member of it", async () => {
      const templates = trackMails(mock.mockAll({ member: { notFound: true } }));

      const res = await edit({ body_id: otherBodyId, meals: "Vegetarian" });

      expect(res.statusCode).toEqual(404);
      expect(res.body.success).toEqual(false);
      expect(res.body.message).toEqual("The applicant could not be found.");
      expect(res.body).not.toHaveProperty("data");

      const unchanged = await Application.findByPk(application.id);
      expect(unchanged.body_id).toEqual(bodyId);
      expect(unchanged.meals).toEqual("Vegan");
      expect(templates).toEqual([]);
    });
  });

  describe.each([
    ["can't be reached", { netError: true }],
    ["fails", { unsuccessfulResponse: true }],
  ])("when core %s", (description, member) => {
    beforeEach(() => {
      mock.mockAll({ member });
    });

    test("should answer 500 to opening it", async () => {
      const res = await open();

      expect(res.statusCode).toEqual(500);
      expect(res.body.success).toEqual(false);
      expect(res.body).not.toHaveProperty("data");
    });

    test("should answer 500 to editing it and change nothing", async () => {
      const res = await edit({ body_id: bodyId, meals: "Vegetarian" });

      expect(res.statusCode).toEqual(500);
      expect((await Application.findByPk(application.id)).meals).toEqual("Vegan");
    });
  });

  test.each([
    ["status", { status: "rejected" }],
    ["cancel", { cancelled: true }],
    ["confirmed", { confirmed: true }],
    ["board", { board_comment: "No longer a member" }],
  ])("should change its %s", async (route, body) => {
    const res = await send("PUT", application.id + "/" + route, { body });
    expect(res.statusCode).toEqual(200);
    const updated = await Application.findByPk(application.id);
    expect(updated).toMatchObject(body);
  });

  // The applicant core still knows keeps their address; the other one is listed without.
  describe("next to one of a member who does exist", () => {
    let known;

    beforeEach(async () => {
      // The Juridical Commission only lists confirmed applications.
      await application.update({ confirmed: true });
      known = await generator.createApplication(
        {
          user_id: 2,
          body_id: bodyId,
          first_name: "Bruno",
          last_name: "Known",
          status: "accepted",
          confirmed: true,
          participant_type: "delegate",
          participant_order: 2,
        },
        event,
      );
    });

    test.each(["all", "incoming", "boardview/" + bodyId])(
      "should list both on /%s",
      async (path) => {
        const res = await send("GET", path);

        expect(res.statusCode).toEqual(200);
        const mails = Object.fromEntries(
          res.body.data.map((item) => [item.id, item.notification_email]),
        );
        expect(mails).toEqual({ [application.id]: undefined, [known.id]: "test@example.com" });
      },
    );

    test.each(["accepted", "juridical", "network"])("should list both on /%s", async (path) => {
      const res = await send("GET", path);

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.length).toEqual(2);
    });

    test("should export both", async () => {
      const res = await send("GET", "export/all", {
        responseType: "buffer",
        query: { select: ["first_name", "notification_email"] },
      });

      expect(res.statusCode).toEqual(200);
      const [sheet] = xlsx.parse(res.body);
      expect(sheet.data.slice(1).sort()).toEqual([["Anna"], ["Bruno", "test@example.com"]]);
    });

    test.each(["openslides", "delegates_jc"])("should export both for %s", async (file) => {
      const res = await send("GET", "export/" + file, { responseType: "text" });

      expect(res.statusCode).toEqual(200);
      expect(res.body).toContain("Anna");
      expect(res.body).toContain("Bruno");
      expect(res.body).toContain("test@example.com");
    });
  });
});
