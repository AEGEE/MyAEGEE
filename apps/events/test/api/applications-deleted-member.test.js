const xlsx = require("node-xlsx");

const { startServer, stopServer } = require("../../lib/server");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock-core-registry");
const generator = require("../scripts/generator");
const regularUser = require("../assets/oms-core-valid.json").data;

const { Application } = require("../../models");

const [{ id: bodyId }, { id: otherBodyId }] = regularUser.bodies;
const deletedId = 1337;

// A member can be deleted from core after applying. The application stays, and those who
// manage the event can still work with it.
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
    mock.mockAll({ member: { notFound: [deletedId] } });

    event = await generator.createEvent({
      questions: [{ type: "string", description: "Why?", required: true }],
    });
    application = await generator.createApplication(event, {
      user_id: deletedId,
      body_id: bodyId,
      body_name: "AEGEE-Before",
      first_name: "Anna",
      last_name: "Applicant",
      status: "pending",
      agreed_to_privacy_policy: true,
      answers: ["Old"],
    });
  });

  afterEach(async () => {
    await generator.clearAll();
    mock.cleanAll();
  });

  const send = (method, path, options = {}) =>
    request({
      path: "/single/" + event.id + "/applications" + path,
      method,
      headers: { "X-Auth-Token": "blablabla" },
      ...options,
    });

  const open = () => send("GET", "/" + application.id);
  const edit = (body) => send("PUT", "/" + application.id, { body });
  const exportAll = () => send("GET", "/export", { responseType: "buffer" });
  const stored = () => Application.findByPk(application.id);

  test("should open without an address", async () => {
    const res = await open();

    expect(res.statusCode).toEqual(200);
    expect(res.body.data.id).toEqual(application.id);
    expect(res.body.data.first_name).toEqual("Anna");
    expect(res.body.data).not.toHaveProperty("notification_email");
  });

  describe("editing one", () => {
    test("should save the form, keep the name and send no mail", async () => {
      const { omsMailerStub } = mock.mockAll({ member: { notFound: [deletedId] } });
      const mails = mock.captureMails(omsMailerStub);

      // The edit form sends the body along with every edit.
      const res = await edit({ body_id: bodyId, agreed_to_privacy_policy: true, answers: ["New"] });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.answers).toEqual(["New"]);
      expect(res.body.data).not.toHaveProperty("notification_email");
      expect(await stored()).toMatchObject({
        answers: ["New"],
        first_name: "Anna",
        last_name: "Applicant",
        body_id: bodyId,
        body_name: "AEGEE-Before",
      });
      expect(mails).toEqual([]);
    });

    test("should refuse another body, as nobody knows whether they were a member of it", async () => {
      const res = await edit({ body_id: otherBodyId, answers: ["New"] });

      expect(res.statusCode).toEqual(404);
      expect(res.body.success).toEqual(false);
      expect(res.body.message).toEqual("The applicant could not be found.");
      expect(await stored()).toMatchObject({ answers: ["Old"], body_id: bodyId });
    });
  });

  test.each([
    ["status", {}, { status: "accepted" }],
    ["confirmed", { status: "accepted" }, { confirmed: true }],
    ["attended", { status: "accepted", confirmed: true }, { attended: true }],
    ["comment", {}, { board_comment: "No longer a member" }],
  ])("should change its %s", async (route, before, body) => {
    await application.update(before);

    const res = await send("PUT", "/" + application.id + "/" + route, { body });

    expect(res.statusCode).toEqual(200);
    expect(await stored()).toMatchObject(body);
  });

  describe("next to one of a member who does exist", () => {
    beforeEach(async () => {
      await generator.createApplication(event, {
        user_id: 2,
        body_id: bodyId,
        first_name: "Bruno",
        last_name: "Known",
        answers: ["Old"],
      });
    });

    test("should list both", async () => {
      const res = await send("GET", "");

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.map((item) => item.first_name).sort()).toEqual(["Anna", "Bruno"]);
    });

    test("should export both", async () => {
      const res = await exportAll();

      expect(res.statusCode).toEqual(200);
      const [header, ...rows] = xlsx.parse(res.body)[0].data;
      const cells = rows.map((row) =>
        ["First name", "Email"].map((name) => row[header.indexOf(name)]),
      );
      expect(cells.sort()).toEqual([
        ["Anna", undefined],
        ["Bruno", regularUser.notification_email],
      ]);
    });
  });

  describe.each([
    ["can't be reached", { netError: true }],
    ["fails", { unsuccessfulResponse: true }],
    ["answers 404 without a body", { emptyNotFound: true }],
    ["answers without the member", { noData: true }],
  ])("when core %s", (description, member) => {
    beforeEach(() => {
      mock.mockAll({ member });
    });

    test("should answer 500 to opening and exporting", async () => {
      for (const res of [await open(), await send("GET", "/export")]) {
        expect(res.statusCode).toEqual(500);
        expect(res.body.success).toEqual(false);
        expect(res.body).not.toHaveProperty("data");
      }
    });

    test("should answer 500 to editing and change nothing", async () => {
      const res = await edit({ body_id: bodyId, answers: ["New"] });

      expect(res.statusCode).toEqual(500);
      expect((await stored()).answers).toEqual(["Old"]);
    });
  });
});
