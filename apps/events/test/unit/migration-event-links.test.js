const { sequelize } = require("../../lib/sequelize");
const { Event } = require("../../models");
const generator = require("../scripts/generator");
const migration = require("../../migrations/20261228120100-fix-event-links");

const FIELDS = ["budget", "programme", "link_info_travel_country"];

describe("Migration: event links", () => {
  const queryInterface = sequelize.getQueryInterface();

  afterEach(async () => {
    await generator.clearAll();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test.each([
    ["www.example.org", "https://www.example.org"],
    ["www.example.org:8080/programme", "https://www.example.org:8080/programme"],
    [" https://example.org/programme ", "https://example.org/programme"],
    ["https://example.org/programme", "https://example.org/programme"],
    ["", null],
    ["  ", null],
    [null, null],
    ["-", "-"],
    ["budget.pdf", "budget.pdf"],
    [" To be announced ", " To be announced "],
  ])("should turn %j into %j, also when it runs twice", async (link, expected) => {
    const event = await generator.createEvent();
    await sequelize.query(
      "UPDATE events SET budget = :link, programme = :link, link_info_travel_country = :link WHERE id = :id",
      { replacements: { link, id: event.id } },
    );
    const links = async () => {
      const stored = await Event.findByPk(event.id);
      return FIELDS.map((field) => stored[field]);
    };

    await migration.up(queryInterface);
    expect(await links()).toEqual([expected, expected, expected]);

    await migration.up(queryInterface);
    expect(await links()).toEqual([expected, expected, expected]);
  });
});
