const { startServer, stopServer } = require("../../lib/server");
const { sequelize } = require("../../lib/sequelize");
const { Event } = require("../../models");
const { request } = require("../scripts/helpers");
const mock = require("../scripts/mock-core-registry");
const generator = require("../scripts/generator");
const migration = require("../../migrations/20261228120000-lower-case-event-urls");

describe("Migration: event URLs in lower case", () => {
  const queryInterface = sequelize.getQueryInterface();

  beforeAll(async () => {
    await startServer();
  });

  afterAll(async () => {
    await stopServer();
  });

  beforeEach(() => {
    mock.mockAll();
  });

  afterEach(async () => {
    mock.cleanAll();
    await generator.clearAll();
  });

  // An event with a URL that is stored as it is written here.
  const createWithUrl = async (url) => {
    const event = await generator.createEvent({ url: `event-${url}` });
    await sequelize.query("UPDATE events SET url = :url WHERE id = :id", {
      replacements: { url, id: event.id },
    });
    return event;
  };
  const urlOf = async (event) => (await Event.findByPk(event.id)).url;
  const open = (url) => request({ path: `/single/${url}`, headers: { "X-Auth-Token": "foobar" } });

  test("should make an event with capitals in its URL open by that URL", async () => {
    const event = await createWithUrl("Old-Event");
    expect((await open("Old-Event")).statusCode).toEqual(404);

    await migration.up(queryInterface);
    await migration.up(queryInterface);

    expect(await urlOf(event)).toEqual("old-event");
    const res = await open("Old-Event");
    expect(res.statusCode).toEqual(200);
    expect(res.body.data.id).toEqual(event.id);
  });

  test("should leave a URL that another event has in a different case", async () => {
    const first = await createWithUrl("Taken");
    const second = await createWithUrl("taken");

    await migration.up(queryInterface);

    expect(await urlOf(first)).toEqual("Taken");
    expect(await urlOf(second)).toEqual("taken");
  });
});
