const { sequelize } = require("../../lib/sequelize");
const { Body } = require("../../models");
const generator = require("../scripts/generator");
const migration = require("../../migrations/20261228120000-fix-body-websites");

const LONGEST_HOST = `www.example.org/${"a".repeat(231)}`; // 247 characters, 255 with https://

describe("Migration: body websites", () => {
  const queryInterface = sequelize.getQueryInterface();

  afterEach(async () => {
    await generator.clearAll();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test.each([
    ["www.example.org", "https://www.example.org"],
    ["Www.Example.org/About us", "Www.Example.org/About us"],
    ["www.example.org:8080", "https://www.example.org:8080"],
    ["www.example.org:99999", "www.example.org:99999"],
    [" example.org/about?a=1 ", "https://example.org/about?a=1"],
    [LONGEST_HOST, `https://${LONGEST_HOST}`],
    [`${LONGEST_HOST}a`, `${LONGEST_HOST}a`],
    [" http://example.org ", "http://example.org"],
    ["https://example.org", "https://example.org"],
    ["", null],
    ["  ", null],
    [null, null],
    ["-", "-"],
    ["Instagram: @example", "Instagram: @example"],
    ["info@example.org", "info@example.org"],
    // oxlint-disable-next-line no-script-url
    ["javascript:alert(1)", "javascript:alert(1)"],
  ])("should turn %j into %j, also when it runs twice", async (website, expected) => {
    const body = await generator.createBody();
    await sequelize.query("UPDATE bodies SET website = :website WHERE id = :id", {
      replacements: { website, id: body.id },
    });

    await migration.up(queryInterface);
    expect((await Body.findByPk(body.id)).website).toEqual(expected);

    await migration.up(queryInterface);
    expect((await Body.findByPk(body.id)).website).toEqual(expected);
  });
});
