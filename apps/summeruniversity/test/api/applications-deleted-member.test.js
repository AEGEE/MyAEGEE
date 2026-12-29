const xlsx = require("node-xlsx").default;

const { startServer, stopServer } = require("../../lib/server");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock-core-registry");
const generator = require("../scripts/generator");
const regularUser = require("../assets/oms-core-valid.json").data;

const { Application, Event } = require("../../models");

const [{ id: bodyId }, { id: otherBodyId }] = regularUser.bodies;
const deletedId = 1337;
const deleted = { member: { deletedIds: [deletedId] } };
const noDetails = { gender: null, date_of_birth: null, notification_email: null };

// A member can be deleted from core after applying. The application stays, and those who
// manage the Summer University can still work with it.
describe("Applications of a member who no longer exists", () => {
  let event;
  let application;
  let mails;

  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(async () => {
    mails = mock.captureMails(mock.mockAll(deleted).omsMailerStub);

    event = await generator.createEvent();
    application = await generator.createApplication(event, {
      user_id: deletedId,
      body_id: bodyId,
      body_name: "AEGEE-Before",
      first_name: "Anna",
      last_name: "Applicant",
      motivation: "Old",
    });
  });

  afterEach(async () => {
    mock.cleanAll();
    await generator.clearAll();
  });

  const send = (method, path, options = {}) =>
    request({
      path: "/single/" + event.id + "/applications" + path,
      method,
      headers: { "X-Auth-Token": "foobar" },
      ...options,
    });

  const open = () => send("GET", "/" + application.id);
  const edit = (body) => send("PUT", "/" + application.id, { body });
  const stored = () => Application.findByPk(application.id);
  const templates = () => mails.map((mail) => mail.template);

  test("should open without the details from core", async () => {
    const res = await open();

    expect(res.statusCode).toEqual(200);
    expect(res.body.data).toMatchObject({
      id: application.id,
      first_name: "Anna",
      ...noDetails,
    });
  });

  describe("editing one", () => {
    test("should save the form, keep the name and mail only the others", async () => {
      // The edit form sends the body along with every edit.
      const res = await edit({ body_id: bodyId, motivation: "New" });

      expect(res.statusCode).toEqual(200);
      expect(res.body.data).toMatchObject({ motivation: "New", ...noDetails });
      expect(await stored()).toMatchObject({
        motivation: "New",
        first_name: "Anna",
        last_name: "Applicant",
        body_id: bodyId,
        body_name: "AEGEE-Before",
      });
      expect(templates()).toEqual([
        "summeruniversity_organizer_edited.html",
        "summeruniversity_board_edited.html",
      ]);
    });

    test("should refuse another body, as nobody knows whether they were a member of it", async () => {
      const res = await edit({ body_id: otherBodyId, motivation: "New" });

      expect(res.statusCode).toEqual(404);
      expect(res.body.success).toEqual(false);
      expect(res.body.message).toEqual("The applicant could not be found.");
      expect(await stored()).toMatchObject({ motivation: "Old", body_id: bodyId });
      expect(mails).toEqual([]);
    });
  });

  test("should accept it, count it and send no mail", async () => {
    const res = await send("PUT", "/" + application.id + "/status", {
      body: { status: "accepted" },
    });

    expect(res.statusCode).toEqual(200);
    expect(res.body.data).toMatchObject({ status: "accepted", ...noDetails });
    expect((await stored()).status).toEqual("accepted");
    expect((await Event.findByPk(event.id)).accepted_participants).toEqual(1);
    expect(mails).toEqual([]);
  });

  test.each([
    ["cancelled", {}, { cancelled: true }],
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
      await generator.createApplication(event, { first_name: "Bruno", last_name: "Known" });
    });

    test("should list both", async () => {
      const res = await send("GET", "");

      expect(res.statusCode).toEqual(200);
      expect(res.body.data.map((item) => item.first_name).sort()).toEqual(["Anna", "Bruno"]);
    });

    test("should export both", async () => {
      const res = await send("GET", "/export", { responseType: "buffer" });

      expect(res.statusCode).toEqual(200);
      const [header, ...rows] = xlsx.parse(res.body)[0].data;
      const cells = rows.map((row) =>
        ["First name", "Gender", "Date of birth", "Email address"].map(
          (name) => row[header.indexOf(name)],
        ),
      );
      expect(cells.sort()).toEqual([
        ["Anna", undefined, undefined, undefined],
        ["Bruno", regularUser.gender, regularUser.date_of_birth, regularUser.notification_email],
      ]);
    });
  });

  describe.each([
    ["can't be reached", { netError: true }],
    ["fails", { unsuccessfulResponse: true }],
    ["answers 404 without a body", { emptyNotFound: true }],
    ["answers without the member", { data: null }],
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

    test("should answer 500 to changes and store nothing", async () => {
      const edited = await edit({ body_id: bodyId, motivation: "New" });
      const accepted = await send("PUT", "/" + application.id + "/status", {
        body: { status: "accepted" },
      });

      expect(edited.statusCode).toEqual(500);
      expect(accepted.statusCode).toEqual(500);
      expect(await stored()).toMatchObject({ motivation: "Old", status: "pending" });
    });
  });
});
